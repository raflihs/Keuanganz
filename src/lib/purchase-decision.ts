export type PurchaseGoal = {
  id: string;
  name: string;
  target_amount: number | string;
  current_amount: number | string;
  monthly_contribution_average: number;
};

export type PurchaseDecisionInput = {
  item_name: string;
  price: number;
  current_balance: number;
  intent: "need" | "want";
  goal: PurchaseGoal | null;
  average_daily_net: number;
};

export function calculatePurchaseDecision(input: PurchaseDecisionInput) {
  const monthlyNet = input.average_daily_net * 30;
  const recoveryDays = monthlyNet > 0
    ? Math.ceil(input.price / (monthlyNet / 30))
    : null;
  const balanceAfterPurchase = input.current_balance - input.price;
  const balanceBeforePurchaseIn30Days = input.current_balance + input.average_daily_net * 30;
  const balanceAfterWaiting30Days = balanceBeforePurchaseIn30Days - input.price;
  const goalRemaining = input.goal
    ? Math.max(0, Number(input.goal.target_amount) - Number(input.goal.current_amount))
    : null;
  const goalDelayDays = input.goal && input.goal.monthly_contribution_average > 0
    ? Math.ceil(Math.min(input.price, goalRemaining ?? 0) / input.goal.monthly_contribution_average * 30)
    : null;

  return {
    item_name: input.item_name,
    price: input.price,
    current_balance: input.current_balance,
    balance_after_purchase: balanceAfterPurchase,
    balance_after_waiting_30_days: balanceAfterWaiting30Days,
    balance_before_purchase_in_30_days: balanceBeforePurchaseIn30Days,
    average_daily_net: input.average_daily_net,
    estimated_recovery_days: recoveryDays,
    intent: input.intent,
    goal: input.goal ? {
      id: input.goal.id,
      name: input.goal.name,
      current_amount: Number(input.goal.current_amount),
      target_amount: Number(input.goal.target_amount),
      remaining_amount: goalRemaining,
      estimated_delay_days_if_purchase_amount_would_otherwise_be_saved: goalDelayDays,
      note: "Saldo target aktual tidak berubah. Estimasi penundaan hanya berlaku jika nominal pembelian seharusnya disetor ke target.",
    } : null,
    disclaimer: "Ini simulasi berdasarkan saldo dan rata-rata arus kas historis; tidak membuat atau mengubah transaksi.",
  };
}
