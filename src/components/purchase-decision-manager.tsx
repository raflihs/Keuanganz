"use client";

import { useEffect, useState } from "react";
import { CircleDollarSign, Clock3, Sparkles } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Goal = { id: string; name: string; target_amount: number; current_amount: number; monthly_contribution_average: number };
type Decision = {
  item_name: string;
  price: number;
  current_balance: number;
  balance_after_purchase: number;
  balance_after_waiting_30_days: number;
  balance_before_purchase_in_30_days: number;
  estimated_recovery_days: number | null;
  intent: "need" | "want";
  goal: {
    name: string;
    current_amount: number;
    target_amount: number;
    remaining_amount: number;
    estimated_delay_days_if_purchase_amount_would_otherwise_be_saved: number | null;
    note: string;
  } | null;
  disclaimer: string;
};

const fieldClass = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400/50";

export function PurchaseDecisionManager() {
  const [balance, setBalance] = useState("");
  const [actualBalance, setActualBalance] = useState(0);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [itemName, setItemName] = useState("");
  const [price, setPrice] = useState("");
  const [intent, setIntent] = useState<"need" | "want">("want");
  const [goalId, setGoalId] = useState("");
  const [includeAi, setIncludeAi] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [aiWarning, setAiWarning] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/purchase-decision").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Data simulasi tidak dapat dimuat.");
      if (!active) return;
      setActualBalance(Number(data.balance));
      setBalance(String(data.balance));
      setGoals(data.goals ?? []);
      if (data.goals?.length === 1) setGoalId(data.goals[0].id);
      setAiAvailable(Boolean(data.ai_available));
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Data simulasi tidak dapat dimuat.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function simulate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setAiWarning(""); setAiAnalysis(""); setDecision(null);
    try {
      const response = await fetch("/api/purchase-decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_name: itemName,
          price: Number(price),
          current_balance: Number(balance),
          intent,
          goal_id: goalId || null,
          include_ai: includeAi,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Simulasi pembelian tidak dapat dihitung.");
      setDecision(data.decision);
      setAiAnalysis(data.ai_analysis ?? "");
      setAiWarning(data.ai_warning ?? "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Simulasi pembelian tidak dapat dihitung.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-6">
    <div><p className="mb-1 text-sm text-slate-500">Perencanaan / Keputusan pembelian</p><h1 className="text-2xl font-semibold">Purchase Decision Assistant</h1><p className="mt-1 max-w-2xl text-sm text-slate-400">Bandingkan dampak membeli sekarang dengan menunggu 30 hari. Semua hasil bersifat simulasi dan tidak mengubah transaksi atau target Anda.</p></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <form onSubmit={simulate} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2 sm:p-6">
      <label className="text-sm text-slate-300 sm:col-span-2">Nama barang<input required maxLength={120} value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder="Contoh: headphone baru" className={fieldClass}/></label>
      <label className="text-sm text-slate-300">Harga (IDR)<input required type="number" min="1" step="1" value={price} onChange={(event) => setPrice(event.target.value)} className={fieldClass}/></label>
      <label className="text-sm text-slate-300">Saldo saat ini (IDR)<input required type="number" min="0" step="1" value={balance} onChange={(event) => setBalance(event.target.value)} className={fieldClass}/><span className="mt-1 block text-[11px] text-slate-500">Saldo aktual seluruh rekening: {loading ? "memuat…" : formatIDR(actualBalance)} · dapat disesuaikan untuk simulasi.</span></label>
      <label className="text-sm text-slate-300">Jenis pembelian<select value={intent} onChange={(event) => setIntent(event.target.value as "need" | "want")} className={fieldClass}><option value="need">Kebutuhan</option><option value="want">Keinginan</option></select></label>
      <label className="text-sm text-slate-300">Target tabungan terkait<select value={goalId} onChange={(event) => setGoalId(event.target.value)} className={fieldClass}><option value="">Tidak dipilih</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name} · {formatIDR(goal.current_amount)} / {formatIDR(goal.target_amount)}</option>)}</select></label>
      <label className="flex items-start gap-2 text-xs text-slate-400 sm:col-span-2"><input type="checkbox" checked={includeAi} onChange={(event) => setIncludeAi(event.target.checked)} disabled={!aiAvailable} className="mt-0.5 size-4 accent-emerald-400"/><span>Minta analisis singkat Gemini (opsional; menggunakan kuota AI dan hanya mengirim ringkasan pembelian ini).{!aiAvailable && <span className="block text-slate-600">GEMINI_API_KEY belum dikonfigurasi.</span>}</span></label>
      <div className="sm:col-span-2"><button disabled={busy || loading} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50"><CircleDollarSign size={16}/>{busy ? "Menghitung…" : "Simulasikan keputusan"}</button></div>
    </form>

    {decision && <section className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Saldo setelah membeli sekarang</p><p className={`mt-3 text-xl font-semibold ${decision.balance_after_purchase < 0 ? "text-rose-300" : "text-slate-100"}`}>{formatIDR(decision.balance_after_purchase)}</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Saldo 30 hari lagi sebelum membeli</p><p className="mt-3 text-xl font-semibold text-slate-100">{formatIDR(decision.balance_before_purchase_in_30_days)}</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-xs text-slate-500">Saldo jika membeli setelah menunggu 30 hari</p><p className={`mt-3 text-xl font-semibold ${decision.balance_after_waiting_30_days < 0 ? "text-rose-300" : "text-slate-100"}`}>{formatIDR(decision.balance_after_waiting_30_days)}</p></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="flex items-center gap-1.5 text-xs text-slate-500"><Clock3 size={13}/> Estimasi pemulihan saldo</p><p className="mt-3 text-xl font-semibold text-slate-100">{decision.estimated_recovery_days === null ? "Belum dapat dihitung" : `${decision.estimated_recovery_days} hari`}</p><p className="mt-1 text-[11px] text-slate-500">Berdasarkan rata-rata arus kas historis 90 hari.</p></article>
      </div>
      {decision.goal && <article className="rounded-xl border border-violet-400/15 bg-violet-400/[0.04] p-5"><h2 className="font-medium text-violet-100">Dampak terhadap {decision.goal.name}</h2><p className="mt-2 text-sm text-slate-300">Saldo target tetap {formatIDR(decision.goal.current_amount)} dari {formatIDR(decision.goal.target_amount)}; simulasi tidak mengubah saldo tabungan.</p><p className="mt-1 text-xs text-slate-400">{decision.goal.estimated_delay_days_if_purchase_amount_would_otherwise_be_saved === null ? "Waktu dampak target belum dapat dihitung karena belum ada rata-rata kontribusi historis." : `Jika harga barang ini seharusnya disetor ke target, estimasi penundaan progresnya ${decision.goal.estimated_delay_days_if_purchase_amount_would_otherwise_be_saved} hari pada rata-rata setoran terakhir.`}</p></article>}
      {!decision.goal && goals.length > 0 && <p className="rounded-lg border border-violet-400/15 bg-violet-400/[0.04] p-4 text-sm text-slate-300">Pilih target tabungan di atas untuk memperkirakan dampaknya. Tidak ada saldo target yang diubah oleh simulasi.</p>}
      {aiAnalysis && <article className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.04] p-5"><h2 className="flex items-center gap-2 font-medium text-emerald-200"><Sparkles size={16}/> Analisis Gemini</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-300">{aiAnalysis}</p></article>}
      {aiWarning && <p role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">{aiWarning}</p>}
      <p className="text-xs text-slate-500">{decision.disclaimer} Arus kas masa depan bisa berubah; angka bukan jaminan.</p>
    </section>}
  </div>;
}
