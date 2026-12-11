"use client";

import { useEffect, useState } from "react";
import { Plus, Repeat2 } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Recurring = { id: string; type: string; amount: number; description: string; frequency: string; next_occurrence: string; is_active: boolean; category: { name: string } | null; account: { name: string } | null };
type Options = { accounts: { id: string; name: string }[]; categories: { id: string; name: string; type: string }[] };
const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm outline-none focus:border-emerald-400/50";

export function RecurringManager() {
  const [items, setItems] = useState<Recurring[]>([]);
  const [options, setOptions] = useState<Options>({ accounts: [], categories: [] });
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("expense");
  async function refresh() {
    const response = await fetch("/api/recurring"); const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Transaksi berulang tidak dapat dimuat.");
    setItems(data.recurring); setOptions({ accounts: data.accounts, categories: data.categories });
  }
  useEffect(() => {
    let active = true;
    fetch("/api/recurring").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Transaksi berulang tidak dapat dimuat.");
      if (active) {
        setItems(data.recurring);
        setOptions({ accounts: data.accounts, categories: data.categories });
      }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Transaksi berulang tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const response = await fetch("/api/recurring", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, category_id: values.category_id || null }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Jadwal tidak dapat disimpan."); return; }
    setOpen(false); form.reset(); await refresh();
  }
  async function toggle(item: Recurring) {
    const response = await fetch(`/api/recurring/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_active: !item.is_active }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Jadwal tidak dapat diperbarui."); return; }
    await refresh();
  }
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-1 text-sm text-slate-500">Perencanaan keuangan / Transaksi berulang</p><h1 className="text-2xl font-semibold">Transaksi berulang</h1><p className="mt-1 text-sm text-slate-400">Jadwalkan pemasukan dan pengeluaran rutin.</p></div><button onClick={() => setOpen(!open)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300"><Plus size={17}/> Tambah jadwal</button></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <p className="rounded-lg border border-sky-400/15 bg-sky-400/[0.04] p-3 text-xs text-sky-200">Transaksi terjadwal dibuat otomatis setiap hari oleh Vercel Cron. Atur <code>CRON_SECRET</code> di pengaturan deployment.</p>
    {open && <form onSubmit={create} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2">
      <label className="text-sm text-slate-300">Jenis<select name="type" value={type} onChange={(event) => setType(event.target.value)} className={input}><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option></select></label>
      <label className="text-sm text-slate-300">Nominal (IDR)<input required type="number" min="1" name="amount" className={input}/></label>
      <label className="text-sm text-slate-300">Keterangan<input required name="description" className={input}/></label>
      <label className="text-sm text-slate-300">Rekening<select required name="account_id" className={input}><option value="">Pilih rekening</option>{options.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      <label className="text-sm text-slate-300">Kategori<select name="category_id" className={input}><option value="">Tanpa kategori</option>{options.categories.filter((category) => category.type === type).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="text-sm text-slate-300">Frekuensi<select name="frequency" className={input}><option value="monthly">Bulanan</option><option value="weekly">Mingguan</option><option value="yearly">Tahunan</option></select></label>
      <label className="text-sm text-slate-300 sm:col-span-2">Tanggal pertama<input required type="date" name="next_occurrence" defaultValue={new Date().toISOString().slice(0, 10)} className={input}/></label>
      <div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-sm text-slate-400">Batal</button><button className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f]">Simpan jadwal</button></div>
    </form>}
    {items.length ? <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">{items.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.05] p-4 last:border-0"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-violet-400/10 text-violet-300"><Repeat2 size={17}/></span><div><p className="text-sm font-medium">{item.description}</p><p className="mt-1 text-xs text-slate-500">{item.frequency === "monthly" ? "Bulanan" : item.frequency === "weekly" ? "Mingguan" : "Tahunan"} · berikutnya {item.next_occurrence} · {item.account?.name ?? "Rekening"}{item.category?.name ? ` · ${item.category.name}` : ""}</p></div></div><div className="flex items-center gap-4"><span className={`text-sm font-medium ${item.type === "income" ? "text-emerald-300" : "text-slate-200"}`}>{formatIDR(item.amount)}</span><button onClick={() => toggle(item)} className={`rounded-full px-3 py-1.5 text-xs ${item.is_active ? "bg-emerald-400/10 text-emerald-300" : "bg-white/5 text-slate-500"}`}>{item.is_active ? "Aktif" : "Dijeda"}</button></div></div>)}</div> : <div className="rounded-xl border border-dashed border-white/10 py-16 text-center"><Repeat2 className="mx-auto text-slate-600" size={25}/><p className="mt-3 text-sm text-slate-300">Belum ada transaksi berulang</p><p className="mt-1 text-xs text-slate-500">Jadwalkan sewa, langganan, gaji, atau tabungan rutin.</p></div>}
  </div>;
}
