import { createClient } from "@/lib/supabase/server";
import type {
  FinancialInsightInput,
  InsightTransaction,
  RecurringPlan,
} from "@/lib/advanced-finance";

type RawTransaction = Omit<InsightTransaction, "category_name"> & {
  category: { name: string } | { name: string }[] | null;
};

export async function loadInsightInput(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
) {
  const now = new Date();
  const historyStart = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000).toISOString();
  const [{ data: totals, error: totalsError }, { data: recurring, error: recurringError }, { data: budgets, error: budgetsError }, { data: goals, error: goalsError }, { data: contributions, error: contributionsError }] = await Promise.all([
    supabase.rpc("get_financial_totals", { p_start: historyStart, p_end: now.toISOString() }),
    supabase.from("recurring_transactions").select("type,amount,account_id,category_id,description,frequency,next_occurrence").eq("is_active", true),
    supabase.from("budgets").select("amount,category_id,period_start,period_end"),
    supabase.from("savings_goals").select("id,name,target_amount,current_amount,status"),
    supabase.from("savings_contributions").select("goal_id,amount,contributed_at").gte("contributed_at", new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString()),
  ]);
  const queryError = totalsError ?? recurringError ?? budgetsError ?? goalsError ?? contributionsError;
  if (queryError) throw new Error(queryError.message);

  const rows: RawTransaction[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data, error } = await supabase.from("transactions")
      .select("id,type,amount,occurred_at,account_id,category_id,description,category:categories(name)")
      .eq("status", "active").eq("counts_toward_personal_totals", true)
      .gte("occurred_at", historyStart)
      .lte("occurred_at", now.toISOString())
      .order("occurred_at", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as unknown as RawTransaction[];
    rows.push(...batch);
    if (batch.length < 1000) break;
    if (offset === 9000) throw new Error("Riwayat transaksi melebihi 10.000 baris. Persempit rentang data sebelum menghitung analisis.");
  }
  const transactions: InsightTransaction[] = rows.map(({ category, ...transaction }) => ({
    ...transaction,
    category_name: Array.isArray(category) ? category[0]?.name ?? null : category?.name ?? null,
  }));
  const input: FinancialInsightInput = {
    currentBalance: Number(totals?.[0]?.total_balance ?? 0),
    transactions,
    recurring: (recurring ?? []) as RecurringPlan[],
    budgets: budgets ?? [],
    goals: goals ?? [],
    contributions: contributions ?? [],
  };
  return { input, now };
}
