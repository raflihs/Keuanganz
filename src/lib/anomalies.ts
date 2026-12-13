import type { InsightTransaction } from "@/lib/advanced-finance";

export type DetectedAnomaly = {
  kind: "possible_duplicate" | "unusual_expense" | "category_spike";
  fingerprint: string;
  severity: "low" | "medium" | "high";
  description: string;
  details: Record<string, number | string | null>;
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const midpoint = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[midpoint] : (sorted[midpoint - 1] + sorted[midpoint]) / 2;
}

function jakartaDate(value: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(value));
}

function daysBetween(left: string, right: string) {
  return Math.abs(new Date(left).getTime() - new Date(right).getTime()) / (24 * 60 * 60 * 1000);
}

export function detectTransactionAnomalies(
  transaction: InsightTransaction,
  history: InsightTransaction[],
): DetectedAnomaly[] {
  const result: DetectedAnomaly[] = [];
  const priorHistory = history.filter((item) => item.id !== transaction.id);
  const comparable = priorHistory.filter((item) => item.type === transaction.type);
  const duplicate = comparable.find((item) =>
    item.account_id === transaction.account_id &&
    item.category_id === transaction.category_id &&
    Number(item.amount) === Number(transaction.amount) &&
    daysBetween(item.occurred_at, transaction.occurred_at) <= 2,
  );
  if (duplicate) {
    result.push({
      kind: "possible_duplicate",
      fingerprint: `duplicate:${[transaction.id, duplicate.id].sort().join(":")}`,
      severity: "high",
      description: `Transaksi ini mirip dengan transaksi ${duplicate.description} yang dicatat dalam 2 hari terakhir.`,
      details: { similar_transaction_id: duplicate.id, amount: Number(transaction.amount) },
    });
  }

  if (transaction.type !== "expense" || !transaction.category_id) return result;
  const earlier = priorHistory.filter((item) =>
    item.type === "expense" &&
    item.category_id === transaction.category_id &&
    new Date(item.occurred_at) < new Date(transaction.occurred_at),
  );
  const categoryMedian = median(earlier.map((item) => Number(item.amount)));
  if (earlier.length >= 5 && categoryMedian > 0 && Number(transaction.amount) >= categoryMedian * 3) {
    result.push({
      kind: "unusual_expense",
      fingerprint: `unusual:${transaction.id}:${transaction.category_id}`,
      severity: Number(transaction.amount) >= categoryMedian * 5 ? "high" : "medium",
      description: `Pengeluaran ${transaction.category_name ?? "kategori ini"} jauh lebih besar daripada median historis ${earlier.length} transaksi sebelumnya.`,
      details: { amount: Number(transaction.amount), historical_median: categoryMedian, sample_size: earlier.length },
    });
  }

  const currentDate = jakartaDate(transaction.occurred_at);
  const monthStart = `${currentDate.slice(0, 7)}-01`;
  const earlierStart = new Date(`${monthStart}T12:00:00Z`);
  earlierStart.setUTCDate(earlierStart.getUTCDate() - 90);
  const historical = priorHistory.filter((item) => {
    const date = jakartaDate(item.occurred_at);
    return item.type === "expense" && item.category_id === transaction.category_id &&
      date >= earlierStart.toISOString().slice(0, 10) && date < monthStart;
  });
  const historicalDailyAverage = historical.reduce((sum, item) => sum + Number(item.amount), 0) / 90;
  const monthToDate = priorHistory.filter((item) =>
    item.type === "expense" && item.category_id === transaction.category_id &&
    jakartaDate(item.occurred_at) >= monthStart && jakartaDate(item.occurred_at) <= currentDate,
  ).reduce((sum, item) => sum + Number(item.amount), Number(transaction.amount));
  const elapsedDays = Number(currentDate.slice(8, 10));
  const expectedMonthToDate = historicalDailyAverage * elapsedDays;
  if (historical.length >= 3 && expectedMonthToDate >= 10_000 && monthToDate >= expectedMonthToDate * 2.5) {
    result.push({
      kind: "category_spike",
      fingerprint: `spike:${transaction.category_id}:${currentDate.slice(0, 7)}`,
      severity: "medium",
      description: `Pengeluaran ${transaction.category_name ?? "kategori ini"} bulan ini melampaui 2,5 kali laju harian rata-rata 90 hari sebelumnya.`,
      details: { month_to_date: monthToDate, expected_to_date: expectedMonthToDate, historical_sample_size: historical.length },
    });
  }
  return result;
}
