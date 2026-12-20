import { describe, expect, it } from "vitest";
import { fundAllocationSchema, generateFundScheduleDates, parseNaturalFund } from "@/lib/fund-schema";

describe("fund allocation schedules", () => {
  it("generates recurring dates and rejects an end date that is too early", () => {
    const allocation = fundAllocationSchema.parse({
      name: "Transfer adik",
      installment_amount: 300000,
      frequency: "weekly",
      installment_count: 4,
      start_date: "2026-12-20",
    });
    expect(generateFundScheduleDates(allocation)).toEqual([
      "2026-12-20",
      "2026-12-27",
      "2027-01-03",
      "2027-01-10",
    ]);
    expect(() => generateFundScheduleDates({ ...allocation, end_date: "2027-01-09" }))
      .toThrow("Tanggal selesai terlalu awal");
  });

  it("requires one installment for a one-time allocation", () => {
    expect(fundAllocationSchema.safeParse({
      name: "Bayar listrik",
      installment_amount: 150000,
      frequency: "once",
      installment_count: 2,
      start_date: "2026-12-20",
    }).success).toBe(false);
  });

  it("creates a single schedule for a valid one-time allocation", () => {
    const allocation = fundAllocationSchema.parse({
      name: "Transfer minggu ini",
      installment_amount: 300000,
      frequency: "once",
      installment_count: 1,
      start_date: "2026-12-20",
    });

    expect(generateFundScheduleDates(allocation)).toEqual(["2026-12-20"]);
  });
});

describe("natural fund input", () => {
  const accountId = "9a7df75c-820c-43f9-ae25-bb13c1d74229";
  const input = "Saya menerima uang dari ibu sebesar 1.400.000. Tolong buatkan pengelolaan dana dengan rincian transfer adik 300 ribu setiap minggu selama 4 minggu, listrik 150 ribu, dan transfer lainnya 50 ribu.";

  it("parses the source, received amount, allocations, and weekly installments", () => {
    const result = parseNaturalFund(input, accountId, "2026-12-20");
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.source).toBe("ibu");
    expect(result.amount_received).toBe(1_400_000);
    expect(result.account_id).toBe(accountId);
    expect(result.fund_type).toBe("family_trust");
    expect(result.counts_as_income).toBe(false);
    expect(result.allocations.map(({ name, installment_amount, installment_count, frequency }) => ({
      name, installment_amount, installment_count, frequency,
    }))).toEqual([
      { name: "transfer adik", installment_amount: 300_000, installment_count: 4, frequency: "weekly" },
      { name: "listrik", installment_amount: 150_000, installment_count: 1, frequency: "once" },
      { name: "transfer lainnya", installment_amount: 50_000, installment_count: 1, frequency: "once" },
    ]);
    expect(result.allocations.reduce((sum, allocation) => sum + allocation.installment_amount * allocation.installment_count, 0))
      .toBe(result.amount_received);
  });

  it("rejects allocation totals above the amount received", () => {
    const result = parseNaturalFund(
      "Saya menerima uang dari ibu sebesar 1.000.000. Transfer adik 300 ribu setiap minggu selama 4 minggu.",
      accountId,
      "2026-12-20",
    );
    expect(result).toHaveProperty("error");
  });

  it("rejects excessive recurring installment counts without generating a huge schedule", () => {
    const result = parseNaturalFund(
      "Saya menerima 1 juta dari ibu. Transfer adik 1 ribu setiap minggu selama 999999 minggu.",
      accountId,
      "2026-12-20",
    );
    expect(result).toEqual({ error: "Jumlah pembayaran berulang harus antara 1 dan 365." });
  });
});
