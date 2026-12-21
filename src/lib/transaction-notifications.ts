import type { SupabaseClient } from "@supabase/supabase-js";
import { sendTelegramMessage } from "@/lib/telegram";

type NewTransaction = {
  type: "income" | "expense" | "transfer";
  amount: number;
  description: string;
  occurred_at: string;
  category_id?: string | null;
  counts_toward_personal_totals?: boolean;
};

export async function sendTransactionNotifications(
  client: SupabaseClient,
  userId: string,
  transaction: NewTransaction,
  includeRecorded = true,
) {
  if (transaction.counts_toward_personal_totals === false) return;
  const [{ data: preferences, error: preferenceError }, { data: connection, error: connectionError }] = await Promise.all([
    client.from("notification_preferences").select("transaction_recorded,budget_alerts,large_expense_alerts,large_expense_threshold").eq("user_id", userId).maybeSingle(),
    client.from("telegram_connections").select("telegram_chat_id").eq("user_id", userId).maybeSingle(),
  ]);
  if (preferenceError || connectionError) {
    console.error("Preferensi notifikasi transaksi tidak dapat dimuat:", preferenceError ?? connectionError);
    return;
  }
  const chatId = connection?.telegram_chat_id;
  if (!chatId || !preferences) return;

  const notify = async (message: string) => {
    try { await sendTelegramMessage(chatId, message); }
    catch (error) { console.error("Transaksi tersimpan, tetapi notifikasi Telegram gagal dikirim:", error); }
  };
  if (includeRecorded && preferences.transaction_recorded) {
    const transactionType = transaction.type === "income" ? "Pemasukan" : transaction.type === "expense" ? "Pengeluaran" : "Transfer";
    await notify(`✅ Transaksi berhasil dicatat\n${transactionType} Rp${transaction.amount.toLocaleString("id-ID")} — ${transaction.description}`);
  }
  if (transaction.type !== "expense") return;
  if (preferences.large_expense_alerts && transaction.amount >= Number(preferences.large_expense_threshold)) {
    await notify(`⚠️ Pengeluaran besar: Rp${transaction.amount.toLocaleString("id-ID")} — ${transaction.description}`);
  }
  if (!preferences.budget_alerts) return;

  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(transaction.occurred_at));
  const { data: budgets, error: budgetError } = await client.from("budgets").select("id,name,amount,category_id,period_start,period_end,alert_80_sent_at,alert_100_sent_at").eq("user_id", userId).lte("period_start", localDate).gte("period_end", localDate);
  if (budgetError) {
    console.error("Notifikasi anggaran tidak dapat diproses:", budgetError);
    return;
  }
  for (const budget of budgets ?? []) {
    let query = client.from("transactions").select("amount").eq("user_id", userId).eq("status", "active").eq("type", "expense").eq("counts_toward_personal_totals", true).gte("occurred_at", `${budget.period_start}T00:00:00+07:00`).lte("occurred_at", `${budget.period_end}T23:59:59.999+07:00`);
    if (budget.category_id) query = query.eq("category_id", budget.category_id);
    const { data: expenses, error: spendingError } = await query;
    if (spendingError) {
      console.error("Penggunaan anggaran tidak dapat dihitung:", spendingError);
      continue;
    }
    const spent = (expenses ?? []).reduce((sum, item) => sum + Number(item.amount), 0);
    const limit = Number(budget.amount);
    const exceeded = spent >= limit && !budget.alert_100_sent_at;
    const nearing = spent >= limit * 0.8 && !budget.alert_80_sent_at;
    if (!exceeded && !nearing) continue;

    const timestamp = new Date().toISOString();
    const { error: updateError } = await client.from("budgets").update({
      ...(nearing ? { alert_80_sent_at: timestamp } : {}),
      ...(exceeded ? { alert_100_sent_at: timestamp } : {}),
    }).eq("id", budget.id).eq("user_id", userId);
    if (updateError) console.error("Status peringatan anggaran tidak dapat diperbarui:", updateError);
    await notify(`${exceeded ? "🚨 Anggaran 100% tercapai" : "⚠️ Anggaran mencapai 80%"}\n${budget.name}: Rp${spent.toLocaleString("id-ID")} / Rp${limit.toLocaleString("id-ID")}`);
  }
}
