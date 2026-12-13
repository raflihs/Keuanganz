import { describe, expect, it } from "vitest";
import { detectTransactionAnomalies } from "@/lib/anomalies";
import type { InsightTransaction } from "@/lib/advanced-finance";

const target: InsightTransaction = {
  id: "new-expense",
  type: "expense",
  amount: 250_000,
  occurred_at: "2026-12-13T04:00:00.000Z",
  account_id: "account-1",
  category_id: "food",
  category_name: "Makanan",
  description: "Makan malam",
};

describe("transaction anomaly detection", () => {
  it("flags a likely duplicate with matching amount, category, account, and nearby date", () => {
    const similar = { ...target, id: "prior", amount: 250_000, description: "Makan siang", occurred_at: "2026-12-12T04:00:00.000Z" };
    const result = detectTransactionAnomalies(target, [similar]);

    expect(result[0]).toMatchObject({ kind: "possible_duplicate", severity: "high" });
  });

  it("detects an unusual expense and category spike against the user's previous records", () => {
    const history = Array.from({ length: 20 }, (_, index) => ({
      ...target,
      id: `prior-${index}`,
      amount: 30_000,
      description: "Makan sebelumnya",
      occurred_at: new Date(Date.UTC(2026, 8, 5 + index * 4, 4)).toISOString(),
    }));
    const result = detectTransactionAnomalies(target, history);

    expect(result.map((item) => item.kind)).toEqual(["unusual_expense", "category_spike"]);
  });

  it("does not compare transactions from different accounts as duplicates", () => {
    const similar = { ...target, id: "other-account", account_id: "account-2" };
    const result = detectTransactionAnomalies(target, [similar]);

    expect(result.some((item) => item.kind === "possible_duplicate")).toBe(false);
  });
});
