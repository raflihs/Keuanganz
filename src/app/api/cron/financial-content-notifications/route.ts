import { NextResponse } from "next/server";
import { getJakartaDate } from "@/lib/financial-content";
import { sendFinancialContent } from "@/lib/financial-content-telegram";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTelegramMessage } from "@/lib/telegram";

const timezoneOffsets: Record<string, number> = {
  "Asia/Jakarta": 7,
  "Asia/Makassar": 8,
  "Asia/Jayapura": 9,
  UTC: 0,
};

function getLocalScheduleTime(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  return {
    hour: parts.find((part) => part.type === "hour")?.value ?? "00",
    minute: parts.find((part) => part.type === "minute")?.value ?? "00",
  };
}

function getLocalDayRange(date: string, timezone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - timezoneOffsets[timezone] * 60 * 60 * 1000);
  return { start: start.toISOString(), end: new Date(start.getTime() + 86_400_000 - 1).toISOString() };
}

function getScheduledTime(now: Date, schedule: string | null) {
  const match = schedule?.match(/^0 ([0-9]|1[0-9]|2[0-3]) \* \* \*$/);
  if (!match) return null;
  return new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    Number(match[1]),
  ));
}

async function reserveDelivery(admin: ReturnType<typeof createAdminClient>, userId: string, date: string, type: string) {
  const { error } = await admin.from("financial_content_deliveries").insert({
    user_id: userId,
    content_date: date,
    notification_type: type,
  });
  if (error?.code === "23505") return false;
  if (error) throw new Error(`Notification delivery could not be reserved: ${error.message}`);
  return true;
}

async function removeDelivery(admin: ReturnType<typeof createAdminClient>, userId: string, date: string, type: string) {
  const { error } = await admin.from("financial_content_deliveries")
    .delete()
    .eq("user_id", userId)
    .eq("content_date", date)
    .eq("notification_type", type);
  if (error) console.error("Failed Telegram delivery reservation could not be removed:", error);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const admin = createAdminClient();
  const now = new Date();
  const scheduledAt = getScheduledTime(now, request.headers.get("x-vercel-cron-schedule"));
  if (!scheduledAt) return NextResponse.json({ error: "Jadwal Cron per jam tidak valid." }, { status: 400 });
  const { data: preferences, error } = await admin.from("notification_preferences")
    .select("user_id,daily_wisdom_enabled,daily_wisdom_time,daily_tip_enabled,daily_tip_time,daily_checkin_enabled,daily_checkin_time,weekly_reflection_enabled,weekly_reflection_time,timezone")
    .or("daily_wisdom_enabled.eq.true,daily_tip_enabled.eq.true,daily_checkin_enabled.eq.true,weekly_reflection_enabled.eq.true");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let sent = 0;
  let usersChecked = 0;
  let failures = 0;
  for (const setting of preferences ?? []) {
    const timezone = setting.timezone in timezoneOffsets ? setting.timezone : "Asia/Jakarta";
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(scheduledAt);
    const { hour, minute } = getLocalScheduleTime(scheduledAt, timezone);
    const localTime = `${hour}:${minute}`;
    const isSunday = new Date(`${localDate}T12:00:00Z`).getUTCDay() === 0;
    const due: { type: "daily_wisdom" | "daily_tip" | "daily_checkin" | "weekly_reflection"; time: string }[] = [];
    if (setting.daily_wisdom_enabled) due.push({ type: "daily_wisdom", time: String(setting.daily_wisdom_time).slice(0, 5) });
    if (setting.daily_tip_enabled) due.push({ type: "daily_tip", time: String(setting.daily_tip_time).slice(0, 5) });
    if (setting.daily_checkin_enabled) due.push({ type: "daily_checkin", time: String(setting.daily_checkin_time).slice(0, 5) });
    if (isSunday && setting.weekly_reflection_enabled) due.push({ type: "weekly_reflection", time: String(setting.weekly_reflection_time).slice(0, 5) });
    const dueNow = due.filter((item) => item.time === localTime);
    if (!dueNow.length) continue;
    usersChecked++;
    const { data: connection, error: connectionError } = await admin.from("telegram_connections")
      .select("telegram_chat_id")
      .eq("user_id", setting.user_id)
      .maybeSingle();
    if (connectionError) return NextResponse.json({ error: connectionError.message }, { status: 500 });
    if (!connection?.telegram_chat_id) continue;

    for (const item of dueNow) {
      if (!await reserveDelivery(admin, setting.user_id, localDate, item.type)) continue;
      try {
        if (item.type === "daily_checkin") {
          const { start, end } = getLocalDayRange(localDate, timezone);
          const { data: transactions, error: transactionError } = await admin.from("transactions")
            .select("type,amount")
            .eq("user_id", setting.user_id)
            .eq("status", "active")
            .eq("counts_toward_personal_totals", true)
            .gte("occurred_at", start)
            .lte("occurred_at", end);
          if (transactionError) throw new Error(`Daily check-in data lookup failed: ${transactionError.message}`);
          const income = (transactions ?? []).filter((item) => item.type === "income").reduce((total, item) => total + Number(item.amount), 0);
          const expense = (transactions ?? []).filter((item) => item.type === "expense").reduce((total, item) => total + Number(item.amount), 0);
          await sendTelegramMessage(
            connection.telegram_chat_id,
            `📊 CHECK-IN KEUANGAN HARI INI\nPemasukan: Rp${income.toLocaleString("id-ID")}\nPengeluaran: Rp${expense.toLocaleString("id-ID")}\nArus kas bersih: Rp${(income - expense).toLocaleString("id-ID")}`,
          );
        } else {
          const contentType = item.type === "daily_tip" ? "daily_tip" : item.type === "weekly_reflection" ? "weekly_reflection" : "daily_wisdom";
          await sendFinancialContent(admin, setting.user_id, connection.telegram_chat_id, contentType);
        }
        sent++;
      } catch (sendError) {
        failures++;
        await removeDelivery(admin, setting.user_id, localDate, item.type);
        console.error(`Scheduled ${item.type} delivery failed for user ${setting.user_id}:`, sendError);
      }
    }
  }
  return NextResponse.json({ usersChecked, notificationsSent: sent, failures, checkedAt: now.toISOString(), date: getJakartaDate(now) });
}
