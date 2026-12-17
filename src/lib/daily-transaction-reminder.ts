type DailyTransaction = {
  type: "income" | "expense" | "transfer";
  amount: number | string;
  description: string;
  occurred_at: string;
};

function formatAmount(amount: number | string) {
  return `Rp${Number(amount).toLocaleString("id-ID")}`;
}

export function formatDailyTransactionReminder(transactions: DailyTransaction[]) {
  if (!transactions.length) return "📝 Pengingat pencatatan harian\nBelum ada transaksi yang dicatat hari ini.";

  const income = transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
  const transfers = transactions.filter((item) => item.type === "transfer").length;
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
    `Pemasukan: ${formatAmount(income)}`,
    `Pengeluaran: ${formatAmount(expense)}`,
    `Transfer: ${transfers} transaksi`,
    "",
    "Transaksi hari ini:",
    ...lines,
  ].join("\n");
}
