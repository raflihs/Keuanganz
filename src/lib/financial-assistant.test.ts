import { describe, expect, it } from "vitest";
import {
  buildFinancialAssistantContext,
  countAssistantWords,
  getAssistantInitialTimeout,
  getAssistantRetryTimeout,
} from "@/lib/financial-assistant";
import type { FinancialInsightInput } from "@/lib/advanced-finance";

const input: FinancialInsightInput = {
  currentBalance: 2_000_000,
  transactions: [{
    id: "transaction-id",
    type: "expense",
    amount: 50_000,
    occurred_at: "2026-12-10T12:00:00.000Z",
    account_id: "account-id",
    category_id: "food-id",
    category_name: "Makanan",
    description: "Private transaction description",
  }],
  recurring: [],
  budgets: [{ amount: 500_000, category_id: "food-id", period_start: "2026-12-01", period_end: "2026-12-31" }],
  goals: [{ id: "goal-id", name: "Dana Darurat", target_amount: 1_000_000, current_amount: 200_000, status: "active" }],
  contributions: [],
};

describe("buildFinancialAssistantContext", () => {
  it("sends aggregate financial facts while omitting raw transaction and account identifiers", () => {
    const context = buildFinancialAssistantContext(input, new Date("2026-12-13T04:00:00.000Z"));
    const serialized = JSON.stringify(context);

    expect(context.current_total_balance_idr).toBe(2_000_000);
    expect(context.active_budgets[0]).toMatchObject({
      category: "Makanan",
      limit_idr: 500_000,
      spent_idr: 50_000,
    });
    expect(serialized).not.toContain("Private transaction description");
    expect(serialized).not.toContain("account-id");
    expect(serialized).not.toContain("transaction-id");
  });
});

describe("countAssistantWords", () => {
  it("counts a short answer so the assistant can request an expansion", () => {
    expect(countAssistantWords("Sisa dana Anda Rp1.500.000 per bulan.")).toBe(6);
  });

  it("handles whitespace and empty text", () => {
    expect(countAssistantWords("  ")).toBe(0);
    expect(countAssistantWords("Rencana\nmenabung 300 ribu")).toBe(4);
  });
});

describe("getAssistantRetryTimeout", () => {
  it("uses the available function time instead of a short fixed retry timeout", () => {
    expect(getAssistantRetryTimeout(40_000)).toBe(39_000);
  });

  it("keeps a second request within the configured maximum and leaves route overhead", () => {
    expect(getAssistantRetryTimeout(58_000)).toBe(45_000);
    expect(getAssistantRetryTimeout(500)).toBe(0);
  });
});

describe("getAssistantInitialTimeout", () => {
  it("uses almost all remaining route time for the primary Gemini response", () => {
    expect(getAssistantInitialTimeout(58_000)).toBe(55_000);
    expect(getAssistantInitialTimeout(40_000)).toBe(39_000);
    expect(getAssistantInitialTimeout(500)).toBe(0);
  });
});
