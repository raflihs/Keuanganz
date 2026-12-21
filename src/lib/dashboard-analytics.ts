import { jakartaDate } from "@/lib/monthly-wrapped";
import { isPersonalTransaction } from "@/lib/finance";

export type DashboardTransaction = {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number | string;
  description: string;
  occurred_at: string;
  category_id: string | null;
  category_name: string | null;
  counts_toward_personal_totals?: boolean;
};

export type DashboardBudget = {
  id: string;
  name: string;
  amount: number | string;
  category_id: string | null;
  category_name: string | null;
  period_start: string;
  period_end: string;
};

export type DashboardContribution = {
  id: string;
  amount: number | string;
  contributed_at: string;
  note: string | null;
  goal: { name: string } | { name: string }[] | null;
};

export function buildDashboardAnalytics(
  transactions: DashboardTransaction[],
  budgets: DashboardBudget[],
  contributions: DashboardContribution[],
  today = jakartaDate(new Date()),
  currentBalance = 0,
) {
  const daily = new Map<string, number>();
  const monthlyExpenses = new Map<string, number>();
  const categoryExpenses = new Map<string, { name: string; amount: number }>();
  const personalTransactions = transactions.filter(isPersonalTransaction);
  const activeTransactions = personalTransactions.filter((item) => item.type !== "transfer");

  for (const transaction of personalTransactions) {
    if (transaction.type !== "expense") continue;
    const date = jakartaDate(transaction.occurred_at);
    const amount = Number(transaction.amount);
    daily.set(date, (daily.get(date) ?? 0) + amount);
    const month = date.slice(0, 7);
    monthlyExpenses.set(month, (monthlyExpenses.get(month) ?? 0) + amount);
    const name = transaction.category_name ?? "Tanpa kategori";
    const item = categoryExpenses.get(name) ?? { name, amount: 0 };
    item.amount += amount;
    categoryExpenses.set(name, item);
  }

  const heatmap = Array.from({ length: 365 }, (_, offset) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (364 - offset));
    const day = date.toISOString().slice(0, 10);
    return { date: day, expense: daily.get(day) ?? 0 };
  });
  const income = personalTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = [...daily.values()].reduce((sum, amount) => sum + amount, 0);
  const allCategories = [...categoryExpenses.values()].sort((a, b) => b.amount - a.amount);
  const topCategories = allCategories.slice(0, 5);
  const otherAmount = allCategories.slice(5).reduce((sum, item) => sum + item.amount, 0);
  const flows = [...topCategories, ...(otherAmount > 0 ? [{ name: "Kategori lainnya", amount: otherAmount }] : [])];
  const openingBalance = currentBalance - income + expense;

  const budgetComparison = budgets
    .filter((budget) => budget.period_start <= today && budget.period_end >= today)
    .map((budget) => {
      const actual = personalTransactions.filter((transaction) => {
        if (transaction.type !== "expense") return false;
        const date = jakartaDate(transaction.occurred_at);
        return date >= budget.period_start && date <= today &&
          (!budget.category_id || transaction.category_id === budget.category_id);
      }).reduce((sum, transaction) => sum + Number(transaction.amount), 0);
      return {
        id: budget.id,
        name: budget.name,
        category: budget.category_name ?? "Semua kategori",
        budget: Number(budget.amount),
        actual,
        remaining: Number(budget.amount) - actual,
      };
    });

  const last30Start = new Date(`${today}T12:00:00Z`);
  last30Start.setUTCDate(last30Start.getUTCDate() - 29);
  const last30Date = last30Start.toISOString().slice(0, 10);
  const leaderboard = [...categoryExpenses.entries()]
    .map(([name, item]) => ({
      ...item,
      amount: personalTransactions.filter((transaction) =>
        transaction.type === "expense" &&
        (transaction.category_name ?? "Tanpa kategori") === name &&
        jakartaDate(transaction.occurred_at) >= last30Date,
      ).reduce((sum, transaction) => sum + Number(transaction.amount), 0),
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const transactionEvents = activeTransactions
    .filter((transaction) => transaction.type === "income" || Number(transaction.amount) >= 500_000)
    .map((transaction) => ({
      id: `transaction:${transaction.id}`,
      date: jakartaDate(transaction.occurred_at),
      title: transaction.type === "income" ? "Pemasukan dicatat" : "Pengeluaran besar dicatat",
      detail: `${transaction.description} · ${transaction.category_name ?? "Tanpa kategori"}`,
      amount: Number(transaction.amount),
      type: transaction.type,
    }));
  const contributionEvents = contributions.map((item) => {
    const goal = Array.isArray(item.goal) ? item.goal[0] : item.goal;
    return {
      id: `contribution:${item.id}`,
      date: jakartaDate(item.contributed_at),
      title: "Kontribusi target tabungan",
      detail: `${goal?.name ?? "Target"}${item.note ? ` · ${item.note}` : ""}`,
      amount: Number(item.amount),
      type: "saving" as const,
    };
  });

  return {
    period: { from: heatmap[0].date, to: today },
    totals: { income, expense, net: income - expense },
    heatmap,
    flows: { income, openingBalance, sourceTotal: openingBalance + income, closingBalance: currentBalance, expenses: flows, totalExpense: expense },
    timeline: [...transactionEvents, ...contributionEvents].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15),
    budgetComparison,
    leaderboard,
    monthlyExpenses: [...monthlyExpenses.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount]) => ({ month, amount })),
  };
}
