import { formatIDR, getPeriodRange } from "@/lib/finance";
import type { createClient } from "@/lib/supabase/server";

type FinanceClient = NonNullable<Awaited<ReturnType<typeof createClient>>>;

type WeeklyTransaction = {
  type: string;
  amount: number | string;
  occurred_at: string;
  category_id: string | null;
};

type WeeklyCategory = { id: string; name: string };

export type WeeklyFinancialAdvice = {
  period: string;
  income: number;
  expense: number;
  net: number;
  previousExpense: number;
  topCategory: { name: string; amount: number } | null;
  transactionCount: number;
  recommendations: string[];
};

function sum(rows: WeeklyTransaction[], type: "income" | "expense") {
  return rows.reduce((total, row) => total + (row.type === type ? Number(row.amount) : 0), 0);
}

export function analyzeWeeklyTransactions(
  transactions: WeeklyTransaction[],
  categories: WeeklyCategory[],
  now = new Date(),
): WeeklyFinancialAdvice {
  const currentRange = getPeriodRange("last7", now);
  const currentStart = new Date(currentRange.start);
  const previousStart = new Date(currentStart.getTime() - 7 * 24 * 60 * 60 * 1000);
  const previousEnd = new Date(currentStart.getTime() - 1);
  const currentStartTime = currentStart.getTime();
  const currentEndTime = new Date(currentRange.end).getTime();
  const previousStartTime = previousStart.getTime();
  const previousEndTime = previousEnd.getTime();
  const current = transactions.filter((row) =>
    Date.parse(row.occurred_at) >= currentStartTime && Date.parse(row.occurred_at) <= currentEndTime &&
    (row.type === "income" || row.type === "expense"),
  );
  const previous = transactions.filter((row) =>
    Date.parse(row.occurred_at) >= previousStartTime && Date.parse(row.occurred_at) <= previousEndTime &&
    row.type === "expense",
  );
  const income = sum(current, "income");
  const expense = sum(current, "expense");
  const previousExpense = sum(previous, "expense");
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const categoryTotals = new Map<string, number>();

  for (const transaction of current) {
    if (transaction.type !== "expense") continue;
    const name = transaction.category_id ? categoryNames.get(transaction.category_id) : null;
    const category = name ?? "Tanpa kategori";
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + Number(transaction.amount));
  }

  const topEntry = [...categoryTotals.entries()].sort((left, right) => right[1] - left[1])[0];
  const topCategory = topEntry ? { name: topEntry[0], amount: topEntry[1] } : null;
  const recommendations: string[] = [];

  if (current.length === 0) {
    recommendations.push("Belum ada transaksi pemasukan atau pengeluaran dalam tujuh hari terakhir. Catat transaksi agar saran berikutnya lebih sesuai.");
  } else {
    if (income === 0) recommendations.push("Belum ada pemasukan tercatat dalam periode ini. Tinjau saldo tersedia sebelum menambah pengeluaran nonprioritas.");
    else if (expense >= income) recommendations.push("Pengeluaran menyamai atau melebihi pemasukan pada periode ini. Tinjau pengeluaran nonwajib dan prioritaskan kebutuhan utama.");
    else recommendations.push(`Arus kas masih positif ${formatIDR(income - expense)}. Pertimbangkan menyisihkan sebagian ke target tabungan.`);

    if (previousExpense > 0 && expense > previousExpense * 1.15) {
      recommendations.push(`Pengeluaran naik ${Math.round((expense / previousExpense - 1) * 100)}% dibanding tujuh hari sebelumnya. Periksa transaksi terbesar sebelum menetapkan batas belanja berikutnya.`);
    }
    if (topCategory && expense > 0 && topCategory.amount / expense >= 0.4) {
      recommendations.push(`${topCategory.name} menyumbang ${Math.round(topCategory.amount / expense * 100)}% pengeluaran. Tinjau apakah kategori ini perlu diberi batas mingguan.`);
    }
  }

  return {
    period: `${new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(currentRange.start))} – ${new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(currentRange.end))}`,
    income,
    expense,
    net: income - expense,
    previousExpense,
    topCategory,
    transactionCount: current.length,
    recommendations: recommendations.slice(0, 3),
  };
}

export function formatWeeklyFinancialAdvice(advice: WeeklyFinancialAdvice) {
  const category = advice.topCategory
    ? `\nKategori pengeluaran terbesar: ${advice.topCategory.name} · ${formatIDR(advice.topCategory.amount)}`
    : "";
  return [
    "💡 SARAN KEUANGAN 7 HARI TERAKHIR",
    `Periode: ${advice.period}`,
    `Pemasukan: ${formatIDR(advice.income)}`,
    `Pengeluaran: ${formatIDR(advice.expense)}`,
    `Arus kas bersih: ${formatIDR(advice.net)}`,
    `Dibanding pengeluaran 7 hari sebelumnya: ${formatIDR(advice.previousExpense)}${category}`,
    "",
    "Saran:",
    ...advice.recommendations.map((recommendation, index) => `${index + 1}. ${recommendation}`),
    "",
    "Analisis dihitung dari transaksi pribadi; transfer dan dana nonpribadi tidak disertakan.",
  ].join("\n");
}

export async function loadWeeklyFinancialAdvice(
  supabase: FinanceClient,
  userId: string,
  now = new Date(),
) {
  const currentRange = getPeriodRange("last7", now);
  const previousStart = new Date(new Date(currentRange.start).getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const transactions: WeeklyTransaction[] = [];

  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data, error } = await supabase.from("transactions")
      .select("type,amount,occurred_at,category_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .eq("counts_toward_personal_totals", true)
      .gte("occurred_at", previousStart)
      .lte("occurred_at", currentRange.end)
      .order("occurred_at", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as WeeklyTransaction[];
    transactions.push(...batch);
    if (batch.length < 1000) break;
    if (offset === 9000) throw new Error("Jumlah transaksi dua minggu terakhir melebihi batas analisis.");
  }

  const categoryIds = [...new Set(transactions.flatMap((row) => row.category_id ? [row.category_id] : []))];
  const { data: categories, error: categoryError } = categoryIds.length
    ? await supabase.from("categories").select("id,name").eq("user_id", userId).in("id", categoryIds)
    : { data: [], error: null };
  if (categoryError) throw new Error(categoryError.message);

  return analyzeWeeklyTransactions(transactions, categories ?? [], now);
}
