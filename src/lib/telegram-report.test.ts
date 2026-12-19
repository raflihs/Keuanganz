import { describe, expect, it } from "vitest";
import { formatDailyReportTransactions, type DailyReportTransaction } from "@/lib/telegram-report";

const transaction = (overrides: Partial<DailyReportTransaction> = {}): DailyReportTransaction => ({
  type: "expense",
  amount: 10_500,
  description: "Belanja sisir",
  occurred_at: "2026-12-17T03:00:00.000Z",
  category_name: "Belanja",
  account_name: "SeaBank",
  transfer_account_name: null,
  ...overrides,
});

describe("Telegram daily report details", () => {
  it("shows Jakarta time, category, account, and formatted amount", () => {
    const message = formatDailyReportTransactions([transaction()]);
    expect(message).toContain("10.00 · Pengeluaran Rp10.500 — Belanja sisir · Belanja · SeaBank");
  });

  it("shows transfer source and destination without classifying it as income or expense", () => {
    const message = formatDailyReportTransactions([transaction({
      type: "transfer",
      description: "Pindah saldo",
      account_name: "BCA",
      transfer_account_name: "SeaBank",
      category_name: null,
    })]);
    expect(message).toContain("Transfer Rp10.500 — Pindah saldo · BCA → SeaBank");
  });

  it("reports an empty day and caps the displayed list", () => {
    expect(formatDailyReportTransactions([])).toContain("Belum ada transaksi hari ini.");
    const message = formatDailyReportTransactions(Array.from({ length: 22 }, (_, index) =>
      transaction({ description: `Transaksi ${index + 1}` }),
    ));
    expect(message).toContain("Transaksi 20");
    expect(message).not.toContain("Transaksi 21");
    expect(message).toContain("… dan 2 transaksi lainnya.");
  });

  it("supports the activity command's transaction heading", () => {
    expect(formatDailyReportTransactions([], "📋 TRANSAKSI HARI INI")).toBe("📋 TRANSAKSI HARI INI\nBelum ada transaksi hari ini.");
  });
});
