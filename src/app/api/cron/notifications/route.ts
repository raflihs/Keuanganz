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
    admin.from("notification_preferences").select("user_id,daily_reminder,nightly_summary,bill_reminders,fund_payment_reminders,daily_checkin_enabled,daily_checkin_time,timezone").or("daily_reminder.eq.true,nightly_summary.eq.true,bill_reminders.eq.true,fund_payment_reminders.eq.true"),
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
        ? admin.from("transactions").select("type,amount,description,occurred_at").eq("user_id", userId).eq("status", "active").eq("counts_toward_personal_totals", true).gte("occurred_at", `${today}T00:00:00+07:00`).lte("occurred_at", `${today}T23:59:59.999+07:00`).order("occurred_at", { ascending: false })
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

    if (setting?.fund_payment_reminders) {
      const { data: dueSchedules, error: scheduleError } = await admin.from("fund_payment_schedules")
        .select("id,fund_id,allocation_id,installment_number,scheduled_amount,due_date,status")
        .eq("user_id", userId)
        .in("status", ["scheduled", "unpaid", "overdue"])
        .lte("due_date", tomorrow)
        .order("due_date")
        .limit(100);
      if (scheduleError) return NextResponse.json({ error: scheduleError.message }, { status: 500 });
      const fundIds = [...new Set((dueSchedules ?? []).map((item) => item.fund_id))];
      if (fundIds.length) {
        const [
          { data: funds, error: fundsError },
          { data: allocations, error: allocationsError },
          { data: paymentRows, error: paymentRowsError },
          { data: returnRows, error: returnRowsError },
          { data: allSchedules, error: allSchedulesError },
        ] = await Promise.all([
          admin.from("managed_funds").select("id,name,amount_received").eq("user_id", userId).in("id", fundIds),
          admin.from("fund_allocations").select("id,fund_id,name,recipient").eq("user_id", userId).in("fund_id", fundIds),
          admin.from("fund_payment_records").select("fund_id,allocation_id,amount_actual").eq("user_id", userId).in("fund_id", fundIds),
          admin.from("fund_returns").select("fund_id,amount").eq("user_id", userId).in("fund_id", fundIds),
          admin.from("fund_payment_schedules").select("id,fund_id,allocation_id,status").eq("user_id", userId).in("fund_id", fundIds),
        ]);
        const dataError = fundsError ?? allocationsError ?? paymentRowsError ?? returnRowsError ?? allSchedulesError;
        if (dataError) return NextResponse.json({ error: dataError.message }, { status: 500 });
        for (const schedule of dueSchedules ?? []) {
          if (!connection?.telegram_chat_id) break;
          const fund = (funds ?? []).find((item) => item.id === schedule.fund_id);
          const allocation = (allocations ?? []).find((item) => item.id === schedule.allocation_id);
          if (!fund || !allocation) continue;
          const notificationKey = schedule.due_date < today ? `overdue:${today}` : schedule.due_date === today ? `due:${today}` : `tomorrow:${today}`;
          const { data: previousLog, error: previousLogError } = await admin.from("fund_notification_logs")
            .select("id")
            .eq("schedule_id", schedule.id)
            .eq("notification_key", notificationKey)
            .eq("status", "sent")
            .maybeSingle();
          if (previousLogError) return NextResponse.json({ error: previousLogError.message }, { status: 500 });
          if (previousLog) continue;
          const used = (paymentRows ?? []).filter((item) => item.fund_id === fund.id).reduce((sum, item) => sum + Number(item.amount_actual), 0);
          const returned = (returnRows ?? []).filter((item) => item.fund_id === fund.id).reduce((sum, item) => sum + Number(item.amount), 0);
          const fundSchedules = (allSchedules ?? []).filter((item) => item.fund_id === fund.id);
          const paidCount = fundSchedules.filter((item) => item.status === "paid").length;
          const dueLabel = schedule.due_date < today ? "Pembayaran ini terlambat" : schedule.due_date === today ? "Hari ini ada jadwal pembayaran" : "Besok ada jadwal pembayaran";
          const message = `🔔 Pengingat ${schedule.due_date < today ? "Dana — Terlambat" : "Dana"}\n\n${dueLabel} kepada ${allocation.recipient || allocation.name} sebesar Rp${Number(schedule.scheduled_amount).toLocaleString("id-ID")}.\n\nDana awal: Rp${Number(fund.amount_received).toLocaleString("id-ID")}\nSudah digunakan: Rp${used.toLocaleString("id-ID")}\nSisa dana: Rp${(Number(fund.amount_received) - used - returned).toLocaleString("id-ID")}\nStatus: ${paidCount} dari ${fundSchedules.length} pembayaran selesai.`;
          let notificationStatus: "sent" | "failed" = "sent";
          let notificationError: string | null = null;
          try { await sendTelegramMessage(connection.telegram_chat_id, message); sent++; }
          catch (sendError) {
            notificationStatus = "failed";
            notificationError = sendError instanceof Error ? sendError.message.slice(0, 500) : "Pengiriman Telegram gagal.";
            console.error(`Fund payment reminder failed for user ${userId}:`, sendError);
          }
          const { error: logError } = await admin.from("fund_notification_logs").upsert({
            user_id: userId,
            schedule_id: schedule.id,
            notification_key: notificationKey,
            status: notificationStatus,
            sent_at: notificationStatus === "sent" ? new Date().toISOString() : null,
            error_message: notificationError,
          }, { onConflict: "schedule_id,notification_key" });
          if (logError) return NextResponse.json({ error: logError.message }, { status: 500 });
        }
      }
      const [
        { data: activeFunds, error: activeFundsError },
        { data: allPayments, error: allPaymentsError },
        { data: allReturns, error: allReturnsError },
        { data: pendingFundSchedules, error: pendingFundSchedulesError },
      ] = await Promise.all([
        admin.from("managed_funds").select("id,name,amount_received").eq("user_id", userId).eq("status", "active"),
        admin.from("fund_payment_records").select("fund_id,amount_actual").eq("user_id", userId),
        admin.from("fund_returns").select("fund_id,amount").eq("user_id", userId),
        admin.from("fund_payment_schedules").select("fund_id,scheduled_amount").eq("user_id", userId).in("status", ["scheduled", "unpaid", "awaiting_confirmation", "overdue"]),
      ]);
      const alertDataError = activeFundsError ?? allPaymentsError ?? allReturnsError ?? pendingFundSchedulesError;
      if (alertDataError) return NextResponse.json({ error: alertDataError.message }, { status: 500 });
      if (!connection?.telegram_chat_id) continue;
      for (const fund of activeFunds ?? []) {
        const received = Number(fund.amount_received);
        const used = (allPayments ?? []).filter((item) => item.fund_id === fund.id).reduce((sum, item) => sum + Number(item.amount_actual), 0);
        const returned = (allReturns ?? []).filter((item) => item.fund_id === fund.id).reduce((sum, item) => sum + Number(item.amount), 0);
        const remaining = received - used - returned;
        if (remaining <= 0 || remaining > received * 0.1) continue;
        const { data: previousAlert, error: alertLookupError } = await admin.from("fund_alert_logs")
          .select("id").eq("fund_id", fund.id).eq("alert_key", "balance_below_10_percent").eq("status", "sent").maybeSingle();
        if (alertLookupError) return NextResponse.json({ error: alertLookupError.message }, { status: 500 });
        if (previousAlert) continue;
        const pending = (pendingFundSchedules ?? []).filter((item) => item.fund_id === fund.id)
          .reduce((sum, item) => sum + Number(item.scheduled_amount), 0);
        let alertStatus: "sent" | "failed" = "sent";
        let alertError: string | null = null;
        try {
          await sendTelegramMessage(connection.telegram_chat_id,
            `⚠️ Sisa dana hampir habis\n${fund.name}\nDana awal: Rp${received.toLocaleString("id-ID")}\nSudah digunakan: Rp${used.toLocaleString("id-ID")}\nMasih dijadwalkan: Rp${pending.toLocaleString("id-ID")}\nSisa dana: Rp${remaining.toLocaleString("id-ID")} (kurang dari 10%).`);
          sent++;
        } catch (sendError) {
          alertStatus = "failed";
          alertError = sendError instanceof Error ? sendError.message.slice(0, 500) : "Pengiriman Telegram gagal.";
          console.error(`Fund balance alert failed for user ${userId}:`, sendError);
        }
        const { error: alertLogError } = await admin.from("fund_alert_logs").upsert({
          user_id: userId,
          fund_id: fund.id,
          alert_key: "balance_below_10_percent",
          status: alertStatus,
          sent_at: alertStatus === "sent" ? new Date().toISOString() : null,
          error_message: alertError,
        }, { onConflict: "fund_id,alert_key" });
        if (alertLogError) return NextResponse.json({ error: alertLogError.message }, { status: 500 });
      }
    }

    const userRules = (balanceRules ?? []).filter((rule) => rule.user_id === userId);
    if (userRules.length) {
      const [{ data: accounts, error: accountError }, { data: fundReceipts, error: fundReceiptError }] = await Promise.all([
        admin.from("accounts").select("id,name,initial_balance").eq("user_id", userId).eq("is_active", true),
        admin.from("managed_funds").select("account_id,amount_received,income_transaction_id").eq("user_id", userId),
      ]);
      if (accountError || fundReceiptError) return NextResponse.json({ error: accountError?.message ?? fundReceiptError?.message }, { status: 500 });
      const movements: { id: string; type: string; amount: number; account_id: string; transfer_account_id: string | null }[] = [];
      for (let offset = 0; offset < 10000; offset += 1000) {
        const { data: batch, error: movementError } = await admin.from("transactions")
          .select("id,type,amount,account_id,transfer_account_id")
          .eq("user_id", userId)
          .eq("status", "active")
          .order("id", { ascending: true })
          .range(offset, offset + 999);
        if (movementError) return NextResponse.json({ error: movementError.message }, { status: 500 });
        movements.push(...((batch ?? []) as typeof movements));
        if ((batch?.length ?? 0) < 1000) break;
        if (offset === 9000) return NextResponse.json({ error: "Pemantauan saldo melebihi 10.000 transaksi." }, { status: 413 });
      }
      const activeIncomeIds = new Set(movements.filter((transaction) => transaction.type === "income").map((transaction) => transaction.id));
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
        }, Number(account.initial_balance)) + (fundReceipts ?? [])
          .filter((fund) => fund.account_id === account.id && (!fund.income_transaction_id || !activeIncomeIds.has(fund.income_transaction_id)))
          .reduce((sum, fund) => sum + Number(fund.amount_received), 0);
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
