"use client";

import { useEffect, useState } from "react";
import { Download, Share2, Sparkles } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Wrapped = {
  user_id: string;
  month: string;
  snapshot: {
    month: string;
    income: number;
    expense: number;
    net: number;
    saving_rate: number | null;
    transaction_count: number;
    top_expense_category: { name: string; amount: number } | null;
    lowest_spending_day: { date: string; amount: number } | null;
    previous_month: { income: number; expense: number; income_change: number; expense_change: number };
    savings_goal_progress: { active_goals: { name: string; current_amount: number; target_amount: number; progress_percent: number }[]; total_current_savings: number; contributions_this_month: number };
    achievement_badges: string[];
    motivation: string;
  };
  motivation: string;
  motivation_source: "gemini" | "fallback";
};

function priorMonth() {
  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const today = new Date(`${localDate.slice(0, 7)}-01T12:00:00Z`);
  today.setUTCMonth(today.getUTCMonth() - 1);
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

function wrapText(context: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let line = "";
  let cursor = y;
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width > maxWidth && line) {
      context.fillText(line, x, cursor);
      line = word;
      cursor += lineHeight;
    } else line = candidate;
  }
  if (line) context.fillText(line, x, cursor);
}

async function createWrappedImage(wrapped: Wrapped) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1500;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Peramban tidak mendukung pembuatan gambar.");
  const gradient = context.createLinearGradient(0, 0, 1200, 1500);
  gradient.addColorStop(0, "#07120f");
  gradient.addColorStop(1, "#101a25");
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#34d399";
  context.font = "600 32px sans-serif";
  context.fillText("FINORA · MONTHLY WRAPPED", 80, 95);
  context.fillStyle = "#f8fafc";
  context.font = "700 64px sans-serif";
  context.fillText(new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(`${wrapped.snapshot.month}-01T12:00:00Z`)), 80, 190);

  const metrics = [
    ["Pemasukan", formatIDR(wrapped.snapshot.income)],
    ["Pengeluaran", formatIDR(wrapped.snapshot.expense)],
    ["Arus kas bersih", formatIDR(wrapped.snapshot.net)],
    ["Uang berhasil ditabung", wrapped.snapshot.saving_rate === null ? "Belum tersedia" : `${wrapped.snapshot.saving_rate.toFixed(1)}%`],
  ];
  metrics.forEach(([label, value], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 80 + column * 520;
    const y = 275 + row * 170;
    context.fillStyle = "rgba(255,255,255,.06)";
    context.beginPath();
    context.roundRect(x, y, 480, 130, 22);
    context.fill();
    context.fillStyle = "#94a3b8";
    context.font = "26px sans-serif";
    context.fillText(label, x + 28, y + 45);
    context.fillStyle = "#f8fafc";
    context.font = "600 34px sans-serif";
    context.fillText(value, x + 28, y + 98);
  });
  let top = 660;
  const category = wrapped.snapshot.top_expense_category;
  context.fillStyle = "#cbd5e1";
  context.font = "600 30px sans-serif";
  context.fillText("SOROTAN BULAN INI", 80, top);
  top += 65;
  context.fillStyle = "#f8fafc";
  context.font = "28px sans-serif";
  context.fillText(`Kategori terbesar: ${category ? `${category.name} · ${formatIDR(category.amount)}` : "Belum ada pengeluaran"}`, 80, top);
  top += 55;
  context.fillText(`Transaksi tercatat: ${wrapped.snapshot.transaction_count}`, 80, top);
  top += 55;
  context.fillText(`Setoran target bulan ini: ${formatIDR(wrapped.snapshot.savings_goal_progress.contributions_this_month)}`, 80, top);
  top += 55;
  context.fillText(`Pengeluaran bulan lalu: ${formatIDR(wrapped.snapshot.previous_month.expense)}`, 80, top);
  top += 65;
  const goals = wrapped.snapshot.savings_goal_progress.active_goals.slice(0, 2);
  if (goals.length) {
    context.fillStyle = "#6ee7b7";
    context.font = "600 24px sans-serif";
    context.fillText("TARGET TABUNGAN", 80, top);
    top += 42;
    context.fillStyle = "#cbd5e1";
    context.font = "22px sans-serif";
    for (const goal of goals) {
      context.fillText(`${goal.name}: ${goal.progress_percent.toFixed(0)}% · ${formatIDR(goal.current_amount)} / ${formatIDR(goal.target_amount)}`, 80, top);
      top += 38;
    }
    top += 20;
  }
  if (wrapped.snapshot.achievement_badges.length) {
    context.fillStyle = "#6ee7b7";
    context.font = "600 28px sans-serif";
    wrapText(context, `PENCAPAIAN · ${wrapped.snapshot.achievement_badges.join("  ·  ")}`, 80, top, 1020, 42);
    top += 90;
  }
  context.fillStyle = "#cbd5e1";
  context.font = "25px sans-serif";
  wrapText(context, wrapped.motivation, 80, top, 1020, 42);
  context.fillStyle = "#64748b";
  context.font = "20px sans-serif";
  context.fillText("Ringkasan dari catatan aktual Anda · Finora", 80, 1420);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Gambar Monthly Wrapped tidak dapat dibuat.");
  return new File([blob], `finora-wrapped-${wrapped.snapshot.month}.png`, { type: "image/png" });
}

export function MonthlyWrappedManager() {
  const [month, setMonth] = useState(priorMonth);
  const [loaded, setLoaded] = useState<{ month: string; wrapped: Wrapped; aiAvailable: boolean } | null>(null);
  const [loadError, setLoadError] = useState<{ month: string; message: string } | null>(null);
  const [actionError, setActionError] = useState("");
  const [askingAi, setAskingAi] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/wrapped?month=${month}`).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Monthly Wrapped tidak dapat dimuat.");
      if (active) {
        setLoaded({ month, wrapped: data.wrapped, aiAvailable: Boolean(data.ai_available) });
        setLoadError(null);
      }
    }).catch((reason: unknown) => {
      if (active) setLoadError({ month, message: reason instanceof Error ? reason.message : "Monthly Wrapped tidak dapat dimuat." });
    });
    return () => { active = false; };
  }, [month]);

  const wrapped = loaded?.month === month ? loaded.wrapped : null;
  const aiAvailable = loaded?.month === month && loaded.aiAvailable;
  const loading = !wrapped && loadError?.month !== month;
  const error = actionError || (loadError?.month === month ? loadError.message : "");

  async function askGemini() {
    setAskingAi(true); setActionError(""); setNotice("");
    try {
      const response = await fetch(`/api/wrapped?month=${month}`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Pesan Gemini tidak dapat dibuat.");
      setLoaded({ month, wrapped: data.wrapped, aiAvailable });
      if (data.warning) setNotice(data.warning);
      else setNotice("Pesan motivasi Gemini berhasil dibuat.");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Pesan Gemini tidak dapat dibuat.");
    } finally {
      setAskingAi(false);
    }
  }

  async function shareImage() {
    if (!wrapped) return;
    setActionError(""); setNotice("");
    try {
      const file = await createWrappedImage(wrapped);
      if (typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Finora Monthly Wrapped", text: "Ringkasan keuangan bulanan saya." });
        setNotice("Gambar siap dibagikan. Pilih Telegram dari menu berbagi jika tersedia.");
      } else {
        const url = URL.createObjectURL(file);
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = file.name; anchor.click();
        URL.revokeObjectURL(url);
        setNotice("Gambar diunduh. Lampirkan file PNG tersebut pada chat Telegram.");
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") return;
      setActionError(reason instanceof Error ? reason.message : "Gambar tidak dapat dibagikan.");
    }
  }

  const snapshot = wrapped?.snapshot;
  const monthLabel = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(`${month}-01T12:00:00Z`));
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-1 text-sm text-slate-500">Analisis / Ringkasan bulanan</p><h1 className="text-2xl font-semibold">Monthly Financial Wrapped</h1><p className="mt-1 text-sm text-slate-400">Sorotan berdasarkan transaksi dan target tabungan aktual Anda.</p></div><label className="text-xs text-slate-500">Bulan<input type="month" max={priorMonth()} value={month} onChange={(event) => { if (event.target.value) { setMonth(event.target.value); setNotice(""); setActionError(""); } }} className="mt-1 block rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2 text-sm text-slate-200"/></label></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.05] p-3 text-sm text-emerald-200">{notice}</p>}
    {loading && <div className="h-60 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]"/>}
    {snapshot && wrapped && <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-950 via-[#101a25] to-[#111820] p-6 sm:p-9">
        <div className="absolute -right-20 -top-20 size-72 rounded-full bg-emerald-400/[0.08] blur-3xl"/>
        <div className="relative"><p className="text-xs font-semibold tracking-[0.18em] text-emerald-300">FINORA · MONTHLY WRAPPED</p><h2 className="mt-3 text-3xl font-semibold capitalize text-white sm:text-4xl">{monthLabel}</h2><p className="mt-2 text-sm text-slate-400">Perjalanan uang Anda, dirangkum dari catatan bulan ini.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
            ["Total pemasukan", snapshot.income, "text-emerald-200"],
            ["Total pengeluaran", snapshot.expense, "text-rose-200"],
            ["Arus kas bersih", snapshot.net, snapshot.net >= 0 ? "text-emerald-200" : "text-rose-200"],
            ["Uang berhasil ditabung", snapshot.saving_rate === null ? null : `${snapshot.saving_rate.toFixed(1)}%`, "text-violet-200"],
          ].map(([label, value, color]) => <article key={String(label)} className="rounded-xl border border-white/[0.08] bg-black/15 p-4"><p className="text-xs text-slate-400">{label}</p><p className={`mt-3 text-xl font-semibold ${color}`}>{value === null ? "Belum tersedia" : typeof value === "number" ? formatIDR(value) : value}</p></article>)}</div>
        </div>
      </section>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Kategori paling boros</p><p className="mt-3 text-lg font-semibold text-slate-100">{snapshot.top_expense_category?.name ?? "Belum ada data"}</p><p className="mt-1 text-sm text-rose-300">{snapshot.top_expense_category ? formatIDR(snapshot.top_expense_category.amount) : "Tidak ada pengeluaran tercatat"}</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Hari pengeluaran terendah*</p><p className="mt-3 text-lg font-semibold text-slate-100">{snapshot.lowest_spending_day?.date ?? "Belum ada data"}</p><p className="mt-1 text-sm text-emerald-300">{snapshot.lowest_spending_day ? formatIDR(snapshot.lowest_spending_day.amount) : "Tidak ada pengeluaran tercatat"}</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Transaksi tercatat</p><p className="mt-3 text-2xl font-semibold text-slate-100">{snapshot.transaction_count}</p><p className="mt-1 text-xs text-slate-500">Termasuk transfer antar rekening</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Dibanding bulan lalu</p><p className="mt-3 text-sm text-slate-300">Pemasukan: <span className={snapshot.previous_month.income_change >= 0 ? "text-emerald-300" : "text-rose-300"}>{formatIDR(snapshot.previous_month.income_change)}</span></p><p className="mt-2 text-sm text-slate-300">Pengeluaran: <span className={snapshot.previous_month.expense_change <= 0 ? "text-emerald-300" : "text-rose-300"}>{formatIDR(snapshot.previous_month.expense_change)}</span></p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Kontribusi target tabungan</p><p className="mt-3 text-lg font-semibold text-slate-100">{formatIDR(snapshot.savings_goal_progress.contributions_this_month)}</p><p className="mt-1 text-xs text-slate-500">Saldo seluruh target: {formatIDR(snapshot.savings_goal_progress.total_current_savings)}</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Pencapaian bulan ini</p><div className="mt-3 flex flex-wrap gap-2">{snapshot.achievement_badges.length ? snapshot.achievement_badges.map((badge) => <span key={badge} className="rounded-full border border-amber-300/15 bg-amber-300/[0.06] px-2.5 py-1 text-xs text-amber-100">🏅 {badge}</span>) : <p className="text-sm text-slate-500">Belum ada badge untuk kriteria bulan ini.</p>}</div></article>
      </section>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-medium"><Sparkles size={16} className="text-emerald-300"/> Pesan motivasi</h2><span className="text-[11px] text-slate-500">{wrapped.motivation_source === "gemini" ? "Dibuat Gemini dari ringkasan agregat" : "Pesan bawaan"}</span></div><p className="mt-3 text-sm leading-6 text-slate-300">{wrapped.motivation}</p>{aiAvailable && wrapped.motivation_source !== "gemini" && <button onClick={() => void askGemini()} disabled={askingAi} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-emerald-400/20 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-400/5 disabled:opacity-50"><Sparkles size={14}/>{askingAi ? "Meminta Gemini…" : "Buat pesan motivasi dengan Gemini"}</button>}</section>
      {snapshot.savings_goal_progress.active_goals.length > 0 && <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Pencapaian target tabungan</h2><div className="mt-4 space-y-4">{snapshot.savings_goal_progress.active_goals.map((goal) => <div key={goal.name}><div className="flex justify-between gap-3 text-sm"><span>{goal.name}</span><span className="text-slate-400">{goal.progress_percent.toFixed(0)}%</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${goal.progress_percent}%` }}/></div><p className="mt-1 text-right text-xs text-slate-500">{formatIDR(goal.current_amount)} / {formatIDR(goal.target_amount)}</p></div>)}</div></section>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><p className="text-xs text-slate-500">*Hari terendah membandingkan hari yang memiliki pengeluaran tercatat.</p><div className="flex gap-2"><button onClick={() => void shareImage()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-3 py-2 text-xs font-semibold text-[#07120f]"><Share2 size={14}/> Bagikan gambar ke Telegram</button><button onClick={async () => { try { const file = await createWrappedImage(wrapped); const url = URL.createObjectURL(file); const anchor = document.createElement("a"); anchor.href = url; anchor.download = file.name; anchor.click(); URL.revokeObjectURL(url); } catch (reason) { setActionError(reason instanceof Error ? reason.message : "Gambar tidak dapat dibuat."); } }} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300"><Download size={14}/> Unduh PNG</button></div></div>
    </div>}
  </div>;
}
