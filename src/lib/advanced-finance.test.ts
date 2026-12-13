import { describe, expect, it } from "vitest";
import {
  calculateFinancialHealth,
  calculateForecast,
  simulateFinancialScenario,
  validateSimulation,
  type FinancialInsightInput,
} from "@/lib/advanced-finance";

const now = new Date("2026-12-13T03:00:00.000Z");
const input: FinancialInsightInput = {
  currentBalance: 1_000_000,
  transactions: [
    {
      id: "recurring-actual",
      type: "expense",
      amount: 20_000,
      occurred_at: "2026-12-01T04:00:00.000Z",
      account_id: "account-1",
      category_id: "rent",
      category_name: "Kost",
      description: "Sewa",
    },
    {
      id: "income-actual",
      type: "income",
      amount: 90_000,
      occurred_at: "2026-12-12T04:00:00.000Z",
      account_id: "account-1",
      category_id: "salary",
      category_name: "Gaji",
      description: "Gaji",
    },
  ],
  recurring: [{
    type: "expense",
    amount: 20_000,
    account_id: "account-1",
    category_id: "rent",
    description: "Sewa",
    frequency: "monthly",
    next_occurrence: "2026-12-20",
  }],
  budgets: [],
  goals: [{ id: "goal-1", name: "Dana Darurat", target_amount: 900_000, current_amount: 300_000, status: "active" }],
  contributions: [{ goal_id: "goal-1", amount: 90_000, contributed_at: "2026-12-01T04:00:00.000Z" }],
};

describe("advanced financial insights", () => {
  it("projects historical cash flow and scheduled recurring transactions without changing actual data", () => {
    const result = calculateForecast(input, now);
    const projection = result.horizons.find((item) => item.days === 30);

    expect(result.current_balance).toBe(1_000_000);
    expect(result.daily_net_average).toBe(1_000);
    expect(projection?.scheduled_net).toBe(-20_000);
    expect(projection?.projected_balance).toBe(1_010_000);
  });

  it("does not claim a statistical uncertainty range without historical activity", () => {
    const result = calculateForecast({ ...input, transactions: [] }, now);

    expect(result.uncertainty_available).toBe(false);
    expect(result.horizons.find((item) => item.days === 30)?.lower_estimate).toBeNull();
  });

  it("estimates goal completion from recorded contributions and leaves unsupported health metrics unavailable", () => {
    const forecast = calculateForecast(input, now);
    const health = calculateFinancialHealth(input, now);

    expect(forecast.savings_goal_forecasts[0]).toMatchObject({
      remaining: 600_000,
      daily_contribution_average: 1_000,
      estimated_completion_date: "2028-08-04",
    });
    expect(health.components.find((item) => item.key === "debt_ratio")?.score).toBeNull();
    expect(health.score).toEqual(expect.any(Number));
  });

  it("simulates income, expense reduction, purchases, and savings allocation without mutating inputs", () => {
    const scenario = {
      monthly_income_change: 100_000,
      monthly_expense_reduction: 50_000,
      purchase_amount: 200_000,
      monthly_savings_allocation: 10_000,
      goal_id: "goal-1",
    };
    const result = simulateFinancialScenario(input, scenario, now);

    expect(result[0]).toMatchObject({
      days: 30,
      simulated_available_balance: 950_000,
      goal_projected_amount: 310_000,
    });
    expect(input.currentBalance).toBe(1_000_000);
  });

  it("rejects malformed or negative outflow simulation inputs", () => {
    expect(validateSimulation({ monthly_income_change: 0, monthly_expense_reduction: -1, purchase_amount: 0, monthly_savings_allocation: 0, goal_id: null })).toBeNull();
    expect(validateSimulation({ monthly_income_change: 0, monthly_expense_reduction: 0, purchase_amount: 0, monthly_savings_allocation: 0, goal_id: "not-an-id" })).toBeNull();
  });
});
