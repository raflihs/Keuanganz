import { NextResponse } from "next/server";
import { buildDashboardAnalytics, type DashboardBudget, type DashboardContribution, type DashboardTransaction } from "@/lib/dashboard-analytics";
import { getFeaturePreferences } from "@/lib/server-feature-settings";
import { createClient } from "@/lib/supabase/server";
import { jakartaDate } from "@/lib/monthly-wrapped";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    const features = await getFeaturePreferences(supabase, user.id);
    if (![
      features.spending_heatmap,
      features.sankey_cash_flow,
      features.financial_timeline,
      features.budget_comparison,
      features.expense_leaderboard,
    ].some(Boolean)) return NextResponse.json({ analytics: null });
    const today = jakartaDate(new Date());
    const start = new Date(`${today}T12:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 364);
    const startDate = start.toISOString().slice(0, 10);
    const startInstant = new Date(`${startDate}T00:00:00+07:00`).toISOString();
    const [{ data: budgets, error: budgetError }, { data: contributions, error: contributionError }, { data: totals, error: totalsError }] = await Promise.all([
      supabase.from("budgets").select("id,name,amount,category_id,period_start,period_end,category:categories(name)")
        .lte("period_start", today).gte("period_end", today),
      supabase.from("savings_contributions").select("id,amount,contributed_at,note,goal:savings_goals(name)")
        .gte("contributed_at", startInstant).order("contributed_at", { ascending: false }).limit(500),
      supabase.rpc("get_financial_totals", { p_start: startInstant, p_end: new Date().toISOString() }),
    ]);
    if (budgetError || contributionError || totalsError) throw new Error(budgetError?.message ?? contributionError?.message ?? totalsError?.message);

    const transactions: DashboardTransaction[] = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const { data, error } = await supabase.from("transactions")
        .select("id,type,amount,description,occurred_at,category_id,category:categories(name)")
        .eq("status", "active").eq("counts_toward_personal_totals", true)
        .gte("occurred_at", startInstant).lte("occurred_at", new Date().toISOString())
        .order("occurred_at", { ascending: true }).range(offset, offset + 999);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as unknown as (Omit<DashboardTransaction, "category_name"> & {
        category: { name: string } | { name: string }[] | null;
      })[];
      transactions.push(...rows.map(({ category, ...item }) => ({
        ...item,
        category_name: Array.isArray(category) ? category[0]?.name ?? null : category?.name ?? null,
      })));
      if ((data?.length ?? 0) < 1000) break;
      if (offset === 9000) throw new Error("Riwayat untuk visualisasi melebihi 10.000 transaksi.");
    }

    const normalizedBudgets = ((budgets ?? []) as unknown as (Omit<DashboardBudget, "category_name"> & {
      category: { name: string } | { name: string }[] | null;
    })[]).map(({ category, ...budget }) => ({
      ...budget,
      category_name: Array.isArray(category) ? category[0]?.name ?? null : category?.name ?? null,
    }));
    return NextResponse.json({
      analytics: buildDashboardAnalytics(
        transactions,
        normalizedBudgets,
        (contributions ?? []) as unknown as DashboardContribution[],
        today,
        Number(totals?.[0]?.total_balance ?? 0),
      ),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Visualisasi keuangan gagal dimuat:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Analitik tidak dapat dimuat." }, { status: 500 });
  }
}
