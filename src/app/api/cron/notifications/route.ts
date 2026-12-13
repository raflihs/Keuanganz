import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTelegramMessage } from "@/lib/telegram";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const admin = createAdminClient();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const tomorrowDate = new Date(`${today}T12:00:00+07:00`);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(tomorrowDate);
  const [{ data: preferences, error }, { data: bills, error: billsError }] = await Promise.all([
    admin.from("notification_preferences").select("user_id,daily_reminder,nightly_summary,bill_reminders").or("daily_reminder.eq.true,nightly_summary.eq.true,bill_reminders.eq.true"),
    admin.from("bills").select("user_id,name,amount,due_date").eq("is_paid", false).eq("reminder_enabled", true).eq("due_date", tomorrow),
  ]);
  if (error || billsError) return NextResponse.json({ error: error?.message ?? billsError?.message }, { status: 500 });
  let sent = 0;
  for (const setting of preferences ?? []) {
    const [{ data: connection, error: connectionError }, { data: transactions, error: transactionError }] = await Promise.all([
      admin.from("telegram_connections").select("telegram_chat_id").eq("user_id", setting.user_id).maybeSingle(),
      admin.from("transactions").select("type,amount").eq("user_id", setting.user_id).eq("status", "active").gte("occurred_at", `${today}T00:00:00+07:00`).lte("occurred_at", `${today}T23:59:59.999+07:00`),
    ]);
    if (connectionError || transactionError) return NextResponse.json({ error: connectionError?.message ?? transactionError?.message }, { status: 500 });
    if (!connection?.telegram_chat_id) continue;
    const userBills = (bills ?? []).filter((bill) => bill.user_id === setting.user_id);
    const income = (transactions ?? []).filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
    const expense = (transactions ?? []).filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
    const messages: string[] = [];
    if (setting.daily_reminder && transactions?.length === 0) messages.push("📝 Pengingat: belum ada transaksi yang dicatat hari ini.");
    if (setting.nightly_summary) messages.push(`📊 Ringkasan keuangan hari ini\nPemasukan: Rp${income.toLocaleString("id-ID")}\nPengeluaran: Rp${expense.toLocaleString("id-ID")}\nArus kas bersih: Rp${(income - expense).toLocaleString("id-ID")}`);
    if (setting.bill_reminders && userBills.length) messages.push(`🔔 Tagihan jatuh tempo besok\n${userBills.map((bill) => `${bill.name}: Rp${Number(bill.amount).toLocaleString("id-ID")}`).join("\n")}`);
    for (const message of messages) {
      try { await sendTelegramMessage(connection.telegram_chat_id, message); sent++; }
      catch (sendError) { console.error(`Scheduled Telegram notification failed for user ${setting.user_id}:`, sendError); }
    }
  }
  return NextResponse.json({ usersChecked: preferences?.length ?? 0, notificationsSent: sent });
}
