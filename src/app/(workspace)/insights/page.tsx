import { FinancialInsightsManager } from "@/components/financial-insights-manager";
import { AutomationRulesManager } from "@/components/automation-rules-manager";

export default function InsightsPage() {
  return <div className="space-y-6"><FinancialInsightsManager/><AutomationRulesManager/></div>;
}
