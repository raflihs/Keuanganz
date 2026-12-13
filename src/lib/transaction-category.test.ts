import { describe, expect, it } from "vitest";
import { getMerchantPattern, suggestTransactionCategory, type CategoryChoice } from "@/lib/transaction-category";

const categories: CategoryChoice[] = [
  { id: "shop", name: "Belanja", type: "expense" },
  { id: "transport", name: "Transportasi", type: "expense" },
  { id: "fun", name: "Hiburan", type: "expense" },
  { id: "salary", name: "Gaji", type: "income" },
];

describe("transaction category suggestions", () => {
  it.each([
    ["Indomaret beli sabun", "expense", "shop"],
    ["Pertamina isi bensin", "expense", "transport"],
    ["Netflix bulanan", "expense", "fun"],
    ["Gaji PT Finora", "income", "salary"],
  ] as const)("maps %s to a matching category", (description, type, id) => {
    expect(suggestTransactionCategory(description, type, categories, [], [])?.category.id).toBe(id);
  });

  it("prefers the user's explicit rule and learns a stable merchant key", () => {
    expect(suggestTransactionCategory("Kopi Kenangan latte", "expense", categories, [
      { normalized_pattern: "kopi kenangan", category_id: "fun", source: "user" },
    ], [])).toMatchObject({ category: { id: "fun" }, source: "user" });
    expect(getMerchantPattern("Beli Indomaret kebutuhan")).toBe("indomaret");
    expect(getMerchantPattern("Beli sisir")).toBe("");
    expect(getMerchantPattern("Pengeluaran 10.500 belanja beli sisir")).toBe("");
  });

  it("uses repeated history only when one category is consistently dominant", () => {
    const history = [
      { description: "Kopi Kenangan bulanan", category_id: "fun", type: "expense" as const },
      { description: "Kopi Kenangan film", category_id: "fun", type: "expense" as const },
    ];
    expect(suggestTransactionCategory("Kopi Kenangan lagi", "expense", categories, [], history)?.source).toBe("history");
  });
});
