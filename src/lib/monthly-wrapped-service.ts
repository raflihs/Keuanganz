import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { calculateMonthlyWrapped, jakartaDate, type WrappedTransaction } from "@/lib/monthly-wrapped";

type DatabaseClient = NonNullable<Awaited<ReturnType<typeof createClient>>> | ReturnType<typeof createAdminClient>;

function monthBounds(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const previous = new Date(Date.UTC(year, monthNumber - 2, 1));
  const next = new Date(Date.UTC(year, monthNumber, 1));
  const previousMonth = `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    previousMonth,
    previousStart: `${previousMonth}-01T00:00:00+07:00`,
    currentStart: `${month}-01T00:00:00+07:00`,
    currentEnd: `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01T00:00:00+07:00`,
  };
}

export async function buildMonthlyWrappedSnapshot(client: DatabaseClient, userId: string, month: string) {
  const { previousMonth, previousStart, currentStart, currentEnd } = monthBounds(month);
  const [{ data: transactions, error: transactionsError }, { data: goals, error: goalsError }] = await Promise.all([
    client.from("transactions").select("type,amount,occurred_at,category:categories(name)")
      .eq("user_id", userId).eq("status", "active").eq("counts_toward_personal_totals", true)
      .gte("occurred_at", new Date(previousStart).toISOString())
      .lt("occurred_at", new Date(currentEnd).toISOString())
      .order("occurred_at").range(0, 9999),
    client.from("savings_goals").select("name,current_amount,target_amount,status,updated_at").eq("user_id", userId),
  ]);
  const queryError = transactionsError ?? goalsError;
  if (queryError) throw new Error(queryError.message);
  if ((transactions?.length ?? 0) === 10000) throw new Error("Riwayat transaksi bulanan melebihi 10.000 baris.");
  if ((goals?.length ?? 0) === 1000) throw new Error("Jumlah target tabungan melebihi 1.000 baris.");

  const contributions: { amount: number | string; contributed_at: string }[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data: batch, error } = await client.from("savings_contributions").select("amount,contributed_at")
      .eq("user_id", userId)
      .gte("contributed_at", new Date(currentStart).toISOString())
      .lt("contributed_at", new Date(currentEnd).toISOString())
      .order("contributed_at", { ascending: true }).range(offset, offset + 999);
    if (error) throw new Error(error.message);
    contributions.push(...((batch ?? []) as typeof contributions));
    if ((batch?.length ?? 0) < 1000) break;
    if (offset === 9000) throw new Error("Kontribusi bulanan melebihi 10.000 baris.");
  }

  const transactionRows = (transactions ?? []) as unknown as (Omit<WrappedTransaction, "category_name"> & {
    category: { name: string } | { name: string }[] | null;
  })[];
  const normalized: WrappedTransaction[] = transactionRows.map(({ category, ...item }) => ({
    ...item,
    category_name: Array.isArray(category) ? category[0]?.name ?? null : category?.name ?? null,
  }));
  const monthlyRows = normalized.filter((item) => jakartaDate(item.occurred_at).startsWith(month));
  const previousRows = normalized.filter((item) => jakartaDate(item.occurred_at).startsWith(previousMonth));
  const previous = {
    income: previousRows.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0),
    expense: previousRows.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0),
  };
  const goalRows = goals ?? [];
  const goalsForMonth = goalRows.map((goal) => ({
    name: goal.name,
    current_amount: goal.current_amount,
    target_amount: goal.target_amount,
    status: goal.status,
    completed_this_month: goal.status === "completed" && jakartaDate(goal.updated_at).startsWith(month),
  }));
  const monthlyGoalContributions = contributions.reduce((sum, item) => sum + Number(item.amount), 0);
  return calculateMonthlyWrapped(month, monthlyRows, previous, goalsForMonth, monthlyGoalContributions);
}

export async function ensureMonthlyWrapped(client: DatabaseClient, userId: string, month: string) {
  const monthDate = `${month}-01`;
  const { data: existing, error: lookupError } = await client.from("monthly_financial_wrapped")
    .select("user_id,month,snapshot,motivation,motivation_source,generated_at")
    .eq("user_id", userId).eq("month", monthDate).maybeSingle();
  if (lookupError) throw new Error(lookupError.message);
  if (existing) return existing;

  const snapshot = await buildMonthlyWrappedSnapshot(client, userId, month);
  const { error: insertError } = await client.from("monthly_financial_wrapped").upsert({
    user_id: userId,
    month: monthDate,
    snapshot,
    motivation: snapshot.motivation,
    motivation_source: "fallback",
  }, { onConflict: "user_id,month", ignoreDuplicates: true });
  if (insertError) throw new Error(insertError.message);
  const { data, error } = await client.from("monthly_financial_wrapped")
    .select("user_id,month,snapshot,motivation,motivation_source,generated_at")
    .eq("user_id", userId).eq("month", monthDate).single();
  if (error) throw new Error(error.message);
  return data;
}
