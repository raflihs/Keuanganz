"use client";

import { useEffect, useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { Activity, RefreshCw, Send, Sparkles } from "lucide-react";
import { formatIDR } from "@/lib/finance";
import type { WeeklyFinancialAdvice } from "@/lib/weekly-financial-advice";

type ForecastPoint = {
  days: number;
  projected_balance: number;
  lower_estimate: number | null;
  upper_estimate: number | null;
  historical_net: number;
  scheduled_net: number;
  uncertainty: number | null;
};
type Forecast = {
  current_balance: number;
  uncertainty_available: boolean;
  daily_net_average: number;
  daily_net_deviation: number;
  horizons: ForecastPoint[];
  monthly_trends: { month: string; income: number; expense: number; net: number; saving_rate: number | null }[];
  top_expense_categories: { name: string; amount: number }[];
  savings_goal_forecasts: {
    id: string;
    name: string;
    current_amount: number;
    target_amount: number;
    remaining: number;
    daily_contribution_average: number;
    estimated_completion_date: string | null;
  }[];
};
type Health = {
  score: number | null;
  period_days: number;
  components: { key: string; label: string; weight: number; value: number | null; score: number | null; explanation: string }[];
  recommendations: string[];
};
type Anomaly = { id: string; kind: string; severity: "low" | "medium" | "high"; description: string; detected_at: string };
type AuditEvent = { id: number; entity_type: string | null; entity_id: string | null; action: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; created_at: string };
type AssistantHistory = { id: string; question: string; answer: string; model: string; created_at: string };
type Insights = { forecast: Forecast; health: Health; anomalies: Anomaly[]; generatedAt: string };
type SimulationPoint = {
  days: number;
  baseline_balance: number;
  simulated_available_balance: number;
  purchase_amount: number;
  savings_allocation: number;
  goal_projected_amount: number | null;
  goal_name: string | null;
};

const fieldClass = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400/50";
const chartStyle = { background: "#111820", border: "1px solid rgba(148,163,184,.16)", borderRadius: 12 };

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { month: "short" }).format(new Date(year, month - 1, 1));
}

export function FinancialInsightsManager() {
  const [insights, setInsights] = useState<Insights | null>(null);
  const [goals, setGoals] = useState<{ id: string; name: string }[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [assistantError, setAssistantError] = useState("");
  const [assistantWarning, setAssistantWarning] = useState("");
  const [assistantHistory, setAssistantHistory] = useState<AssistantHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [asking, setAsking] = useState(false);
  const [scenario, setScenario] = useState({
    monthly_income_change: "0",
    monthly_expense_reduction: "0",
    purchase_amount: "0",
    monthly_savings_allocation: "0",
    goal_id: "",
  });
  const [simulation, setSimulation] = useState<SimulationPoint[] | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [weeklyAdvice, setWeeklyAdvice] = useState<WeeklyFinancialAdvice | null>(null);
  const [weeklyAdviceBusy, setWeeklyAdviceBusy] = useState(false);
  const [weeklyAdviceError, setWeeklyAdviceError] = useState("");
  const [weeklyAdviceSent, setWeeklyAdviceSent] = useState(false);

  async function requestWeeklyAdvice(sendToTelegram: boolean) {
    setWeeklyAdviceBusy(true);
    setWeeklyAdviceError("");
    setWeeklyAdviceSent(false);
    try {
      const response = await fetch("/api/weekly-advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ send_to_telegram: sendToTelegram }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Saran mingguan tidak dapat dibuat.");
      setWeeklyAdvice(result.advice);
      setWeeklyAdviceSent(result.sent);
    } catch (reason) {
      setWeeklyAdviceError(reason instanceof Error ? reason.message : "Saran mingguan tidak dapat dibuat.");
    } finally {
      setWeeklyAdviceBusy(false);
    }
  }

  async function load(showLoading = true) {
    if (showLoading) {
      setLoading(true);
      setError("");
    }
    try {
      const [insightResponse, goalResponse, auditResponse] = await Promise.all([fetch("/api/insights"), fetch("/api/goals"), fetch("/api/audit")]);
      const [insightData, goalData, auditData] = await Promise.all([insightResponse.json(), goalResponse.json(), auditResponse.json()]);
      if (!insightResponse.ok) throw new Error(insightData.error ?? "Analisis tidak dapat dimuat.");
      if (!goalResponse.ok) throw new Error(goalData.error ?? "Target tabungan tidak dapat dimuat.");
      if (!auditResponse.ok) throw new Error(auditData.error ?? "Riwayat perubahan tidak dapat dimuat.");
      setInsights(insightData);
      setGoals((goalData.goals ?? []).filter((goal: { status: string }) => goal.status === "active").map((goal: { id: string; name: string }) => ({ id: goal.id, name: goal.name })));
      setAuditEvents(auditData.events ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Analisis tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/insights"), fetch("/api/goals"), fetch("/api/audit")])
      .then(async ([insightResponse, goalResponse, auditResponse]) => {
        const [insightData, goalData, auditData] = await Promise.all([insightResponse.json(), goalResponse.json(), auditResponse.json()]);
        if (!insightResponse.ok) throw new Error(insightData.error ?? "Analisis tidak dapat dimuat.");
        if (!goalResponse.ok) throw new Error(goalData.error ?? "Target tabungan tidak dapat dimuat.");
        if (!auditResponse.ok) throw new Error(auditData.error ?? "Riwayat perubahan tidak dapat dimuat.");
        if (active) {
          setInsights(insightData);
          setGoals((goalData.goals ?? []).filter((goal: { status: string }) => goal.status === "active").map((goal: { id: string; name: string }) => ({ id: goal.id, name: goal.name })));
          setAuditEvents(auditData.events ?? []);
        }
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Analisis tidak dapat dimuat."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/assistant")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Riwayat Gemini tidak dapat dimuat.");
        if (active) setAssistantHistory(data.history ?? []);
      })
      .catch((reason: unknown) => {
        if (active) setHistoryError(reason instanceof Error ? reason.message : "Riwayat Gemini tidak dapat dimuat.");
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);

  async function runSimulation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSimulating(true);
    try {
      const response = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monthly_income_change: Number(scenario.monthly_income_change),
          monthly_expense_reduction: Number(scenario.monthly_expense_reduction),
          purchase_amount: Number(scenario.purchase_amount),
          monthly_savings_allocation: Number(scenario.monthly_savings_allocation),
          goal_id: scenario.goal_id || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Simulasi tidak dapat dihitung.");
      setSimulation(data.scenario);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Simulasi tidak dapat dihitung.");
    } finally {
      setSimulating(false);
    }
  }

  async function reviewAnomaly(id: string, action: "ignore" | "confirm") {
    setError("");
    try {
      const response = await fetch(`/api/anomalies/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Anomali tidak dapat diperbarui.");
      setInsights((current) => current ? { ...current, anomalies: current.anomalies.filter((item) => item.id !== id) } : current);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Anomali tidak dapat diperbarui.");
    }
  }

  async function answerQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAssistantError("");
    setAssistantWarning("");
    setAnswer("");
    setAsking(true);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Asisten keuangan tidak dapat menjawab.");
      setAnswer(data.answer);
      if (data.historyItem) {
        setAssistantHistory((current) => [data.historyItem, ...current.filter((item) => item.id !== data.historyItem.id)].slice(0, 50));
      }
      if (data.warning) setAssistantWarning(data.warning);
    } catch (reason) {
      setAssistantError(reason instanceof Error ? reason.message : "Asisten keuangan tidak dapat menjawab.");
    } finally {
      setAsking(false);
    }
  }

  function auditSummary(event: AuditEvent) {
    const snapshot = event.new_data ?? event.old_data;
    if (!snapshot) return "Data berubah";
    const title = typeof snapshot.name === "string" ? snapshot.name
      : typeof snapshot.description === "string" ? snapshot.description
        : typeof snapshot.full_name === "string" ? snapshot.full_name
          : "Data berubah";
    return typeof snapshot.amount === "number" || typeof snapshot.amount === "string"
      ? `${title} · ${formatIDR(Number(snapshot.amount))}`
      : title;
  }

  function componentMetric(key: string, value: number | null) {
    if (value === null) return "Nilai aktual belum tersedia";
    if (key === "saving_rate" || key === "budget_utilization") return `Nilai aktual: ${value.toFixed(1)}%`;
    if (key === "cash_flow_stability") return `Volatilitas: ${value.toFixed(2)}× pemasukan rata-rata harian`;
    if (key === "emergency_fund") return `Cakupan: ${value.toFixed(1)} bulan pengeluaran`;
    return "Nilai aktual belum tersedia";
  }

  if (loading) return <p className="text-sm text-slate-400">Memuat analisis keuangan…</p>;
  if (!insights) return <div className="space-y-4"><p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error || "Analisis belum tersedia."}</p><button onClick={() => void load()} className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300">Coba lagi</button></div>;

  const { forecast, health } = insights;
  const healthColor = health.score === null ? "text-slate-400" : health.score >= 75 ? "text-emerald-300" : health.score >= 50 ? "text-amber-300" : "text-rose-300";
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="mb-1 text-sm text-slate-500">Analisis / Wawasan keuangan</p><h1 className="text-2xl font-semibold">Wawasan keuangan</h1><p className="mt-1 text-sm text-slate-400">Estimasi transparan dari transaksi, anggaran, target, dan jadwal Anda.</p></div>
      <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5"><RefreshCw size={15}/> Perbarui data</button>
    </div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}

    <section className="rounded-xl border border-emerald-400/15 bg-[var(--surface)] p-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div><div className="flex items-center gap-2"><Sparkles size={16} className="text-emerald-300"/><h2 className="font-medium">Saran dari aktivitas 7 hari</h2></div><p className="mt-1 text-xs leading-5 text-slate-500">Ringkasan dan saran dihitung dari transaksi pribadi, tanpa mengirim rincian ke layanan AI. Transfer dan dana nonpribadi tidak disertakan.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={weeklyAdviceBusy} onClick={() => void requestWeeklyAdvice(false)} className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 disabled:opacity-50">{weeklyAdviceBusy ? "Menganalisis…" : "Analisis 7 hari"}</button>
          <button type="button" disabled={weeklyAdviceBusy} onClick={() => void requestWeeklyAdvice(true)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-3 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50"><Send size={14}/>{weeklyAdviceBusy ? "Memproses…" : "Analisis & kirim Telegram"}</button>
        </div>
      </div>
      {weeklyAdviceError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{weeklyAdviceError}</p>}
      {weeklyAdvice && <div aria-live="polite" className="mt-4 space-y-3">
        <p className="text-xs text-slate-500">Periode: {weeklyAdvice.period} · {weeklyAdvice.transactionCount} transaksi</p>
        <div className="grid gap-2 sm:grid-cols-3"><div className="rounded-lg bg-white/[0.03] p-3"><p className="text-xs text-slate-500">Pemasukan</p><p className="mt-1 text-sm font-medium text-emerald-300">{formatIDR(weeklyAdvice.income)}</p></div><div className="rounded-lg bg-white/[0.03] p-3"><p className="text-xs text-slate-500">Pengeluaran</p><p className="mt-1 text-sm font-medium text-rose-300">{formatIDR(weeklyAdvice.expense)}</p></div><div className="rounded-lg bg-white/[0.03] p-3"><p className="text-xs text-slate-500">Arus kas bersih</p><p className={`mt-1 text-sm font-medium ${weeklyAdvice.net >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{formatIDR(weeklyAdvice.net)}</p></div></div>
        {weeklyAdvice.topCategory && <p className="text-xs text-slate-400">Kategori terbesar: {weeklyAdvice.topCategory.name} · {formatIDR(weeklyAdvice.topCategory.amount)}</p>}
        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3"><p className="text-xs font-medium text-emerald-200">Saran</p><ul className="mt-2 list-inside list-decimal space-y-1.5 text-sm leading-6 text-slate-300">{weeklyAdvice.recommendations.map((item) => <li key={item}>{item}</li>)}</ul></div>
        {weeklyAdviceSent && <p role="status" className="text-xs text-emerald-300">Saran berhasil dikirim ke Telegram.</p>}
      </div>}
    </section>

    <section className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="mb-4"><h2 className="font-medium">Proyeksi saldo</h2><p className="mt-1 text-xs text-slate-500">Arus kas harian rata-rata 90 hari + jadwal transaksi berulang aktif. Rentang menunjukkan ±1 simpangan baku historis.</p>{!forecast.uncertainty_available && <p className="mt-2 text-xs text-amber-300">Rentang ketidakpastian belum dapat dihitung karena belum ada histori transaksi.</p>}</div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={forecast.horizons.map((item) => ({ ...item, label: `${item.days} hari` }))}>
              <CartesianGrid stroke="rgba(148,163,184,.1)" vertical={false}/>
              <XAxis dataKey="label" tick={{ fill: "#82909e", fontSize: 11 }}/>
              <YAxis tick={{ fill: "#82909e", fontSize: 10 }} tickFormatter={(value) => `${Math.round(value / 1000)}k`}/>
              <Tooltip formatter={(value) => formatIDR(Number(value))} contentStyle={chartStyle}/>
              <Line type="monotone" dataKey="projected_balance" name="Estimasi" stroke="#31d6a0" strokeWidth={2.5} dot={{ r: 4 }}/>
              <Line type="monotone" dataKey="lower_estimate" name="Batas bawah" stroke="#82909e" strokeDasharray="4 4" dot={false}/>
              <Line type="monotone" dataKey="upper_estimate" name="Batas atas" stroke="#82909e" strokeDasharray="4 4" dot={false}/>
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-4">{forecast.horizons.map((item) => <div key={item.days} className="rounded-lg bg-white/[0.03] p-3"><p className="text-xs text-slate-500">{item.days} hari</p><p className="mt-1 text-sm font-medium text-slate-200">{formatIDR(item.projected_balance)}</p><p className="mt-1 text-[10px] text-slate-500">Jadwal neto {formatIDR(item.scheduled_net)}</p></div>)}</div>
      </article>
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between"><div><h2 className="font-medium">Skor kesehatan keuangan</h2><p className="mt-1 text-xs text-slate-500">Skor transparan · data 90 hari terakhir · bobot dinormalisasi pada metrik yang tersedia</p></div><Activity className="text-emerald-300" size={18}/></div>
        <p className={`mt-5 text-5xl font-semibold ${healthColor}`}>{health.score === null ? "—" : health.score}<span className="ml-1 text-base font-normal text-slate-500">/ 100</span></p>
        <div className="mt-5 space-y-3">{health.components.map((item) => <div key={item.key} className="border-t border-white/[0.05] pt-3">
          <div className="flex items-center justify-between gap-2"><p className="text-sm text-slate-300">{item.label} <span className="text-xs text-slate-600">bobot {item.weight}%</span></p><p className="text-xs text-slate-400">{item.score === null ? "Tidak tersedia" : `${Math.round(item.score)}/100`}</p></div>
          <p className="mt-1 text-xs text-slate-400">{componentMetric(item.key, item.value)}</p><p className="mt-1 text-xs leading-5 text-slate-500">{item.explanation}</p>
        </div>)}</div>
        {health.recommendations.length > 0 && <div className="mt-4 rounded-lg border border-emerald-400/10 bg-emerald-400/[0.04] p-3"><p className="text-xs font-medium text-emerald-200">Saran berdasarkan data</p><ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-400">{health.recommendations.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      </article>
    </section>

    <section className="grid gap-5 xl:grid-cols-2">
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="font-medium">Tren arus kas dan rasio tabungan</h2><p className="mt-1 text-xs text-slate-500">Berdasarkan transaksi aktual hingga enam bulan.</p>
        <div className="mt-4 h-64">{forecast.monthly_trends.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={forecast.monthly_trends.map((item) => ({ ...item, label: monthLabel(item.month) }))}><CartesianGrid stroke="rgba(148,163,184,.1)" vertical={false}/><XAxis dataKey="label" tick={{ fill: "#82909e", fontSize: 10 }}/><YAxis tick={{ fill: "#82909e", fontSize: 10 }} tickFormatter={(value) => `${Math.round(value / 1000)}k`}/><Tooltip formatter={(value) => formatIDR(Number(value))} contentStyle={chartStyle}/><Bar dataKey="income" name="Pemasukan" fill="#31d6a0" radius={[4,4,0,0]}/><Bar dataKey="expense" name="Pengeluaran" fill="#fb7185" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-slate-500">Belum ada data bulanan.</div>}</div>
        <div className="mt-3 flex flex-wrap gap-2">{forecast.monthly_trends.map((item) => <span key={item.month} className="rounded-full bg-white/[0.04] px-2.5 py-1 text-xs text-slate-400">{monthLabel(item.month)}: {item.saving_rate === null ? "rasio N/A" : `${item.saving_rate.toFixed(1)}% tabungan`}</span>)}</div>
      </article>
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="font-medium">Kategori pengeluaran terbesar</h2><p className="mt-1 text-xs text-slate-500">Akumulasi aktual dari transaksi 180 hari terakhir.</p>
        {forecast.top_expense_categories.length ? <div className="mt-5 space-y-4">{forecast.top_expense_categories.map((item, index) => <div key={item.name}><div className="flex justify-between gap-3 text-sm"><span className="text-slate-300">{index + 1}. {item.name}</span><span className="text-slate-400">{formatIDR(item.amount)}</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-rose-400" style={{ width: `${Math.min(100, item.amount / forecast.top_expense_categories[0].amount * 100)}%` }}/></div></div>)}</div> : <p className="mt-6 text-sm text-slate-500">Belum ada pengeluaran berkategori.</p>}
        <div className="mt-6 border-t border-white/[0.06] pt-4"><h3 className="text-sm font-medium">Estimasi target tabungan</h3>{forecast.savings_goal_forecasts.length ? <div className="mt-3 space-y-3">{forecast.savings_goal_forecasts.map((goal) => <div key={goal.id} className="flex items-center justify-between gap-3 text-sm"><div><p className="text-slate-300">{goal.name}</p><p className="text-xs text-slate-500">Rata-rata setoran {formatIDR(goal.daily_contribution_average)}/hari</p></div><p className="text-right text-xs text-emerald-300">{goal.estimated_completion_date ? `Perkiraan ${goal.estimated_completion_date}` : "Belum cukup riwayat setoran"}</p></div>)}</div> : <p className="mt-3 text-xs text-slate-500">Tidak ada target aktif.</p>}</div>
      </article>
    </section>

    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <h2 className="font-medium">Anomali transaksi</h2><p className="mt-1 text-xs text-slate-500">Deteksi berdasarkan histori akun: duplikasi potensial, nominal tidak biasa, dan lonjakan kategori. Periksa sebelum mengambil tindakan.</p>
      {insights.anomalies.length ? <div className="mt-4 divide-y divide-white/[0.05]">{insights.anomalies.map((item) => <div key={item.id} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
        <div>        <div className="flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${item.severity === "high" ? "bg-rose-400/10 text-rose-300" : item.severity === "medium" ? "bg-amber-400/10 text-amber-300" : "bg-slate-400/10 text-slate-300"}`}>{item.severity === "high" ? "Tinggi" : item.severity === "medium" ? "Sedang" : "Rendah"}</span><span className="text-[11px] text-slate-500">{item.kind === "possible_duplicate" ? "Kemungkinan duplikat" : item.kind === "category_spike" ? "Lonjakan kategori" : "Pengeluaran tidak biasa"}</span></div><p className="mt-1 text-sm text-slate-300">{item.description}</p></div>
        <div className="flex gap-2"><button onClick={() => void reviewAnomaly(item.id, "confirm")} className="rounded-lg border border-emerald-400/20 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-400/5">Tandai ditinjau</button><button onClick={() => void reviewAnomaly(item.id, "ignore")} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400 hover:bg-white/5">Abaikan</button></div>
      </div>)}</div> : <p className="mt-4 text-sm text-slate-500">Tidak ada anomali terbuka dari transaksi baru.</p>}
    </section>

    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <h2 className="font-medium">Jejak audit terbaru</h2><p className="mt-1 text-xs text-slate-500">Perubahan transaksi, rekening, anggaran, target, kategori, jadwal, tagihan, profil, dan pengaturan notifikasi.</p>
      {auditEvents.length ? <div className="mt-4 divide-y divide-white/[0.05]">{auditEvents.slice(0, 20).map((event) => <div key={event.id} className="flex items-center justify-between gap-3 py-2.5"><div><p className="text-sm text-slate-300">{auditSummary(event)}</p><p className="mt-0.5 text-xs text-slate-500">{event.entity_type ?? "data"} · {event.action === "insert" ? "dibuat" : event.action === "update" ? "diubah" : "dihapus"}</p></div><time className="shrink-0 text-[11px] text-slate-500">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(event.created_at))}</time></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Belum ada riwayat audit.</p>}
    </section>

    <section className="grid gap-5 xl:grid-cols-2">
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2"><Sparkles size={16} className="text-emerald-300"/><h2 className="font-medium">Tanya data keuangan</h2></div>
        <p className="mt-1 text-xs text-slate-500">Gemini menjawab berdasarkan ringkasan keuangan aktual Anda. Pertanyaan, angka agregat, serta nama kategori/target dikirim ke Google; deskripsi dan catatan transaksi mentah tidak disertakan.</p>
        <form onSubmit={answerQuestion} className="mt-4 space-y-3">
          <label htmlFor="financial-question" className="sr-only">Pertanyaan keuangan</label>
          <textarea
            id="financial-question"
            required
            maxLength={1000}
            rows={4}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            className={`${fieldClass} min-h-28 resize-y leading-6`}
            placeholder="Tulis pertanyaan atau kondisi keuangan Anda. Contoh: Gaji saya Rp3.000.000. Biaya wajib kos Rp800.000 dan transportasi Rp300.000. Berapa sisa uang, dan bagaimana membaginya?"
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-slate-600">{question.length}/1.000 karakter</p>
            <button disabled={asking || question.trim().length < 2} className="rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50">{asking ? "Sedang menganalisis…" : "Tanya Gemini"}</button>
          </div>
        </form>
        {assistantError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{assistantError}</p>}
        {assistantWarning && <p role="status" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200">{assistantWarning}</p>}
        {answer && <div aria-live="polite" className="mt-3 whitespace-pre-wrap rounded-lg bg-white/[0.03] p-4 text-sm leading-6 text-slate-300"><p className="mb-2 text-xs font-medium text-emerald-300">Jawaban Gemini</p>{answer.replace(/\*\*(.*?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*]\s+/gm, "• ")}</div>}
        <p className="mt-3 text-[11px] text-slate-600">Asisten tidak mengubah data keuangan. Pemakaian dibatasi 10 pertanyaan per jam untuk setiap akun.</p>
      </article>
      <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="font-medium">Simulasi skenario keuangan</h2><p className="mt-1 text-xs text-slate-500">Uji perubahan arus kas secara virtual. Data aktual tidak berubah.</p>
        <form onSubmit={runSimulation} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-slate-400">Perubahan pemasukan bulanan (IDR)<input type="number" step="1000" value={scenario.monthly_income_change} onChange={(event) => setScenario({ ...scenario, monthly_income_change: event.target.value })} className={fieldClass}/></label>
          <label className="text-xs text-slate-400">Pengurangan pengeluaran bulanan<input type="number" min="0" step="1000" value={scenario.monthly_expense_reduction} onChange={(event) => setScenario({ ...scenario, monthly_expense_reduction: event.target.value })} className={fieldClass}/></label>
          <label className="text-xs text-slate-400">Pembelian satu kali<input type="number" min="0" step="1000" value={scenario.purchase_amount} onChange={(event) => setScenario({ ...scenario, purchase_amount: event.target.value })} className={fieldClass}/></label>
          <label className="text-xs text-slate-400">Alokasi tabungan bulanan<input type="number" min="0" step="1000" value={scenario.monthly_savings_allocation} onChange={(event) => setScenario({ ...scenario, monthly_savings_allocation: event.target.value })} className={fieldClass}/></label>
          <label className="text-xs text-slate-400 sm:col-span-2">Target tabungan (opsional)<select value={scenario.goal_id} onChange={(event) => setScenario({ ...scenario, goal_id: event.target.value })} className={fieldClass}><option value="">Tanpa target tertentu</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>
          <button disabled={simulating} className="rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50 sm:col-span-2">{simulating ? "Menghitung…" : "Hitung simulasi 30 / 60 / 90 hari"}</button>
        </form>
        {simulation && <div className="mt-4 grid gap-2 sm:grid-cols-3">{simulation.map((item) => <div key={item.days} className="rounded-lg bg-white/[0.03] p-3"><p className="text-xs text-slate-500">{item.days} hari</p><p className="mt-1 text-sm font-medium text-slate-200">{formatIDR(item.simulated_available_balance)}</p><p className="mt-1 text-[10px] text-slate-500">Dasar {formatIDR(item.baseline_balance)}</p>{item.goal_projected_amount !== null && <p className="mt-1 text-[10px] text-emerald-300">{item.goal_name}: {formatIDR(item.goal_projected_amount)}</p>}</div>)}</div>}
        <p className="mt-3 text-[11px] text-slate-600">Simulasi memakai proyeksi historis sebagai dasar dan hanya bersifat ilustratif.</p>
      </article>
    </section>
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div><h2 className="font-medium">Riwayat tanya jawab Gemini</h2><p className="mt-1 text-xs text-slate-500">Sampai 50 percakapan terbaru yang tersimpan untuk akun Anda. Pilih pertanyaan untuk membuka jawabannya.</p></div>
        <span className="text-xs text-slate-600">{assistantHistory.length} percakapan</span>
      </div>
      {historyLoading ? <p className="mt-4 text-sm text-slate-500">Memuat riwayat tanya jawab…</p>
        : historyError ? <p role="alert" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{historyError}</p>
          : assistantHistory.length ? <div className="mt-4 space-y-2">{assistantHistory.map((item, index) => <details key={item.id} open={index === 0} className="group rounded-lg border border-white/[0.06] bg-white/[0.02]">
            <summary className="flex cursor-pointer list-none flex-col justify-between gap-2 p-3 sm:flex-row sm:items-center">
              <span className="text-sm font-medium text-slate-300">{item.question}</span>
              <time className="shrink-0 text-[11px] text-slate-500">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(item.created_at))}</time>
            </summary>
            <div className="border-t border-white/[0.05] px-3 py-3">
              <p className="mb-2 text-xs font-medium text-emerald-300">Jawaban Gemini · {item.model}</p>
              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-300">{item.answer.replace(/\*\*(.*?)\*\*/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*]\s+/gm, "• ")}</p>
            </div>
          </details>)}</div>
            : <p className="mt-4 rounded-lg bg-white/[0.03] p-4 text-sm text-slate-500">Belum ada riwayat. Pertanyaan dan jawaban baru akan tersimpan di sini.</p>}
    </section>
  </div>;
}
