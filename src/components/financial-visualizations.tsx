"use client";

import { useEffect, useMemo, useState } from "react";
import { GripVertical } from "lucide-react";
import { formatIDR } from "@/lib/finance";
import { featureLabels, type FeatureKey, type FeaturePreferences } from "@/lib/feature-preferences";

type Analytics = {
  period: { from: string; to: string };
  totals: { income: number; expense: number; net: number };
  heatmap: { date: string; expense: number }[];
  flows: { income: number; openingBalance: number; sourceTotal: number; closingBalance: number; totalExpense: number; expenses: { name: string; amount: number }[] };
  timeline: { id: string; date: string; title: string; detail: string; amount: number; type: string }[];
  budgetComparison: { id: string; name: string; category: string; budget: number; actual: number; remaining: number }[];
  leaderboard: { name: string; amount: number }[];
};
type WidgetId = "spending_heatmap" | "sankey_cash_flow" | "financial_timeline" | "budget_comparison" | "expense_leaderboard";
type DashboardPayload = { analytics: Analytics | null };
const widgetIds: WidgetId[] = ["spending_heatmap", "sankey_cash_flow", "financial_timeline", "budget_comparison", "expense_leaderboard"];
const widgetFeatures: Record<WidgetId, FeatureKey> = {
  spending_heatmap: "spending_heatmap",
  sankey_cash_flow: "sankey_cash_flow",
  financial_timeline: "financial_timeline",
  budget_comparison: "budget_comparison",
  expense_leaderboard: "expense_leaderboard",
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(new Date(`${value}T12:00:00+07:00`));
}

function SpendingHeatmap({ data }: { data: Analytics["heatmap"] }) {
  const maximum = Math.max(1, ...data.map((item) => item.expense));
  const leading = data.length ? (new Date(`${data[0].date}T12:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const cells = [...Array(leading).fill(null), ...data];
  return <div>
    <div className="mb-3 flex items-center justify-between text-xs text-slate-500"><span>Pengeluaran harian · 365 hari</span><span>{dateLabel(data[0]?.date ?? "")} — {dateLabel(data[data.length - 1]?.date ?? "")}</span></div>
    <div className="overflow-x-auto pb-2"><div className="grid w-max grid-flow-col grid-rows-7 gap-1">
      {cells.map((item, index) => {
        const level = !item || item.expense === 0 ? 0 : Math.min(4, Math.ceil(item.expense / maximum * 4));
        const colors = ["bg-white/[0.04]", "bg-emerald-950", "bg-emerald-800", "bg-emerald-600", "bg-emerald-400"];
        return <span key={item?.date ?? `blank-${index}`} title={item ? `${item.date}: ${formatIDR(item.expense)}` : undefined} aria-label={item ? `${item.date}, pengeluaran ${formatIDR(item.expense)}` : undefined} className={`size-3 rounded-[3px] ${colors[level]}`}/>;
      })}
    </div></div>
    <div className="mt-2 flex items-center justify-end gap-1.5 text-[10px] text-slate-500"><span>Lebih sedikit</span>{["bg-white/[0.04]", "bg-emerald-950", "bg-emerald-800", "bg-emerald-600", "bg-emerald-400"].map((color) => <span key={color} className={`size-3 rounded-[3px] ${color}`}/>)}<span>Lebih banyak</span></div>
  </div>;
}

function SankeyFlow({ data }: { data: Analytics["flows"] }) {
  const destinations = data.expenses;
  const max = Math.max(1, ...destinations.map((item) => item.amount));
  const colors = ["#34d399", "#60a5fa", "#fbbf24", "#fb7185", "#a78bfa"];
  return destinations.length ? <div>
    <p className="mb-3 text-xs text-slate-500">Pemasukan dan pengeluaran berdasarkan kategori · 365 hari</p>
    <div className="overflow-x-auto"><svg viewBox="0 0 640 280" className="min-w-[540px] w-full" role="img" aria-label="Diagram aliran arus kas dari pemasukan ke kategori pengeluaran">
      <text x="15" y="130" fill="#cbd5e1" fontSize="12">Saldo awal + pemasukan</text>
      <text x="15" y="150" fill="#94a3b8" fontSize="11">{formatIDR(data.sourceTotal)}</text>
      <rect x="110" y="116" width="12" height="42" rx="6" fill="#34d399" opacity=".8"/>
      {destinations.map((item, index) => {
        const y = 35 + index * 48;
        const width = Math.max(2, Math.round(item.amount / max * 24));
        return <g key={item.name}>
          <path d={`M122 137 C255 137 285 ${y + 10} 420 ${y + 10}`} fill="none" stroke={colors[index]} strokeOpacity=".48" strokeWidth={width}/>
          <text x="435" y={y + 7} fill="#cbd5e1" fontSize="11">{item.name}</text>
          <text x="435" y={y + 23} fill="#94a3b8" fontSize="10">{formatIDR(item.amount)}</text>
        </g>;
      })}
      <path d="M122 137 C255 137 285 257 420 257" fill="none" stroke="#38bdf8" strokeOpacity=".48" strokeWidth={Math.max(2, Math.round(data.closingBalance / max * 24))}/>
      <text x="435" y="254" fill="#cbd5e1" fontSize="11">Saldo akhir</text>
      <text x="435" y="270" fill="#94a3b8" fontSize="10">{formatIDR(data.closingBalance)}</text>
      <text x="110" y="282" fill="#64748b" fontSize="10">Sumber = saldo awal + pemasukan; aliran mencakup semua kategori dan saldo akhir.</text>
    </svg></div>
    <p className="mt-2 text-[11px] text-slate-500">Total pengeluaran: {formatIDR(data.totalExpense)} · Total pemasukan: {formatIDR(data.income)}</p>
  </div> : <p className="py-8 text-center text-sm text-slate-500">Belum ada pengeluaran berkategori untuk divisualisasikan.</p>;
}

function FinancialTimeline({ data }: { data: Analytics["timeline"] }) {
  return data.length ? <ol className="max-h-80 space-y-0 overflow-y-auto">
    {data.map((event) => <li key={event.id} className="relative border-l border-white/10 pb-4 pl-5 last:border-0">
      <span className={`absolute -left-1 top-1 size-2 rounded-full ${event.type === "income" ? "bg-emerald-400" : event.type === "saving" ? "bg-violet-400" : "bg-rose-400"}`}/>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-sm text-slate-200">{event.title}</p><time className="text-[11px] text-slate-500">{dateLabel(event.date)}</time></div>
      <p className="mt-1 truncate text-xs text-slate-500">{event.detail}</p><p className={`mt-1 text-xs ${event.type === "income" || event.type === "saving" ? "text-emerald-300" : "text-slate-300"}`}>{formatIDR(event.amount)}</p>
    </li>)}
  </ol> : <p className="py-8 text-center text-sm text-slate-500">Belum ada peristiwa keuangan penting pada setahun terakhir.</p>;
}

function BudgetComparison({ data }: { data: Analytics["budgetComparison"] }) {
  return data.length ? <div className="space-y-4">{data.map((item) => {
    const ratio = item.budget > 0 ? item.actual / item.budget : 0;
    return <div key={item.id}>
      <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm text-slate-200">{item.name}</p><p className="text-[11px] text-slate-500">{item.category}</p></div><p className="shrink-0 text-xs text-slate-400">{formatIDR(item.actual)} / {formatIDR(item.budget)}</p></div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full rounded-full ${ratio >= 1 ? "bg-rose-400" : ratio >= 0.8 ? "bg-amber-300" : "bg-emerald-400"}`} style={{ width: `${Math.min(100, ratio * 100)}%` }}/></div>
      <p className={`mt-1 text-right text-[11px] ${item.remaining < 0 ? "text-rose-300" : "text-slate-500"}`}>{item.remaining < 0 ? `Melebihi ${formatIDR(Math.abs(item.remaining))}` : `Sisa ${formatIDR(item.remaining)}`}</p>
    </div>;
  })}</div> : <p className="py-8 text-center text-sm text-slate-500">Buat anggaran aktif untuk melihat perbandingan budget dan aktual.</p>;
}

function ExpenseLeaderboard({ data }: { data: Analytics["leaderboard"] }) {
  const maximum = Math.max(1, ...data.map((item) => item.amount));
  return data.length ? <div className="space-y-3">{data.map((item, index) => <div key={item.name} className="flex items-center gap-3">
    <span className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-semibold ${index === 0 ? "bg-amber-300/10 text-amber-200" : "bg-white/[0.04] text-slate-400"}`}>{index + 1}</span>
    <div className="min-w-0 flex-1"><div className="flex justify-between gap-2 text-xs"><span className="truncate text-slate-300">{item.name}</span><span className="shrink-0 text-slate-400">{formatIDR(item.amount)}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-rose-400/80" style={{ width: `${item.amount / maximum * 100}%` }}/></div></div>
  </div>)}</div> : <p className="py-8 text-center text-sm text-slate-500">Belum ada pengeluaran dalam 30 hari terakhir.</p>;
}

export function FinancialVisualizations() {
  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [features, setFeatures] = useState<FeaturePreferences | null>(null);
  const [order, setOrder] = useState<WidgetId[]>(widgetIds);
  const [dragged, setDragged] = useState<WidgetId | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/analytics"), fetch("/api/features"), fetch("/api/dashboard-preferences")])
      .then(async ([analyticsResponse, featureResponse, preferencesResponse]) => {
        const [analyticsData, featureData, preferencesData] = await Promise.all([
          analyticsResponse.json(), featureResponse.json(), preferencesResponse.json(),
        ]);
        if (!analyticsResponse.ok) throw new Error(analyticsData.error ?? "Analitik tidak dapat dimuat.");
        if (!featureResponse.ok) throw new Error(featureData.error ?? "Preferensi fitur tidak dapat dimuat.");
        if (!preferencesResponse.ok) throw new Error(preferencesData.error ?? "Susunan dashboard tidak dapat dimuat.");
        if (active) {
          setPayload(analyticsData);
          setFeatures(featureData.features);
          setOrder(preferencesData.widget_order);
        }
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Visualisasi tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  const widgets = useMemo(() => {
    const analytics = payload?.analytics;
    if (!analytics || !features) return [];
    const renderers: Record<WidgetId, { title: string; content: React.ReactNode }> = {
      spending_heatmap: { title: featureLabels.spending_heatmap, content: <SpendingHeatmap data={analytics.heatmap}/> },
      sankey_cash_flow: { title: featureLabels.sankey_cash_flow, content: <SankeyFlow data={analytics.flows}/> },
      financial_timeline: { title: featureLabels.financial_timeline, content: <FinancialTimeline data={analytics.timeline}/> },
      budget_comparison: { title: featureLabels.budget_comparison, content: <BudgetComparison data={analytics.budgetComparison}/> },
      expense_leaderboard: { title: featureLabels.expense_leaderboard, content: <ExpenseLeaderboard data={analytics.leaderboard}/> },
    };
    return order.filter((id) => features[widgetFeatures[id]]).map((id) => ({ id, ...renderers[id] }));
  }, [payload, features, order]);

  async function reorder(target: WidgetId) {
    if (!dragged || dragged === target || !features?.custom_dashboard) return;
    const next = [...order];
    const from = next.indexOf(dragged);
    const to = next.indexOf(target);
    if (from < 0 || to < 0) return;
    next.splice(from, 1);
    next.splice(to, 0, dragged);
    setOrder(next);
    setDragged(null);
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/dashboard-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widget_order: next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Urutan widget tidak dapat disimpan.");
      setOrder(data.widget_order);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Urutan widget tidak dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  if (!features || !payload) return error ? <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] p-3 text-sm text-rose-300">{error}</p> : <div className="h-24 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]"/>;
  if (!payload.analytics || !widgets.length) return null;

  return <section className="space-y-3">
    <div className="flex items-center justify-between"><div><h2 className="text-lg font-medium">Visualisasi keuangan</h2><p className="mt-1 text-xs text-slate-500">Berdasarkan transaksi aktif setahun terakhir.</p></div>{features.custom_dashboard && <p className="hidden items-center gap-1 text-xs text-slate-500 sm:flex"><GripVertical size={13}/> Seret widget untuk mengatur urutannya{saving ? " · menyimpan…" : ""}</p>}</div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] p-3 text-sm text-rose-300">{error}</p>}
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      {widgets.map(({ id, title, content }) => <article key={id} draggable={features.custom_dashboard} onDragStart={() => setDragged(id)} onDragEnd={() => setDragged(null)} onDragOver={(event) => { if (features.custom_dashboard) event.preventDefault(); }} onDrop={() => void reorder(id)} className={`min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 ${features.custom_dashboard ? "cursor-grab active:cursor-grabbing" : ""}`}>
        <div className="mb-4 flex items-center gap-2"><h3 className="font-medium text-slate-100">{title}</h3>{features.custom_dashboard && <GripVertical size={14} className="ml-auto text-slate-600"/>}</div>
        {content}
      </article>)}
    </div>
    {saving && <p role="status" className="sr-only">Menyimpan urutan widget</p>}
  </section>;
}
