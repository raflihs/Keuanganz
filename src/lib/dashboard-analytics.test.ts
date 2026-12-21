import { describe, expect, it } from "vitest";
import { buildDashboardAnalytics } from "@/lib/dashboard-analytics";

describe("dashboard analytics", () => {
  it("builds a 365-day spending calendar and excludes transfers from cash-flow totals", () => {
    const result = buildDashboardAnalytics([
      { id: "1", type: "income", amount: 1_000_000, description: "Gaji", occurred_at: "2026-12-13T04:00:00Z", category_id: "g", category_name: "Gaji" },
      { id: "2", type: "expense", amount: 100_000, description: "Makan", occurred_at: "2026-12-13T05:00:00Z", category_id: "f", category_name: "Makanan" },
      { id: "3", type: "transfer", amount: 500_000, description: "Pindah", occurred_at: "2026-12-13T06:00:00Z", category_id: null, category_name: null },
    ], [], [], "2026-12-14");
    expect(result.heatmap).toHaveLength(365);
    expect(result.totals).toEqual({ income: 1_000_000, expense: 100_000, net: 900_000 });
    expect(result.flows.expenses).toEqual([{ name: "Makanan", amount: 100_000 }]);
  });

  it("compares active budgets with actual expenses and ranks recent spending", () => {
    const result = buildDashboardAnalytics([
      { id: "1", type: "expense", amount: 300, description: "Makan", occurred_at: "2026-12-13T10:00:00Z", category_id: "food", category_name: "Makanan" },
    ], [{
      id: "b1", name: "Makan", amount: 500, category_id: "food", category_name: "Makanan", period_start: "2026-12-01", period_end: "2026-12-31",
    }], [], "2026-12-14");
    expect(result.budgetComparison[0]).toMatchObject({ budget: 500, actual: 300, remaining: 200 });
    expect(result.leaderboard[0]).toMatchObject({ name: "Makanan", amount: 300 });
  });

  it("excludes third-party fund payments from personal expense analytics", () => {
    const result = buildDashboardAnalytics([
      { id: "1", type: "expense", amount: 300, description: "Makan", occurred_at: "2026-12-13T10:00:00Z", category_id: "food", category_name: "Makanan" },
      { id: "2", type: "expense", amount: 700, description: "Pembayaran dana", occurred_at: "2026-12-13T11:00:00Z", category_id: "fund", category_name: "Dana", counts_toward_personal_totals: false },
    ], [], [], "2026-12-14");
    expect(result.totals.expense).toBe(300);
    expect(result.heatmap.find((day) => day.date === "2026-12-13")?.expense).toBe(300);
    expect(result.flows.expenses).toEqual([{ name: "Makanan", amount: 300 }]);
  });
});
