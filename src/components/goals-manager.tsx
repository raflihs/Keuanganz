"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Target, Trash2 } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Contribution = { id: string; amount: number; contributed_at: string; note: string | null };
type Goal = { id: string; name: string; target_amount: number; current_amount: number; deadline: string | null; status: string; savings_contributions: Contribution[] };
const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm outline-none focus:border-emerald-400/50";

export function GoalsManager() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/goals"); const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Target tabungan tidak dapat dimuat.");
    setGoals(result.goals);
  }
  useEffect(() => {
    let active = true;
    fetch("/api/goals").then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Target tabungan tidak dapat dimuat.");
      if (active) setGoals(result.goals);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Target tabungan tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const values = Object.fromEntries(new FormData(form));
      const response = await fetch(editing ? `/api/goals/${editing.id}` : "/api/goals", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, deadline: values.deadline || null }),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Target tidak dapat disimpan."); return; }
      form.reset();
      setOpen(false);
      setEditing(null);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Target tidak dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function contribute(goal: Goal) {
    const raw = window.prompt(`Nominal setoran untuk ${goal.name} (IDR):`);
    if (!raw) return;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount <= 0) { setError("Masukkan nominal setoran yang valid."); return; }
    const response = await fetch(`/api/goals/${goal.id}/contributions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount }) });
    const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Setoran tidak dapat dicatat."); return; }
    await refresh();
  }
  async function remove(goal: Goal) {
    if (!window.confirm(`Hapus "${goal.name}" beserta riwayat setorannya?`)) return;
    const response = await fetch(`/api/goals/${goal.id}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Target tidak dapat dihapus."); return; }
    await refresh();
  }

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-1 text-sm text-slate-500">Perencanaan keuangan / Target tabungan</p><h1 className="text-2xl font-semibold">Target tabungan</h1><p className="mt-1 text-sm text-slate-400">Sisihkan sedikit demi sedikit untuk hal yang berarti.</p></div><button onClick={() => { setEditing(null); setOpen(!open); setError(""); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300"><Plus size={17}/> Buat target</button></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {open && <form key={editing?.id ?? "new"} onSubmit={save} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-3">
      <label className="text-sm text-slate-300">Nama target<input required name="name" defaultValue={editing?.name} className={input} placeholder="Dana darurat"/></label><label className="text-sm text-slate-300">Nominal target (IDR)<input required type="number" min="1" step="1" name="target_amount" defaultValue={editing?.target_amount} className={input} placeholder="10000000"/></label><label className="text-sm text-slate-300">Tenggat (opsional)<input type="date" name="deadline" defaultValue={editing?.deadline ?? ""} className={input}/></label>
      <div className="flex justify-end gap-3 sm:col-span-3"><button type="button" onClick={() => { setOpen(false); setEditing(null); setError(""); }} className="px-3 py-2 text-sm text-slate-400">Batal</button><button disabled={busy} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : editing ? "Simpan perubahan" : "Simpan target"}</button></div>
    </form>}
    {goals.length ? <section className="grid gap-4 lg:grid-cols-2">{goals.map((goal) => {
      const percent = Math.min(goal.current_amount / goal.target_amount * 100, 100);
      return <article key={goal.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-lg bg-emerald-400/10 text-emerald-300"><Target size={19}/></span><div><h2 className="font-medium">{goal.name}</h2><p className="mt-1 text-xs text-slate-500">{goal.status === "completed" ? "Tercapai" : goal.status === "paused" ? "Dijeda" : "Aktif"}{goal.deadline ? ` · Tenggat ${goal.deadline}` : ""}</p></div></div><div className="flex items-center gap-2"><button onClick={() => contribute(goal)} className="rounded-lg border border-emerald-400/20 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-400/10">Tambah dana</button><button aria-label={`Ubah ${goal.name}`} title="Ubah target" onClick={() => { setEditing(goal); setOpen(true); setError(""); }} className="rounded-md p-2 text-slate-500 hover:bg-emerald-400/10 hover:text-emerald-300"><Pencil size={14}/></button><button aria-label={`Hapus ${goal.name}`} onClick={() => remove(goal)} className="rounded-md p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={14}/></button></div></div>
        <div className="mt-6 flex items-end justify-between"><p className="text-xl font-semibold">{formatIDR(goal.current_amount)}<span className="ml-1 text-xs font-normal text-slate-500">terkumpul</span></p><p className="text-sm text-slate-400">{formatIDR(goal.target_amount)}</p></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${percent}%` }}/></div>
        <div className="mt-2 flex justify-between text-xs text-slate-500"><span>{percent.toFixed(0)}% tercapai</span><span>Sisa {formatIDR(Math.max(0, goal.target_amount - goal.current_amount))}</span></div>
        {goal.savings_contributions?.length > 0 && <div className="mt-5 border-t border-white/[0.06] pt-3"><p className="mb-2 text-xs font-medium text-slate-400">Setoran terbaru</p>{goal.savings_contributions.slice(0, 3).map((contribution) => <p key={contribution.id} className="flex justify-between py-1 text-xs text-slate-500"><span>{contribution.note || new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(contribution.contributed_at))}</span><span className="text-emerald-300">+{formatIDR(contribution.amount)}</span></p>)}</div>}
      </article>;
    })}</section> : <div className="rounded-xl border border-dashed border-white/10 py-16 text-center"><Target className="mx-auto text-slate-600" size={25}/><p className="mt-3 text-sm text-slate-300">Belum ada target tabungan</p><p className="mt-1 text-xs text-slate-500">Buat target dan catat setiap setorannya.</p></div>}
  </div>;
}
