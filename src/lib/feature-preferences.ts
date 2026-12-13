export const featureKeys = [
  "purchase_decision",
  "automatic_categorization",
  "spending_heatmap",
  "sankey_cash_flow",
  "financial_timeline",
  "budget_comparison",
  "expense_leaderboard",
  "monthly_wrapped",
  "custom_dashboard",
] as const;

export type FeatureKey = typeof featureKeys[number];
export type FeaturePreferences = Record<FeatureKey, boolean>;

export const defaultFeaturePreferences: FeaturePreferences = {
  purchase_decision: true,
  automatic_categorization: true,
  spending_heatmap: true,
  sankey_cash_flow: true,
  financial_timeline: true,
  budget_comparison: true,
  expense_leaderboard: true,
  monthly_wrapped: true,
  custom_dashboard: true,
};

export function parseFeaturePreferences(value: unknown): FeaturePreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...defaultFeaturePreferences };
  const source = value as Record<string, unknown>;
  return Object.fromEntries(featureKeys.map((key) => [
    key,
    typeof source[key] === "boolean" ? source[key] : defaultFeaturePreferences[key],
  ])) as FeaturePreferences;
}

export const featureLabels: Record<FeatureKey, string> = {
  purchase_decision: "Purchase Decision Assistant",
  automatic_categorization: "Kategori transaksi otomatis",
  spending_heatmap: "Spending Heatmap",
  sankey_cash_flow: "Sankey Cash Flow",
  financial_timeline: "Financial Timeline",
  budget_comparison: "Budget Comparison",
  expense_leaderboard: "Expense Leaderboard",
  monthly_wrapped: "Monthly Financial Wrapped",
  custom_dashboard: "Dashboard yang dapat diatur",
};
