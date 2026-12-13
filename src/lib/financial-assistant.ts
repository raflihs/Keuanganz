import {
  calculateFinancialHealth,
  calculateForecast,
  type FinancialInsightInput,
} from "@/lib/advanced-finance";

function jakartaDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(value));
}

export function countAssistantWords(answer: string) {
  return answer.trim().split(/\s+/).filter(Boolean).length;
}

export function getAssistantRetryTimeout(remainingMs: number) {
  return Math.max(0, Math.min(45_000, remainingMs - 1_000));
}

export function getAssistantInitialTimeout(remainingMs: number) {
  return Math.max(0, Math.min(55_000, remainingMs - 1_000));
}

export function buildFinancialAssistantContext(input: FinancialInsightInput, now = new Date()) {
  const forecast = calculateForecast(input, now);
  const health = calculateFinancialHealth(input, now);
  const today = jakartaDate(now);
  const categoryNames = new Map<string, string>();
  for (const transaction of input.transactions) {
    if (transaction.category_id && transaction.category_name) {
      categoryNames.set(transaction.category_id, transaction.category_name);
    }
  }
  const budgets = input.budgets
    .filter((budget) => budget.period_start <= today && budget.period_end >= today)
    .map((budget) => {
      const spent = input.transactions
        .filter((transaction) => {
          if (transaction.type !== "expense") return false;
          const date = jakartaDate(transaction.occurred_at);
          return date >= budget.period_start && date <= today &&
            (!budget.category_id || transaction.category_id === budget.category_id);
        })
        .reduce((sum, transaction) => sum + Number(transaction.amount), 0);
      return {
        category: budget.category_id ? categoryNames.get(budget.category_id) ?? "Kategori khusus" : "Semua kategori",
        limit_idr: Number(budget.amount),
        spent_idr: spent,
        remaining_idr: Number(budget.amount) - spent,
        utilization_percent: Number(budget.amount) > 0 ? Math.round(spent / Number(budget.amount) * 100) : null,
        period_start: budget.period_start,
        period_end: budget.period_end,
      };
    });

  return {
    as_of_date_jakarta: today,
    currency: "IDR",
    current_total_balance_idr: input.currentBalance,
    last_six_months: forecast.monthly_trends.map((month) => ({
      month: month.month,
      income_idr: month.income,
      expense_idr: month.expense,
      net_cash_flow_idr: month.net,
      saving_rate_percent: month.saving_rate,
    })),
    largest_expense_categories_last_180_days: forecast.top_expense_categories.map((category) => ({
      category: category.name,
      amount_idr: category.amount,
    })),
    active_budgets: budgets,
    savings_goals: input.goals.map((goal) => ({
      name: goal.name,
      status: goal.status,
      current_amount_idr: Number(goal.current_amount),
      target_amount_idr: Number(goal.target_amount),
    })),
    forecast: forecast.horizons.map((point) => ({
      days: point.days,
      projected_balance_idr: point.projected_balance,
      lower_estimate_idr: point.lower_estimate,
      upper_estimate_idr: point.upper_estimate,
    })),
    financial_health_score: health.score,
    financial_health_components: health.components.map((component) => ({
      name: component.label,
      value: component.value,
      score: component.score,
      explanation: component.explanation,
    })),
    data_notes: [
      "Data adalah agregat dari akun keuangan pengguna yang sedang masuk.",
      "Deskripsi transaksi, catatan, ID pengguna, dan ID rekening tidak disertakan.",
      "Rentang riwayat transaksi untuk analisis adalah maksimal 180 hari.",
    ],
  };
}
