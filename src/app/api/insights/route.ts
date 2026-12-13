import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadInsightInput } from "@/lib/financial-insights-data";
import {
  calculateFinancialHealth,
  calculateForecast,
  simulateFinancialScenario,
  validateSimulation,
} from "@/lib/advanced-finance";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    const { input, now } = await loadInsightInput(supabase);
    const { data: anomalies, error: anomalyError } = await supabase.from("financial_anomalies")
      .select("id,transaction_id,kind,severity,description,details,status,detected_at")
      .eq("status", "open")
      .order("detected_at", { ascending: false })
      .limit(50);
    if (anomalyError) throw new Error(anomalyError.message);
    return NextResponse.json({
      forecast: calculateForecast(input, now),
      health: calculateFinancialHealth(input, now),
      anomalies: anomalies ?? [],
      generatedAt: now.toISOString(),
    });
  } catch (error) {
    console.error("Analisis keuangan gagal dimuat:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Analisis keuangan tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const scenario = validateSimulation(await request.json().catch(() => null));
  if (!scenario) return NextResponse.json({ error: "Parameter simulasi tidak valid." }, { status: 400 });
  try {
    const { input, now } = await loadInsightInput(supabase);
    if (scenario.goal_id && !input.goals.some((goal) => goal.id === scenario.goal_id)) {
      return NextResponse.json({ error: "Target tabungan simulasi tidak ditemukan." }, { status: 400 });
    }
    return NextResponse.json({
      scenario: simulateFinancialScenario(input, scenario, now),
      disclaimer: "Simulasi ini hanya proyeksi dan tidak mengubah rekening, target, maupun transaksi aktual.",
    });
  } catch (error) {
    console.error("Simulasi keuangan gagal dihitung:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Simulasi keuangan tidak dapat dihitung." }, { status: 500 });
  }
}
