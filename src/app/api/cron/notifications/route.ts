import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTelegramMessage } from "@/lib/telegram";
import { formatDailyTransactionReminder, summarizeDailyTransactions, type DailyTransaction } from "@/lib/daily-transaction-reminder";
import { logSystemError } from "@/lib/system-log";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const admin = createAdminClient();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const tomorrowDate = new Date(`${today}T12:00:00+07:00`);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(tomorrowDate);
  const [{ data: preferences, error }, { data: bills, error: billsError }, { data: balanceRules, error: rulesError }] = await Promise.all([
    admin.from("notification_preferences").select("user_id,daily_reminder,nightly_summary,bill_reminders,daily_checkin_enabled,daily_checkin_time,timezone").or("daily_reminder.eq.true,nightly_summary.eq.true,bill_reminders.eq.true"),
    admin.from("bills").select("user_id,name,amount,due_date").eq("is_paid", false).eq("reminder_enabled", true).eq("due_date", tomorrow),
    admin.from("automation_rules").select("id,user_id,name,account_id,threshold_amount").eq("rule_type", "low_account_balance").eq("is_active", true),
  ]);
  if (error || billsError || rulesError) return NextResponse.json({ error: error?.message ?? billsError?.message ?? rulesError?.message }, { status: 500 });
  let sent = 0;
  const userIds = new Set([
    ...(preferences ?? []).map((setting) => setting.user_id),
    ...(balanceRules ?? []).map((rule) => rule.user_id),
  ]);
  for (const userId of userIds) {
    const setting = (preferences ?? []).find((item) => item.user_id === userId);
    const [{ data: connection, error: connectionError }, { data: transactions, error: transactionError }] = await Promise.all([
      admin.from("telegram_connections").select("telegram_chat_id").eq("user_id", userId).maybeSingle(),
      setting
        ? admin.from("transactions").select("type,amount,description,occurred_at").eq("user_id", userId).eq("status", "active").gte("occurred_at", `${today}T00:00:00+07:00`).lte("occurred_at", `${today}T23:59:59.999+07:00`).order("occurred_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (connectionError || transactionError) return NextResponse.json({ error: connectionError?.message ?? transactionError?.message }, { status: 500 });
    const dailyTransactions = (transactions ?? []) as DailyTransaction[];
    const reminderSummary = summarizeDailyTransactions(dailyTransactions);
    if (!connection?.telegram_chat_id) {
      if (setting?.daily_reminder) {
        const { error: logError } = await admin.from("daily_transaction_reminder_logs").upsert({
          user_id: userId,
          reminder_date: today,
          status: "skipped",
          ...reminderSummary,
          error_message: "Akun Telegram belum terhubung.",
          delivered_at: null,
        }, { onConflict: "user_id,reminder_date" });
        if (logError) {
          await logSystemError(admin, userId, "daily_reminder_log_write", logError);
          return NextResponse.json({ error: logError.message }, { status: 500 });
        }
      }
      continue;
    }
    const userBills = (bills ?? []).filter((bill) => bill.user_id === userId);
    const messages: string[] = [];
    if (setting?.daily_reminder) {
      const message = formatDailyTransactionReminder(dailyTransactions);
      let status: "sent" | "failed" = "sent";
      let errorMessage: string | null = null;
      try {
        await sendTelegramMessage(connection.telegram_chat_id, message);
        sent++;
      } catch (sendError) {
        status = "failed";
        errorMessage = sendError instanceof Error ? sendError.message.slice(0, 500) : "Pengiriman Telegram gagal.";
        console.error(`Daily transaction reminder failed for user ${userId}:`, sendError);
      }
      const { error: logError } = await admin.from("daily_transaction_reminder_logs").upsert({
        user_id: userId,
        reminder_date: today,
        status,
        ...reminderSummary,
        error_message: errorMessage,
        delivered_at: status === "sent" ? new Date().toISOString() : null,
      }, { onConflict: "user_id,reminder_date" });
      if (logError) {
        await logSystemError(admin, userId, "daily_reminder_log_write", logError);
        return NextResponse.json({ error: logError.message }, { status: 500 });
      }
    }
    const configuredCheckinAtEight = setting?.daily_checkin_enabled && setting.timezone === "Asia/Jakarta" && String(setting.daily_checkin_time).slice(0, 5) === "20:00";
    if (setting?.nightly_summary && !configuredCheckinAtEight) {
      messages.push(`📊 Ringkasan keuangan hari ini\nPemasukan: Rp${reminderSummary.income_total.toLocaleString("id-ID")}\nPengeluaran: Rp${reminderSummary.expense_total.toLocaleString("id-ID")}\nArus kas bersih: Rp${(reminderSummary.income_total - reminderSummary.expense_total).toLocaleString("id-ID")}`);
    }
    if (setting?.bill_reminders && userBills.length) messages.push(`🔔 Tagihan jatuh tempo besok\n${userBills.map((bill) => `${bill.name}: Rp${Number(bill.amount).toLocaleString("id-ID")}`).join("\n")}`);
    for (const message of messages) {
      try { await sendTelegramMessage(connection.telegram_chat_id, message); sent++; }
      catch (sendError) { console.error(`Scheduled Telegram notification failed for user ${userId}:`, sendError); }
    }

    const userRules = (balanceRules ?? []).filter((rule) => rule.user_id === userId);
    if (userRules.length) {
      const { data: accounts, error: accountError } = await admin.from("accounts").select("id,name,initial_balance").eq("user_id", userId).eq("is_active", true);
      if (accountError) return NextResponse.json({ error: accountError.message }, { status: 500 });
      const movements: { type: string; amount: number; account_id: string; transfer_account_id: string | null }[] = [];
      for (let offset = 0; offset < 10000; offset += 1000) {
        const { data: batch, error: movementError } = await admin.from("transactions")
          .select("type,amount,account_id,transfer_account_id")
          .eq("user_id", userId)
          .eq("status", "active")
          .order("id", { ascending: true })
          .range(offset, offset + 999);
        if (movementError) return NextResponse.json({ error: movementError.message }, { status: 500 });
        movements.push(...((batch ?? []) as typeof movements));
        if ((batch?.length ?? 0) < 1000) break;
        if (offset === 9000) return NextResponse.json({ error: "Pemantauan saldo melebihi 10.000 transaksi." }, { status: 413 });
      }
      for (const rule of userRules) {
        const account = (accounts ?? []).find((item) => item.id === rule.account_id);
        if (!account) continue;
        const balance = movements.reduce((value, transaction) => {
          const amount = Number(transaction.amount);
          if (transaction.account_id === account.id) {
            if (transaction.type === "income") return value + amount;
            if (transaction.type === "expense" || transaction.type === "transfer") return value - amount;
          }
          if (transaction.type === "transfer" && transaction.transfer_account_id === account.id) return value + amount;
          return value;
        }, Number(account.initial_balance));
        if (balance >= Number(rule.threshold_amount)) continue;
        const { error: eventError } = await admin.from("automation_events").insert({
          user_id: userId,
          rule_id: rule.id,
          event_key: `low-balance:${today}:${account.id}`,
          event_data: { balance, threshold: Number(rule.threshold_amount) },
        });
        if (eventError?.code === "23505") continue;
        if (eventError) return NextResponse.json({ error: eventError.message }, { status: 500 });
        try {
          await sendTelegramMessage(connection.telegram_chat_id, `⚠️ Peringatan saldo rendah\n${rule.name}\n${account.name}: Rp${balance.toLocaleString("id-ID")} (batas ${Number(rule.threshold_amount).toLocaleString("id-ID")})`);
          sent++;
          const { error: updateError } = await admin.from("automation_rules").update({ last_triggered_at: new Date().toISOString() }).eq("id", rule.id).eq("user_id", userId);
          if (updateError) console.error("Waktu pemicu aturan saldo rendah tidak dapat diperbarui:", updateError);
        } catch (sendError) {
          console.error(`Low-balance notification failed for user ${userId}:`, sendError);
          const { error: cleanupError } = await admin.from("automation_events").delete().eq("rule_id", rule.id).eq("event_key", `low-balance:${today}:${account.id}`);
          if (cleanupError) console.error("Pencatatan pemicu gagal dibersihkan:", cleanupError);
        }
      }
    }
  }
  return NextResponse.json({ usersChecked: userIds.size, notificationsSent: sent });
}
