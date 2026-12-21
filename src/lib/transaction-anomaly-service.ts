import type { SupabaseClient } from "@supabase/supabase-js";
import { detectTransactionAnomalies } from "@/lib/anomalies";
import type { InsightTransaction } from "@/lib/advanced-finance";
import { sendTelegramMessage } from "@/lib/telegram";

type RawTransaction = Omit<InsightTransaction, "category_name"> & {
  category: { name: string } | { name: string }[] | null;
};

type DuplicateCandidate = {
  type: "income" | "expense" | "transfer";
  amount: number;
  account_id: string;
  transfer_account_id: string | null;
  category_id: string | null;
  occurred_at: string;
};

function normalizeTransaction(row: RawTransaction): InsightTransaction {
  const { category, ...transaction } = row;
  return {
    ...transaction,
    category_name: Array.isArray(category) ? category[0]?.name ?? null : category?.name ?? null,
  };
}

export async function inspectNewTransaction(
  client: SupabaseClient,
  userId: string,
  transactionId: string,
) {
  const { data: rawTransaction, error: transactionError } = await client.from("transactions")
    .select("id,type,amount,occurred_at,account_id,category_id,description,category:categories(name)")
    .eq("user_id", userId)
    .eq("id", transactionId)
    .eq("status", "active")
    .eq("counts_toward_personal_totals", true)
    .maybeSingle();
  if (transactionError) throw new Error(`Anomaly transaction lookup failed: ${transactionError.message}`);
  if (!rawTransaction) return [];
  const transaction = normalizeTransaction(rawTransaction as unknown as RawTransaction);
  if (transaction.type === "transfer") return [];

  const historyStart = new Date(new Date(transaction.occurred_at).getTime() - 180 * 24 * 60 * 60 * 1000).toISOString();
  const historyEnd = new Date(new Date(transaction.occurred_at).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
  const historyRows: RawTransaction[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data, error } = await client.from("transactions")
      .select("id,type,amount,occurred_at,account_id,category_id,description,category:categories(name)")
      .eq("user_id", userId)
      .eq("status", "active")
      .eq("counts_toward_personal_totals", true)
      .neq("id", transaction.id)
      .lte("occurred_at", historyEnd)
      .gte("occurred_at", historyStart)
      .order("occurred_at", { ascending: false })
      .range(offset, offset + 999);
    if (error) throw new Error(`Anomaly history lookup failed: ${error.message}`);
    const batch = (data ?? []) as unknown as RawTransaction[];
    historyRows.push(...batch);
    if (batch.length < 1000) break;
    if (offset === 9000) throw new Error("Anomaly analysis exceeded the 10,000-transaction history limit.");
  }
  const anomalies = detectTransactionAnomalies(transaction, historyRows.map(normalizeTransaction));
  const saved = [];
  for (const anomaly of anomalies) {
    const { data, error } = await client.from("financial_anomalies").insert({
      user_id: userId,
      transaction_id: transaction.id,
      ...anomaly,
    }).select("id,kind,severity,description").single();
    if (error?.code === "23505") continue;
    if (error) throw new Error(`Anomaly record creation failed: ${error.message}`);
    if (data) saved.push(data);
  }
  if (saved.length) {
    const [{ data: preferences, error: preferenceError }, { data: connection, error: connectionError }] = await Promise.all([
      client.from("notification_preferences").select("anomaly_alerts").eq("user_id", userId).maybeSingle(),
      client.from("telegram_connections").select("telegram_chat_id").eq("user_id", userId).maybeSingle(),
    ]);
    if (preferenceError || connectionError) {
      console.error("Peringatan anomali disimpan, tetapi preferensi Telegram tidak dapat dimuat:", preferenceError ?? connectionError);
    } else if (preferences?.anomaly_alerts && connection?.telegram_chat_id) {
      for (const anomaly of saved) {
        try {
          await sendTelegramMessage(connection.telegram_chat_id, `⚠️ Anomali keuangan terdeteksi\n${anomaly.description}`, {
            inline_keyboard: [[
              { text: "Abaikan", callback_data: `anom:ignore:${anomaly.id}` },
              { text: "Tandai ditinjau", callback_data: `anom:confirm:${anomaly.id}` },
            ]],
          });
        } catch (error) {
          console.error("Anomali disimpan, tetapi notifikasi Telegram gagal dikirim:", error);
        }
      }
    }
  }
  return saved;
}

export async function findPotentialDuplicate(
  client: SupabaseClient,
  userId: string,
  transaction: DuplicateCandidate,
) {
  const occurredAt = new Date(transaction.occurred_at).getTime();
  const start = new Date(occurredAt - 2 * 24 * 60 * 60 * 1000).toISOString();
  const end = new Date(occurredAt + 2 * 24 * 60 * 60 * 1000).toISOString();
  let query = client.from("transactions")
    .select("id,description,amount,occurred_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .eq("type", transaction.type)
    .eq("amount", transaction.amount)
    .eq("account_id", transaction.account_id)
    .eq("counts_toward_personal_totals", true)
    .gte("occurred_at", start)
    .lte("occurred_at", end);
  if (transaction.type === "transfer") {
    query = query.eq("transfer_account_id", transaction.transfer_account_id);
  } else if (transaction.category_id) {
    query = query.eq("category_id", transaction.category_id);
  } else {
    query = query.is("category_id", null);
  }
  const { data, error } = await query.order("occurred_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`Duplicate transaction lookup failed: ${error.message}`);
  return data;
}
