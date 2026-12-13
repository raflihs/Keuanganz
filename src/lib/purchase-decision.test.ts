import { describe, expect, it } from "vitest";
import { calculatePurchaseDecision } from "@/lib/purchase-decision";

describe("purchase decision simulation", () => {
  it("calculates current, post-purchase, delayed, and goal effects without mutating input", () => {
    const goal = { id: "g1", name: "Dana Darurat", current_amount: 500_000, target_amount: 1_000_000, monthly_contribution_average: 100_000 };
    const input = { item_name: "Headphone", price: 300_000, current_balance: 2_000_000, intent: "want" as const, goal, average_daily_net: 10_000 };
    const result = calculatePurchaseDecision(input);
    expect(result.balance_after_purchase).toBe(1_700_000);
    expect(result.balance_before_purchase_in_30_days).toBe(2_300_000);
    expect(result.balance_after_waiting_30_days).toBe(2_000_000);
    expect(result.estimated_recovery_days).toBe(30);
    expect(result.goal?.estimated_delay_days_if_purchase_amount_would_otherwise_be_saved).toBe(90);
    expect(goal.current_amount).toBe(500_000);
  });

  it("does not claim a recovery date without positive historical net cash flow", () => {
    const result = calculatePurchaseDecision({ item_name: "Barang", price: 100, current_balance: 0, intent: "need", goal: null, average_daily_net: -1 });
    expect(result.estimated_recovery_days).toBeNull();
    expect(result.balance_after_purchase).toBe(-100);
  });
});
