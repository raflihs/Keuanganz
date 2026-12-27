type NaturalTransactionData = {
  type: "income" | "expense";
  amount: number;
  category_id: string | null;
  account_id: string | null;
  transfer_account_id: null;
  occurred_at: string;
  description: string;
  payment_method: null;
  notes: null;
};

type NaturalTransactionParse = { error: string } | { data: NaturalTransactionData };

export function parseNaturalTransaction(
  text: string,
  accounts: { id: string; name: string }[],
  categories: { id: string; name: string; type: string }[],
): NaturalTransactionParse {
  const amountMatch = text.match(/(?:rp\s*)?(\d[\d.,]*)(?:\s*(rb|ribu|jt|juta))?/i);
  if (!amountMatch) return { error: "Nominal belum ditemukan. Contoh: pengeluaran 12rb beli makan SeaBank." } as const;
  const suffix = (amountMatch[2] ?? "").toLowerCase();
  const rawAmount = amountMatch[1];
  const amount = suffix
    ? Number(rawAmount.replace(",", ".")) * (suffix === "rb" || suffix === "ribu" ? 1_000 : 1_000_000)
    : Number(rawAmount.replace(/[.,]/g, ""));
  if (!Number.isSafeInteger(amount) || amount <= 0) return { error: "Nominal transaksi tidak valid." } as const;

  const lower = text.toLowerCase();
  const type = /pemasukan|income|gaji|freelance|bonus|dapat uang|terima/i.test(lower)
    ? "income"
    : /pengeluaran|expense|beli|bayar|makan|minum|kopi|bensin|belanja/i.test(lower)
      ? "expense"
      : null;
  if (!type) return { error: "Sebutkan jenis transaksi: pemasukan atau pengeluaran." } as const;

  const account = [...accounts]
    .sort((left, right) => right.name.length - left.name.length)
    .find((item) => lower.includes(item.name.toLowerCase()));

  const aliases: Record<string, string[]> = {
    makanan: ["makan", "kopi", "minum", "sarapan", "siang", "malam", "jajan"],
    transportasi: ["bensin", "parkir", "transport", "ojol", "grab", "gojek", "tol"],
    kost: ["kost", "kontrakan", "sewa"],
    tagihan: ["listrik", "internet", "air", "pulsa", "tagihan"],
    belanja: ["belanja", "beli baju", "supermarket"],
    kesehatan: ["obat", "dokter", "rumah sakit", "kesehatan"],
    hiburan: ["hiburan", "nonton", "bioskop", "game"],
    pendidikan: ["sekolah", "kuliah", "buku", "kursus"],
    keluarga: ["keluarga", "orang tua"],
    gaji: ["gaji", "salary"],
    freelance: ["freelance", "project", "proyek"],
    bisnis: ["bisnis", "jualan", "usaha"],
    bonus: ["bonus", "insentif"],
    investasi: ["investasi", "dividen"],
    hadiah: ["hadiah", "gift"],
  };
  const category = categories.find((item) => item.type === type && (
    lower.includes(item.name.toLowerCase()) ||
    (aliases[item.name.toLowerCase()] ?? []).some((alias) => lower.includes(alias))
  ));

  const occurredAt = new Date();
  if (/\bkemarin\b/i.test(lower)) occurredAt.setDate(occurredAt.getDate() - 1);
  let description = text
    .replace(amountMatch[0], "")
    .replace(/\/catat\b/gi, "")
    .replace(/\b(pengeluaran|pemasukan|expense|income|kemarin|tadi|hari ini|pakai|dengan)\b/gi, "");
  if (account) description = description.replace(new RegExp(`\\b${account.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), "");
  if (category) description = description.replace(new RegExp(`\\b${category.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), "");
  const cleanDescription = description.replace(/\s+/g, " ").trim();

  return {
    data: {
      type,
      amount,
      category_id: category?.id ?? null,
      account_id: account?.id ?? null,
      transfer_account_id: null,
      occurred_at: occurredAt.toISOString(),
      description: cleanDescription || category?.name || "",
      payment_method: null,
      notes: null,
    },
  } as const;
}
