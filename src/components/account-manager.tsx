"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Account = { id: string; name: string; type: string; initial_balance: number; balance: number; color: string };
const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm outline-none focus:border-emerald-400/50";
const accountTypes: Record<string, string> = { cash: "Tunai", bank: "Rekening bank", ewallet: "Dompet digital", custom: "Khusus" };

export function AccountManager() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/accounts");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Rekening tidak dapat dimuat.");
    setAccounts(result.accounts);
  }
  useEffect(() => {
    let active = true;
    fetch("/api/accounts").then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Rekening tidak dapat dimuat.");
      if (active) setAccounts(result.accounts);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Rekening tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const formData = new FormData(event.currentTarget);
    const response = await fetch(editing ? `/api/accounts/${editing.id}` : "/api/accounts", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(formData)) });
    const result = await response.json();
    setBusy(false);
    if (!response.ok) { setError(result.error ?? "Rekening tidak dapat disimpan."); return; }
    event.currentTarget.reset();
    setOpen(false);
    setEditing(null);
    await refresh();
  }

  async function remove(id: string) {
    if (!window.confirm("Hapus rekening ini? Rekening yang memiliki transaksi tidak dapat dihapus.")) return;
    const response = await fetch(`/api/accounts/${id}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Rekening tidak dapat dihapus."); return; }
    await refresh();
  }

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-1 text-sm text-slate-500">Ringkasan / Rekening</p><h1 className="text-2xl font-semibold">Rekening</h1><p className="mt-1 text-sm text-slate-400">Pantau saldo tunai, rekening bank, dan dompet digital Anda.</p></div><button onClick={() => { setEditing(null); setOpen(!open); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300"><Plus size={17}/> Tambah rekening</button></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {open && <form key={editing?.id ?? "new"} onSubmit={create} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2">
      <label className="text-sm text-slate-300">Nama rekening<input required name="name" defaultValue={editing?.name} className={input} placeholder="Contoh: BCA Utama"/></label>
      <label className="text-sm text-slate-300">Jenis rekening<select name="type" defaultValue={editing?.type ?? "cash"} className={input}><option value="cash">Tunai</option><option value="bank">Rekening bank</option><option value="ewallet">Dompet digital</option><option value="custom">Khusus</option></select></label>
      <label className="text-sm text-slate-300">Saldo awal (IDR)<input required type="number" min="0" step="1" name="initial_balance" defaultValue={editing?.initial_balance ?? 0} className={input}/></label>
      <label className="text-sm text-slate-300">Warna<input type="color" name="color" defaultValue={editing?.color ?? "#31d6a0"} className={`${input} h-10 p-1`}/></label>
      <div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={() => { setOpen(false); setEditing(null); }} className="px-3 py-2 text-sm text-slate-400">Batal</button><button disabled={busy} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : editing ? "Simpan perubahan" : "Simpan rekening"}</button></div>
    </form>}
    {accounts.length ? <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{accounts.map((account) => <article key={account.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between"><span className="grid size-10 place-items-center rounded-lg bg-white/[0.04]" style={{ color: account.color }}><Wallet size={19}/></span><div className="flex"><button aria-label={`Ubah ${account.name}`} onClick={() => { setEditing(account); setOpen(true); }} className="rounded-md p-2 text-slate-500 hover:bg-emerald-400/10 hover:text-emerald-300"><Pencil size={14}/></button><button aria-label={`Hapus ${account.name}`} onClick={() => remove(account.id)} className="rounded-md p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={15}/></button></div></div>
      <p className="mt-5 text-sm text-slate-400">{account.name}</p><p className="mt-1 text-2xl font-semibold">{formatIDR(account.balance)}</p><p className="mt-2 text-xs text-slate-500">{accountTypes[account.type] ?? "Rekening khusus"} · Saldo awal {formatIDR(account.initial_balance)}</p>
    </article>)}</section> : <div className="rounded-xl border border-dashed border-white/10 py-16 text-center"><Wallet className="mx-auto text-slate-600" size={25}/><p className="mt-3 text-sm text-slate-300">Belum ada rekening</p><p className="mt-1 text-xs text-slate-500">Tambahkan rekening untuk mulai mencatat transaksi.</p></div>}
  </div>;
}
