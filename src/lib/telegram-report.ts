export type DailyReportTransaction = {
  type: "income" | "expense" | "transfer";
  amount: number | string;
  description: string;
  occurred_at: string;
  category_name: string | null;
  account_name: string | null;
  transfer_account_name: string | null;
};

export function formatDailyReportTransactions(transactions: DailyReportTransaction[], title = "TRANSAKSI HARI INI") {
  if (!transactions.length) return `${title}\nBelum ada transaksi hari ini.`;

  const lines = transactions.slice(0, 20).map((transaction) => {
    const time = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(transaction.occurred_at));
    const label = transaction.type === "income" ? "Pemasukan" : transaction.type === "expense" ? "Pengeluaran" : "Transfer";
    const amount = `Rp${Number(transaction.amount).toLocaleString("id-ID")}`;
    const description = transaction.description.replace(/\s+/g, " ").trim();
    const category = transaction.category_name ? ` · ${transaction.category_name}` : "";
    const account = transaction.account_name
      ? ` · ${transaction.type === "transfer" ? `${transaction.account_name} → ${transaction.transfer_account_name ?? "rekening tujuan"}` : transaction.account_name}`
      : "";
    return `${time} · ${label} ${amount}${description ? ` — ${description}` : ""}${category}${account}`.slice(0, 180);
  });
  if (transactions.length > lines.length) lines.push(`… dan ${transactions.length - lines.length} transaksi lainnya.`);

  return [title, ...lines].join("\n");
}
