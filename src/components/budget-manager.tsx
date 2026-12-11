"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Budget = { id: string; name: string; amount: number; spent: number; category_id: string | null; category: { name: string } | null; period_start: string; period_end: string };
type Category = { id: string; name: string };
const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm outline-none focus:border-emerald-400/50";

export function BudgetManager() {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const [budgetResponse, transactionResponse] = await Promise.all([fetch("/api/budgets"), fetch("/api/transactions")]);
    const budgetData = await budgetResponse.json();
    const transactionData = await transactionResponse.json();
    if (!budgetResponse.ok) throw new Error(budgetData.error ?? "Anggaran tidak dapat dimuat.");
    setBudgets(budgetData.budgets);
    setCategories((transactionData.categories ?? []).filter((category: { type: string }) => category.type === "expense"));
  }
  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/budgets"), fetch("/api/transactions")]).then(async ([budgetResponse, transactionResponse]) => {
      const budgetData = await budgetResponse.json(); const transactionData = await transactionResponse.json();
      if (!budgetResponse.ok) throw new Error(budgetData.error ?? "Anggaran tidak dapat dimuat.");
      if (active) {
        setBudgets(budgetData.budgets);
        setCategories((transactionData.categories ?? []).filter((category: { type: string }) => category.type === "expense"));
      }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Anggaran tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    const response = await fetch("/api/budgets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, category_id: body.category_id || null }) });
    const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Anggaran tidak dapat disimpan."); return; }
    form.reset(); setOpen(false); await refresh();
  }
  async function remove(id: string) {
    if (!window.confirm("Hapus anggaran ini?")) return;
    const response = await fetch(`/api/budgets/${id}`, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Anggaran tidak dapat dihapus."); return; }
    await refresh();
  }

  const now = new Date();
  const startOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-1 text-sm text-slate-500">Perencanaan keuangan / Anggaran</p><h1 className="text-2xl font-semibold">Anggaran bulanan</h1><p className="mt-1 text-sm text-slate-400">Atur pengeluaran Anda berdasarkan kategori.</p></div><button onClick={() => setOpen(!open)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300"><Plus size={17}/> Buat anggaran</button></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {open && <form onSubmit={create} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2">
      <label className="text-sm text-slate-300">Nama anggaran<input required name="name" className={input} placeholder="Contoh: Makan bulanan"/></label>
      <label className="text-sm text-slate-300">Batas anggaran (IDR)<input required type="number" min="1" name="amount" className={input} placeholder="1500000"/></label>
      <label className="text-sm text-slate-300">Kategori<select name="category_id" className={input}><option value="">Semua pengeluaran</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-sm text-slate-300">Mulai<input required type="date" name="period_start" defaultValue={startOfMonth} className={input}/></label><label className="text-sm text-slate-300">Sampai<input required type="date" name="period_end" defaultValue={endDate} className={input}/></label></div>
      <div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-sm text-slate-400">Batal</button><button className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f]">Simpan anggaran</button></div>
    </form>}
    {budgets.length ? <div className="grid gap-4 lg:grid-cols-2">{budgets.map((budget) => {
      const percent = budget.amount > 0 ? Math.min((budget.spent / budget.amount) * 100, 100) : 0;
      const over = budget.spent >= budget.amount;
      const alert = percent >= 100 ? "Batas anggaran tercapai" : percent >= 80 ? "80% anggaran telah digunakan" : "";
      return <article key={budget.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between"><div><h2 className="font-medium">{budget.name}</h2><p className="mt-1 text-xs text-slate-500">{budget.category?.name ?? "Semua kategori"} · {budget.period_start} – {budget.period_end}</p></div><div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs ${over ? "bg-rose-400/10 text-rose-300" : percent >= 80 ? "bg-amber-400/10 text-amber-300" : "bg-emerald-400/10 text-emerald-300"}`}>{Math.round(percent)}%</span><button aria-label={`Hapus ${budget.name}`} onClick={() => remove(budget.id)} className="rounded-md p-1.5 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={14}/></button></div></div>
        <div className="mt-6 flex items-end justify-between"><div><p className="text-xs text-slate-500">Terpakai</p><p className="mt-1 text-xl font-semibold">{formatIDR(budget.spent)}</p></div><div className="text-right"><p className="text-xs text-slate-500">Batas</p><p className="mt-1 text-sm text-slate-300">{formatIDR(budget.amount)}</p></div></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full rounded-full transition-all ${over ? "bg-rose-400" : percent >= 80 ? "bg-amber-300" : "bg-emerald-400"}`} style={{ width: `${percent}%` }}/></div>
        <p className={`mt-2 text-xs ${alert ? (over ? "text-rose-300" : "text-amber-300") : "text-slate-500"}`}>{alert || `Sisa ${formatIDR(Math.max(0, budget.amount - budget.spent))}`}</p>
      </article>;
    })}</div> : <div className="rounded-xl border border-dashed border-white/10 py-16 text-center"><p className="text-sm text-slate-300">Belum ada anggaran</p><p className="mt-1 text-xs text-slate-500">Tambahkan batas bulanan untuk memantau pengeluaran.</p></div>}
  </div>;
}
