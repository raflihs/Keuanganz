export type InsightTransaction = {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number | string;
  occurred_at: string;
  account_id: string;
  category_id: string | null;
  category_name: string | null;
  description: string;
};

export type RecurringPlan = {
  type: "income" | "expense";
  amount: number | string;
  account_id: string;
  category_id: string | null;
  description: string;
  frequency: "weekly" | "monthly" | "yearly";
  next_occurrence: string;
};

export type FinancialInsightInput = {
  currentBalance: number;
  transactions: InsightTransaction[];
  recurring: RecurringPlan[];
  budgets: { amount: number | string; category_id: string | null; period_start: string; period_end: string }[];
  goals: { id: string; name: string; target_amount: number | string; current_amount: number | string; status: string }[];
  contributions: { goal_id: string; amount: number | string; contributed_at: string }[];
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function jakartaDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(value));
}

function addFrequency(date: Date, frequency: RecurringPlan["frequency"]) {
  const next = new Date(date);
  if (frequency === "weekly") {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (frequency === "yearly") {
    const month = next.getUTCMonth();
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    next.setUTCMonth(month);
    next.setUTCDate(Math.min(day, new Date(Date.UTC(next.getUTCFullYear(), month + 1, 0)).getUTCDate()));
  } else {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(Math.min(day, new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return next;
}

function recurringKey(item: { type: string; amount: number | string; account_id: string; category_id: string | null; description: string }) {
  return [item.type, Number(item.amount), item.account_id, item.category_id ?? "", item.description.trim().toLowerCase()].join("|");
}

function forecastAt(input: FinancialInsightInput, now: Date, days: number, dailyNet: number, dailyDeviation: number, uncertaintyAvailable: boolean) {
  const today = jakartaDate(now);
  const end = new Date(`${today}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days);
  let recurringNet = 0;
  for (const plan of input.recurring) {
    let occurrence = new Date(`${plan.next_occurrence}T00:00:00Z`);
    while (occurrence <= end) {
      if (occurrence >= new Date(`${today}T00:00:00Z`)) {
        recurringNet += (plan.type === "income" ? 1 : -1) * Number(plan.amount);
      }
      occurrence = addFrequency(occurrence, plan.frequency);
    }
  }
  const baseNet = dailyNet * days;
  const uncertainty = uncertaintyAvailable ? dailyDeviation * Math.sqrt(days) : null;
  return {
    days,
    projected_balance: input.currentBalance + baseNet + recurringNet,
    lower_estimate: uncertainty === null ? null : input.currentBalance + baseNet + recurringNet - uncertainty,
    upper_estimate: uncertainty === null ? null : input.currentBalance + baseNet + recurringNet + uncertainty,
    historical_net: baseNet,
    scheduled_net: recurringNet,
    uncertainty,
  };
}

export function calculateForecast(input: FinancialInsightInput, now = new Date()) {
  const today = jakartaDate(now);
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 89);
  const startDate = start.toISOString().slice(0, 10);
  const recurringKeys = new Set(input.recurring.map(recurringKey));
  const dailyNet = new Map<string, number>();
  for (let offset = 0; offset < 90; offset++) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + offset);
    dailyNet.set(date.toISOString().slice(0, 10), 0);
  }
  for (const transaction of input.transactions) {
    const date = jakartaDate(transaction.occurred_at);
    if (date < startDate || date > today || transaction.type === "transfer") continue;
    if (recurringKeys.has(recurringKey(transaction))) continue;
    const movement = transaction.type === "income" ? Number(transaction.amount) : -Number(transaction.amount);
    dailyNet.set(date, (dailyNet.get(date) ?? 0) + movement);
  }
  const dailyValues = [...dailyNet.values()];
  const uncertaintyAvailable = input.transactions.some((item) => {
    const date = jakartaDate(item.occurred_at);
    return date >= startDate && date <= today && item.type !== "transfer" &&
      !recurringKeys.has(recurringKey(item));
  });
  const mean = dailyValues.reduce((sum, value) => sum + value, 0) / dailyValues.length;
  const variance = dailyValues.reduce((sum, value) => sum + (value - mean) ** 2, 0) / dailyValues.length;
  const deviation = Math.sqrt(variance);
  const horizons = [7, 30, 60, 90].map((days) => forecastAt(input, now, days, mean, deviation, uncertaintyAvailable));
  const transactionsByDate = new Map<string, { income: number; expense: number }>();
  for (const transaction of input.transactions) {
    const date = jakartaDate(transaction.occurred_at);
    const totals = transactionsByDate.get(date) ?? { income: 0, expense: 0 };
    if (transaction.type === "income") totals.income += Number(transaction.amount);
    if (transaction.type === "expense") totals.expense += Number(transaction.amount);
    transactionsByDate.set(date, totals);
  }
  const monthly = new Map<string, { income: number; expense: number }>();
  for (const [date, amounts] of transactionsByDate) {
    const month = date.slice(0, 7);
    const totals = monthly.get(month) ?? { income: 0, expense: 0 };
    totals.income += amounts.income;
    totals.expense += amounts.expense;
    monthly.set(month, totals);
  }
  const monthlyTrends = [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([month, amounts]) => ({
    month,
    ...amounts,
    net: amounts.income - amounts.expense,
    saving_rate: amounts.income === 0 ? null : ((amounts.income - amounts.expense) / amounts.income) * 100,
  }));
  const categoryTotals = new Map<string, { name: string; type: "income" | "expense"; amount: number }>();
  for (const transaction of input.transactions) {
    if (transaction.type === "transfer") continue;
    const name = transaction.category_name ?? "Tanpa kategori";
    const key = `${transaction.type}:${name}`;
    const current = categoryTotals.get(key) ?? { name, type: transaction.type, amount: 0 };
    current.amount += Number(transaction.amount);
    categoryTotals.set(key, current);
  }
  const goalForecasts = input.goals.filter((goal) => goal.status === "active").map((goal) => {
    const recentContributions = input.contributions.filter((item) =>
      item.goal_id === goal.id && jakartaDate(item.contributed_at) >= startDate && jakartaDate(item.contributed_at) <= today,
    );
    const contributed = recentContributions.reduce((sum, item) => sum + Number(item.amount), 0);
    const dailyRate = contributed / 90;
    const remaining = Math.max(0, Number(goal.target_amount) - Number(goal.current_amount));
    const daysUntil = dailyRate > 0 ? Math.ceil(remaining / dailyRate) : null;
    const completion = daysUntil === null ? null : new Date(`${today}T00:00:00Z`);
    if (completion && daysUntil !== null) completion.setUTCDate(completion.getUTCDate() + daysUntil);
    return {
      id: goal.id,
      name: goal.name,
      current_amount: Number(goal.current_amount),
      target_amount: Number(goal.target_amount),
      remaining,
      daily_contribution_average: dailyRate,
      estimated_completion_date: completion?.toISOString().slice(0, 10) ?? null,
    };
  });
  return {
    generated_at: now.toISOString(),
    history_days: 90,
    current_balance: input.currentBalance,
    uncertainty_available: uncertaintyAvailable,
    daily_net_average: mean,
    daily_net_deviation: deviation,
    horizons,
    monthly_trends: monthlyTrends,
    top_expense_categories: [...categoryTotals.values()].filter((item) => item.type === "expense").sort((a, b) => b.amount - a.amount).slice(0, 8),
    savings_goal_forecasts: goalForecasts,
  };
}

function standardDeviation(values: number[]) {
  if (!values.length) return null;
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length);
}

export function calculateFinancialHealth(input: FinancialInsightInput, now = new Date()) {
  const today = jakartaDate(now);
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 89);
  const startDate = start.toISOString().slice(0, 10);
  const history = input.transactions.filter((item) => {
    const date = jakartaDate(item.occurred_at);
    return date >= startDate && date <= today && item.type !== "transfer";
  });
  const income = history.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = history.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
  const savingRate = income > 0 ? ((income - expense) / income) * 100 : null;
  const dayValues = new Map<string, number>();
  for (let offset = 0; offset < 90; offset++) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + offset);
    dayValues.set(date.toISOString().slice(0, 10), 0);
  }
  for (const item of history) {
    const date = jakartaDate(item.occurred_at);
    dayValues.set(date, (dayValues.get(date) ?? 0) + (item.type === "income" ? Number(item.amount) : -Number(item.amount)));
  }
  const dailyIncome = income / 90;
  const volatility = standardDeviation([...dayValues.values()]);
  const activeBudgets = input.budgets.filter((item) => item.period_start <= today && item.period_end >= today);
  const budgetUtilizations = activeBudgets.map((budget) => {
    const spent = history.filter((transaction) => {
      if (transaction.type !== "expense") return false;
      const date = jakartaDate(transaction.occurred_at);
      return date >= budget.period_start && date <= budget.period_end &&
        (!budget.category_id || transaction.category_id === budget.category_id);
    }).reduce((sum, transaction) => sum + Number(transaction.amount), 0);
    return (spent / Number(budget.amount)) * 100;
  });
  const utilization = budgetUtilizations.length
    ? budgetUtilizations.reduce((sum, value) => sum + value, 0) / budgetUtilizations.length
    : null;
  const emergencyGoal = input.goals.find((goal) => /darurat|emergency/i.test(goal.name));
  const averageMonthlyExpense = expense / 3;
  const emergencyCoverage = emergencyGoal && averageMonthlyExpense > 0
    ? Number(emergencyGoal.current_amount) / averageMonthlyExpense
    : null;
  const components = [
    { key: "saving_rate", label: "Rasio tabungan", weight: 25, value: savingRate, score: savingRate === null ? null : clamp(savingRate / 20 * 100, 0, 100), explanation: "Skor penuh bila rasio tabungan mencapai 20%; rasio nol atau negatif mendapat skor nol." },
    { key: "budget_utilization", label: "Penggunaan anggaran", weight: 25, value: utilization, score: utilization === null ? null : clamp(100 - utilization, 0, 100), explanation: "Skor penuh pada penggunaan 0%; skor nol saat anggaran mencapai atau melampaui 100%." },
    { key: "cash_flow_stability", label: "Stabilitas arus kas", weight: 20, value: volatility === null || dailyIncome === 0 ? null : (volatility / dailyIncome), score: volatility === null || dailyIncome === 0 ? null : clamp(100 - (volatility / dailyIncome) * 50, 0, 100), explanation: "Variasi bersih harian dibandingkan dengan pemasukan rata-rata harian; makin rendah variasi, makin tinggi skor." },
    { key: "emergency_fund", label: "Dana darurat", weight: 20, value: emergencyCoverage, score: emergencyCoverage === null ? null : clamp(emergencyCoverage / 3 * 100, 0, 100), explanation: "Mengukur saldo target bernama Dana Darurat/Emergency terhadap rata-rata pengeluaran tiga bulan." },
    { key: "debt_ratio", label: "Rasio utang", weight: 10, value: null, score: null, explanation: "Belum tersedia karena aplikasi belum menyimpan saldo kewajiban atau utang." },
  ];
  const available = components.filter((item) => item.score !== null);
  const totalWeight = available.reduce((sum, item) => sum + item.weight, 0);
  const score = totalWeight > 0
    ? Math.round(available.reduce((sum, item) => sum + (item.score ?? 0) * item.weight, 0) / totalWeight)
    : null;
  const recommendations = components.flatMap((item) => {
    if (item.score === null) {
      if (item.key === "emergency_fund" && expense > 0) return ["Buat target bernama Dana Darurat agar kecukupan dana darurat dapat dihitung."];
      return [];
    }
    if (item.key === "saving_rate" && (item.score ?? 0) < 70) return ["Tinjau pengeluaran rutin dan tetapkan alokasi tabungan yang realistis."];
    if (item.key === "budget_utilization" && (item.score ?? 0) < 50) return ["Periksa anggaran yang mendekati batas dan sesuaikan pengeluaran kategori terkait."];
    if (item.key === "cash_flow_stability" && (item.score ?? 0) < 50) return ["Bangun penyangga kas untuk mengurangi dampak perubahan arus kas harian."];
    if (item.key === "emergency_fund" && (item.score ?? 0) < 100) return ["Tambahkan setoran rutin ke target dana darurat."];
    return [];
  });
  return { score, period_days: 90, components, recommendations };
}

export function simulateFinancialScenario(
  input: FinancialInsightInput,
  scenario: { monthly_income_change: number; monthly_expense_reduction: number; purchase_amount: number; monthly_savings_allocation: number; goal_id: string | null },
  now = new Date(),
) {
  const base = calculateForecast(input, now);
  const goal = scenario.goal_id ? input.goals.find((item) => item.id === scenario.goal_id) : null;
  return [30, 60, 90].map((days) => {
    const horizon = base.horizons.find((item) => item.days === days);
    const months = days / 30;
    const savingsAllocated = scenario.monthly_savings_allocation * months;
    const purchase = days >= 30 ? scenario.purchase_amount : 0;
    const adjusted = (horizon?.projected_balance ?? input.currentBalance)
      + scenario.monthly_income_change * months
      + scenario.monthly_expense_reduction * months
      - purchase
      - savingsAllocated;
    return {
      days,
      baseline_balance: horizon?.projected_balance ?? input.currentBalance,
      simulated_available_balance: adjusted,
      purchase_amount: purchase,
      savings_allocation: savingsAllocated,
      goal_projected_amount: goal ? Number(goal.current_amount) + savingsAllocated : null,
      goal_id: goal?.id ?? null,
      goal_name: goal?.name ?? null,
    };
  });
}

export function validateSimulation(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const numericKeys = ["monthly_income_change", "monthly_expense_reduction", "purchase_amount", "monthly_savings_allocation"];
  for (const key of numericKeys) {
    if (typeof data[key] !== "number" || !Number.isFinite(data[key]) || Math.abs(data[key]) > 999_999_999_999) return null;
  }
  if ((data.monthly_expense_reduction as number) < 0 || (data.purchase_amount as number) < 0 || (data.monthly_savings_allocation as number) < 0) return null;
  if (data.goal_id !== null && (typeof data.goal_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.goal_id))) return null;
  return {
    monthly_income_change: data.monthly_income_change as number,
    monthly_expense_reduction: data.monthly_expense_reduction as number,
    purchase_amount: data.purchase_amount as number,
    monthly_savings_allocation: data.monthly_savings_allocation as number,
    goal_id: data.goal_id as string | null,
  };
}
