export type CategoryChoice = { id: string; name: string; type: "income" | "expense" };
export type CategoryRule = { normalized_pattern: string; category_id: string; source: "user" | "learned" };
export type CategoryHistory = { description: string; category_id: string; type: "income" | "expense" };

const ignoredLeadingWords = new Set(["beli", "bayar", "belanja", "pembayaran", "pengeluaran", "pemasukan", "transaksi", "catat", "di", "ke", "via", "dari", "untuk"]);

export function normalizeCategoryText(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("id-ID").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

export function getMerchantPattern(description: string) {
  if (/^\s*(?:\d|(?:pengeluaran|pemasukan|transaksi)\s+\d)/i.test(description)) return "";
  const words = normalizeCategoryText(description).split(" ").filter(Boolean);
  const startsWithAction = ignoredLeadingWords.has(words[0] ?? "");
  while (words.length > 1 && ignoredLeadingWords.has(words[0] ?? "")) words.shift();
  if (startsWithAction && words.length === 1) return "";
  return words[0]?.slice(0, 80) ?? "";
}

function categoryNameMatches(category: CategoryChoice, terms: string[]) {
  const name = normalizeCategoryText(category.name);
  return terms.some((term) => name.includes(term));
}

export function suggestTransactionCategory(
  description: string,
  type: "income" | "expense",
  categories: CategoryChoice[],
  rules: CategoryRule[],
  history: CategoryHistory[],
) {
  const normalized = normalizeCategoryText(description);
  if (!normalized) return null;
  const paddedDescription = ` ${normalized} `;
  const available = categories.filter((category) => category.type === type);
  const applicableRules = rules
    .filter((rule) => {
      const pattern = normalizeCategoryText(rule.normalized_pattern);
      return rule.category_id && pattern && paddedDescription.includes(` ${pattern} `);
    })
    .sort((a, b) => normalizeCategoryText(b.normalized_pattern).length - normalizeCategoryText(a.normalized_pattern).length);
  const rule = applicableRules.find((candidate) => available.some((category) => category.id === candidate.category_id));
  if (rule) {
    const category = available.find((item) => item.id === rule.category_id);
    if (category) return { category, source: rule.source, confidence: rule.source === "user" ? 1 : 0.95 };
  }

  const merchant = getMerchantPattern(description);
  if (merchant) {
    const historicalIds = history
      .filter((item) => item.type === type && getMerchantPattern(item.description) === merchant)
      .map((item) => item.category_id);
    if (historicalIds.length) {
      const counts = new Map<string, number>();
      for (const id of historicalIds) counts.set(id, (counts.get(id) ?? 0) + 1);
      const [categoryId, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      const category = available.find((item) => item.id === categoryId);
      if (category && count >= 2 && count / historicalIds.length >= 0.75) {
        return { category, source: "history" as const, confidence: count / historicalIds.length };
      }
    }
  }

  const mappings: { match: RegExp; type: "income" | "expense"; names: string[] }[] = [
    { match: /\b(indomaret|alfamart|supermarket|minimarket)\b/, type: "expense", names: ["belanja", "makanan"] },
    { match: /\b(pertamina|shell|spbu|bensin|pom bensin)\b/, type: "expense", names: ["transportasi"] },
    { match: /\b(netflix|spotify|youtube premium|disney)\b/, type: "expense", names: ["hiburan"] },
    { match: /\b(gaji|salary|payroll)\b/, type: "income", names: ["gaji"] },
  ];
  const mapping = mappings.find((item) => item.type === type && item.match.test(normalized));
  if (mapping) {
    const category = available.find((item) => categoryNameMatches(item, mapping.names));
    if (category) return { category, source: "merchant", confidence: 0.85 };
  }
  return null;
}
