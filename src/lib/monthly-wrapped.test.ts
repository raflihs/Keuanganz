import { describe, expect, it } from "vitest";
import { calculateMonthlyWrapped } from "@/lib/monthly-wrapped";

describe("monthly financial wrapped", () => {
  it("summarizes actual transactions, compares months, and awards only data-backed badges", () => {
    const result = calculateMonthlyWrapped("2026-11", [
      { type: "income", amount: 5_000_000, occurred_at: "2026-11-02T03:00:00Z", category_name: "Gaji" },
      { type: "expense", amount: 1_000_000, occurred_at: "2026-11-03T03:00:00Z", category_name: "Kost" },
      { type: "expense", amount: 100_000, occurred_at: "2026-11-04T03:00:00Z", category_name: "Makanan" },
      { type: "expense", amount: 250_000, occurred_at: "2026-11-04T04:00:00Z", category_name: "Dana titipan", counts_toward_personal_totals: false },
      { type: "transfer", amount: 900_000, occurred_at: "2026-11-05T03:00:00Z", category_name: null },
    ], { income: 4_000_000, expense: 1_500_000 }, [
      { name: "Dana Darurat", current_amount: 500_000, target_amount: 1_000_000, status: "active" },
    ], 100_000);
    expect(result).toMatchObject({
      income: 5_000_000,
      expense: 1_100_000,
      net: 3_900_000,
      transaction_count: 4,
      top_expense_category: { name: "Kost", amount: 1_000_000 },
      lowest_spending_day: { date: "2026-11-04", amount: 100_000 },
      previous_month: { income_change: 1_000_000, expense_change: -400_000 },
    });
    expect(result.achievement_badges).toContain("Arus Kas Positif");
    expect(result.achievement_badges).toContain("Pengeluaran Lebih Hemat");
  });
});
