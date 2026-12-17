export type DailyTransaction = {
  type: "income" | "expense" | "transfer";
  amount: number | string;
  description: string;
  occurred_at: string;
};

export function summarizeDailyTransactions(transactions: DailyTransaction[]) {
  return {
    transaction_count: transactions.length,
    income_total: transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0),
    expense_total: transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0),
    transfer_count: transactions.filter((item) => item.type === "transfer").length,
  };
}

function formatAmount(amount: number | string) {
  return `Rp${Number(amount).toLocaleString("id-ID")}`;
}

export function formatDailyTransactionReminder(transactions: DailyTransaction[]) {
  if (!transactions.length) return "📝 Pengingat pencatatan harian\nBelum ada transaksi yang dicatat hari ini.";

  const summary = summarizeDailyTransactions(transactions);
  const lines = transactions.slice(0, 10).map((item) => {
    const time = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(item.occurred_at));
    const label = item.type === "income" ? "Pemasukan" : item.type === "expense" ? "Pengeluaran" : "Transfer";
    const description = item.description.replace(/\s+/g, " ").trim();
    return `${time} · ${label} ${formatAmount(item.amount)}${description ? ` — ${description}` : ""}`;
  });
  if (transactions.length > lines.length) lines.push(`… dan ${transactions.length - lines.length} transaksi lainnya.`);

  return [
    "📝 Aktivitas keuangan hari ini",
    `Pemasukan: ${formatAmount(summary.income_total)}`,
    `Pengeluaran: ${formatAmount(summary.expense_total)}`,
    `Transfer: ${summary.transfer_count} transaksi`,
    "",
    "Transaksi hari ini:",
    ...lines,
  ].join("\n");
}
