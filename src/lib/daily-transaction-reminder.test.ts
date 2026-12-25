import { describe, expect, it } from "vitest";
import { formatDailyTransactionReminder } from "@/lib/daily-transaction-reminder";

describe("daily transaction reminder", () => {
  it("keeps the empty-day reminder", () => {
    expect(formatDailyTransactionReminder([])).toContain("Belum ada transaksi yang dicatat hari ini.");
  });

  it("includes today's transactions and keeps transfers separate from income and expenses", () => {
    const message = formatDailyTransactionReminder([
      { type: "income", amount: 500_000, description: "Gaji", occurred_at: "2026-12-17T02:00:00.000Z" },
      { type: "expense", amount: 10_500, description: "Belanja sisir", occurred_at: "2026-12-17T03:00:00.000Z" },
      { type: "transfer", amount: 20_000, description: "Pindah rekening", occurred_at: "2026-12-17T04:00:00.000Z" },
    ]);

    expect(message).toContain("Pemasukan: Rp500.000");
    expect(message).toContain("Pengeluaran: Rp10.500");
    expect(message).toContain("Transfer: 1 transaksi");
    expect(message).toContain("09.00 · Pemasukan Rp500.000 — Gaji");
    expect(message).toContain("11.00 · Transfer Rp20.000 — Pindah rekening");
  });

  it("excludes third-party fund payments from the personal summary and reminder", () => {
    const transactions = [
      { type: "expense" as const, amount: 50_000, description: "Belanja pribadi", occurred_at: "2026-12-17T03:00:00.000Z" },
      { type: "expense" as const, amount: 200_000, description: "Bayar dana titipan", occurred_at: "2026-12-17T04:00:00.000Z", counts_toward_personal_totals: false },
    ];
    const message = formatDailyTransactionReminder(transactions);
    expect(message).toContain("Pengeluaran: Rp50.000");
    expect(message).not.toContain("Bayar dana titipan");
  });

  it("limits the displayed list while reporting omitted transactions", () => {
    const transactions = Array.from({ length: 12 }, (_, index) => ({
      type: "expense" as const,
      amount: 1_000,
      description: `Transaksi ${index + 1}`,
      occurred_at: "2026-12-17T03:00:00.000Z",
    }));

    const message = formatDailyTransactionReminder(transactions);
    expect(message).toContain("Transaksi 10");
    expect(message).not.toContain("Transaksi 11");
    expect(message).toContain("… dan 2 transaksi lainnya.");
  });
});
