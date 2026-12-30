import { describe, expect, it } from "vitest";
import { calculateAccountBalance, calculateSavingRate, getPeriodRange, getSixMonthStart } from "@/lib/finance";
import { formatMissingTransactionChoices } from "@/lib/telegram";
import { parseNaturalTransaction } from "@/lib/natural-transaction";
import { extractReceiptTotal } from "@/lib/receipt-total";
import { analyzeWeeklyTransactions } from "@/lib/weekly-financial-advice";

describe("financial calculations", () => {
  it("uses the Asia/Jakarta calendar day for period boundaries", () => {
    const range = getPeriodRange("today", new Date("2026-12-11T20:00:00.000Z"));
    expect(range.start).toBe("2026-12-11T17:00:00.000Z");
    expect(range.end).toBe("2026-12-12T16:59:59.999Z");
  });

  it("uses Monday through today for the current Jakarta week", () => {
    const range = getPeriodRange("week", new Date("2026-12-11T20:00:00.000Z"));
    expect(range.start).toBe("2026-12-06T17:00:00.000Z");
    expect(range.end).toBe("2026-12-12T16:59:59.999Z");
  });

  it("uses the configured payday through the day before the next payday", () => {
    const range = getPeriodRange("month", new Date("2026-12-30T10:00:00+07:00"), 30);
    expect(range.start).toBe("2026-12-29T17:00:00.000Z");
    expect(range.end).toBe("2027-01-29T16:59:59.999Z");
  });

  it("keeps the previous payday cycle when the current payday has not arrived", () => {
    const range = getPeriodRange("month", new Date("2026-12-29T10:00:00+07:00"), 30);
    expect(range.start).toBe("2026-11-29T17:00:00.000Z");
    expect(range.end).toBe("2026-12-29T16:59:59.999Z");
  });

  it("uses the last day of shorter months when the payday date does not exist", () => {
    const range = getPeriodRange("month", new Date("2027-02-28T10:00:00+07:00"), 30);
    expect(range.start).toBe("2027-02-27T17:00:00.000Z");
    expect(range.end).toBe("2027-03-29T16:59:59.999Z");
  });

  it("calculates saving rate and reports N/A for zero income", () => {
    expect(calculateSavingRate(2_000_000, 500_000)).toBe(75);
    expect(calculateSavingRate(0, 0)).toBeNull();
  });

  it("moves money between accounts without changing total balance", () => {
    const transfer = [{ type: "transfer" as const, amount: "75000", account_id: "cash", transfer_account_id: "bank" }];
    const cashBalance = calculateAccountBalance(100000, "cash", transfer);
    const bankBalance = calculateAccountBalance(200000, "bank", transfer);
    expect(cashBalance).toBe(25000);
    expect(bankBalance).toBe(275000);
    expect(cashBalance + bankBalance).toBe(300000);
  });

  it("keeps managed-fund payments out of personal account balances", () => {
    const transactions = [
      { type: "income" as const, amount: 100_000, account_id: "cash", transfer_account_id: null },
      { type: "expense" as const, amount: 30_000, account_id: "cash", transfer_account_id: null, counts_toward_personal_totals: false },
    ];
    expect(calculateAccountBalance(0, "cash", transactions)).toBe(100_000);
  });

  it("starts the cash-flow chart with the first day of the sixth Jakarta month", () => {
    expect(getSixMonthStart(new Date("2026-12-11T20:00:00.000Z"))).toBe("2026-06-30T17:00:00.000Z");
  });
});

describe("receipt total extraction", () => {
  it("prefers the grand total over item prices and subtotal", () => {
    expect(extractReceiptTotal("Subtotal Rp20.000\nRoti Rp14.323\nGRAND TOTAL Rp14.323")).toBe(14323);
  });

  it("recognizes Indonesian total labels and avoids treating change as the total", () => {
    expect(extractReceiptTotal("Jumlah tagihan 14.323\nTunai 20.000\nKembali 5.677")).toBe(14323);
  });

  it("returns no suggestion when a receipt has no total line", () => {
    expect(extractReceiptTotal("Kopi Rp14.323\nRoti Rp8.000")).toBeNull();
  });
});

describe("weekly financial advice", () => {
  it("compares personal income and expenses across the current and previous seven Jakarta days", () => {
    const advice = analyzeWeeklyTransactions([
      { type: "expense", amount: 1000, occurred_at: "2026-12-05T17:00:00+00:00", category_id: "food" },
      { type: "income", amount: 500000, occurred_at: "2026-12-10T03:00:00.000Z", category_id: null },
      { type: "expense", amount: 200000, occurred_at: "2026-12-10T04:00:00.000Z", category_id: "food" },
      { type: "expense", amount: 100000, occurred_at: "2026-12-02T03:00:00.000Z", category_id: "food" },
      { type: "transfer", amount: 300000, occurred_at: "2026-12-10T05:00:00.000Z", category_id: null },
    ], [{ id: "food", name: "Makanan" }], new Date("2026-12-11T12:00:00.000Z"));

    expect(advice.income).toBe(500000);
    expect(advice.expense).toBe(201000);
    expect(advice.previousExpense).toBe(100000);
    expect(advice.topCategory).toEqual({ name: "Makanan", amount: 201000 });
    expect(advice.transactionCount).toBe(3);
  });
});

describe("Telegram transaction parser", () => {
  const accounts = [{ id: "cash-id", name: "Cash" }];
  const categories = [{ id: "food-id", name: "Makanan", type: "expense" }];

  it("understands natural Indonesian spending descriptions", () => {
    const result = parseNaturalTransaction("Pengeluaran 15.000 makan siang Cash", accounts, categories);
    expect("data" in result).toBe(true);
    if ("data" in result && result.data) {
      expect(result.data.amount).toBe(15000);
      expect(result.data.type).toBe("expense");
      expect(result.data.account_id).toBe("cash-id");
      expect(result.data.category_id).toBe("food-id");
    }
  });

  it("parses quick-entry scripts with abbreviated Rupiah and bank account names", () => {
    const result = parseNaturalTransaction(
      "pengeluaran 12rb beli makan seabank",
      [{ id: "seabank-id", name: "SeaBank" }],
      [{ id: "food-id", name: "Makanan", type: "expense" }],
    );

    expect(result).toMatchObject({
      data: {
        type: "expense",
        amount: 12_000,
        account_id: "seabank-id",
        category_id: "food-id",
        description: "beli makan",
      },
    });
  });

  describe("Telegram transaction detail prompts", () => {
    it("names the single available account when the account is missing", () => {
      expect(formatMissingTransactionChoices("account", ["SeaBank"], "expense"))
        .toContain("Rekening yang tersedia saat ini:\n• SeaBank");
    });

    it("lists available categories for the transaction type", () => {
      expect(formatMissingTransactionChoices("category", ["Belanja", "Makanan"], "expense"))
        .toContain("Kategori yang tersedia saat ini:\n• Belanja\n• Makanan");
    });

    it("explains when no active account is available", () => {
      expect(formatMissingTransactionChoices("account", [], "income"))
        .toContain("belum ada rekening aktif");
    });
  });

  it("accepts tutorial examples with the /catat prefix without adding it to the description", () => {
    const exampleAccounts = [{ id: "cash-id", name: "Tunai" }, { id: "bank-id", name: "BCA" }];
    const exampleCategories = [
      { id: "food-id", name: "Makanan", type: "expense" },
      { id: "salary-id", name: "Gaji", type: "income" },
    ];
    const expense = parseNaturalTransaction("/catat Pengeluaran 25000 Makanan Tunai makan siang", exampleAccounts, exampleCategories);
    const income = parseNaturalTransaction("Pemasukan 500000 Gaji BCA", exampleAccounts, exampleCategories);

    expect("data" in expense && expense.data).toMatchObject({
      type: "expense",
      amount: 25000,
      account_id: "cash-id",
      category_id: "food-id",
      description: "makan siang",
    });
    expect("data" in income && income.data).toMatchObject({
      type: "income",
      amount: 500000,
      account_id: "bank-id",
      category_id: "salary-id",
      description: "Gaji",
    });
  });

  it("allows category and account to be selected after parsing the amount and type", () => {
    const result = parseNaturalTransaction("Pengeluaran 25000", accounts, categories);

    expect("data" in result && result.data).toMatchObject({
      type: "expense",
      amount: 25000,
      account_id: null,
      category_id: null,
      description: "",
    });
  });

  it("recognizes a category while leaving an unspecified account for clarification", () => {
    const result = parseNaturalTransaction(
      "pengeluaran 10.500 belanja beli sisir",
      [{ id: "seabank-id", name: "SeaBank" }],
      [{ id: "shopping-id", name: "Belanja", type: "expense" }],
    );

    expect("data" in result && result.data).toMatchObject({
      type: "expense",
      amount: 10500,
      category_id: "shopping-id",
      account_id: null,
      description: "beli sisir",
    });
  });

  it("asks for clarification when transaction type is ambiguous", () => {
    const result = parseNaturalTransaction("25000 Cash", accounts, categories);
    expect("error" in result).toBe(true);
  });
});
