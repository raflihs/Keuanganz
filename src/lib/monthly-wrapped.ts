import { isPersonalTransaction } from "@/lib/finance";

export type WrappedTransaction = {
  type: "income" | "expense" | "transfer";
  amount: number | string;
  occurred_at: string;
  category_name: string | null;
  counts_toward_personal_totals?: boolean;
};

export type WrappedGoal = {
  name: string;
  current_amount: number | string;
  target_amount: number | string;
  status: string;
  completed_this_month?: boolean;
};

export function jakartaDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(value));
}

export function calculateMonthlyWrapped(
  month: string,
  transactions: WrappedTransaction[],
  previous: { income: number; expense: number },
  goals: WrappedGoal[],
  monthlyGoalContributions: number,
) {
  const personalTransactions = transactions.filter(isPersonalTransaction);
  const income = personalTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = personalTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
  const net = income - expense;
  const byCategory = new Map<string, number>();
  const dailySpending = new Map<string, number>();
  for (const item of personalTransactions) {
    if (item.type !== "expense") continue;
    const amount = Number(item.amount);
    const category = item.category_name ?? "Tanpa kategori";
    byCategory.set(category, (byCategory.get(category) ?? 0) + amount);
    const date = jakartaDate(item.occurred_at);
    dailySpending.set(date, (dailySpending.get(date) ?? 0) + amount);
  }
  const topCategory = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  const lowestSpendingDay = [...dailySpending.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0] ?? null;
  const savingRate = income > 0 ? net / income * 100 : null;
  const contributionToGoals = goals.reduce((sum, goal) => sum + Number(goal.current_amount), 0);
  const badges = [
    ...(net > 0 ? ["Arus Kas Positif"] : []),
    ...(savingRate !== null && savingRate >= 20 ? ["Penabung Konsisten"] : []),
    ...(personalTransactions.length >= 20 ? ["Pencatat Konsisten"] : []),
    ...(previous.expense > 0 && expense < previous.expense ? ["Pengeluaran Lebih Hemat"] : []),
    ...(goals.some((goal) => goal.completed_this_month) ? ["Target Tabungan Tercapai"] : []),
  ];

  return {
    month,
    income,
    expense,
    net,
    saving_rate: savingRate,
    transaction_count: personalTransactions.length,
    top_expense_category: topCategory ? { name: topCategory[0], amount: topCategory[1] } : null,
    lowest_spending_day: lowestSpendingDay ? { date: lowestSpendingDay[0], amount: lowestSpendingDay[1] } : null,
    previous_month: { ...previous, income_change: income - previous.income, expense_change: expense - previous.expense },
    savings_goal_progress: {
      active_goals: goals.filter((goal) => goal.status === "active").map((goal) => ({
        name: goal.name,
        current_amount: Number(goal.current_amount),
        target_amount: Number(goal.target_amount),
        progress_percent: Number(goal.target_amount) > 0 ? Math.min(Number(goal.current_amount) / Number(goal.target_amount) * 100, 100) : 0,
      })),
      total_current_savings: contributionToGoals,
      contributions_this_month: monthlyGoalContributions,
    },
    achievement_badges: badges,
    motivation: net > 0
      ? "Arus kas positif adalah langkah yang baik. Pertahankan kebiasaan mencatat dan sesuaikan target secara berkala."
      : "Setiap catatan memberi gambaran yang lebih jelas. Pilih satu langkah kecil yang realistis untuk bulan berikutnya.",
  };
}
