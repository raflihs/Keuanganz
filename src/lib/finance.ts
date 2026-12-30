export type Period = "today" | "last7" | "week" | "month" | "last_month" | "year";

function getJakartaMonthDate(year: number, month: number, day: number) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)) - 7 * 60 * 60 * 1000);
}

export function getPaydayPeriodRange(now = new Date(), paydayDay = 1) {
  const jakarta = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const year = jakarta.getUTCFullYear();
  const month = jakarta.getUTCMonth();
  const day = Math.max(1, Math.min(31, Math.trunc(paydayDay) || 1));
  const paydayThisMonth = getJakartaMonthDate(year, month, day);
  const startsThisMonth = now.getTime() >= paydayThisMonth.getTime();
  const start = startsThisMonth
    ? paydayThisMonth
    : getJakartaMonthDate(year, month - 1, day);
  const next = startsThisMonth
    ? getJakartaMonthDate(year, month + 1, day)
    : paydayThisMonth;
  return {
    start: start.toISOString(),
    end: new Date(next.getTime() - 1).toISOString(),
  };
}

export function getPeriodRange(period: Period, now = new Date(), paydayDay = 1) {
  if (period === "month") return getPaydayPeriodRange(now, paydayDay);
  if (period === "last_month") {
    const current = getPaydayPeriodRange(now, paydayDay);
    return getPaydayPeriodRange(new Date(new Date(current.start).getTime() - 1), paydayDay);
  }

  const jakarta = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const start = new Date(Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth(), jakarta.getUTCDate()));
  const end = new Date(start);
  if (period === "last7") start.setUTCDate(start.getUTCDate() - 6);
  else if (period === "week") start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  else if (period === "year") start.setUTCMonth(0, 1);
  const offset = 7 * 60 * 60 * 1000;
  return {
    start: new Date(start.getTime() - offset).toISOString(),
    end: new Date(end.getTime() + 24 * 60 * 60 * 1000 - offset - 1).toISOString(),
  };
}

export function formatIDR(value: number | string) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export function calculateSavingRate(income: number, expense: number) {
  return income === 0 ? null : ((income - expense) / income) * 100;
}

export function isPersonalTransaction(transaction: { counts_toward_personal_totals?: boolean }) {
  return transaction.counts_toward_personal_totals !== false;
}

export type AccountMovement = {
  type: "income" | "expense" | "transfer";
  amount: number | string;
  account_id: string;
  transfer_account_id: string | null;
  counts_toward_personal_totals?: boolean;
};

export function calculateAccountBalance(initialBalance: number | string, accountId: string, transactions: AccountMovement[]) {
  return transactions.reduce((balance, transaction) => {
    if (!isPersonalTransaction(transaction)) return balance;
    const amount = Number(transaction.amount);
    if (transaction.account_id === accountId) {
      if (transaction.type === "income") return balance + amount;
      if (transaction.type === "expense" || transaction.type === "transfer") return balance - amount;
    }
    if (transaction.type === "transfer" && transaction.transfer_account_id === accountId) return balance + amount;
    return balance;
  }, Number(initialBalance) || 0);
}

export function getSixMonthStart(now = new Date()) {
  const jakarta = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth() - 5, 1) - 7 * 60 * 60 * 1000).toISOString();
}
