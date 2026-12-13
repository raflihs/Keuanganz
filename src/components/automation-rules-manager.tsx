"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type Rule = {
  id: string;
  name: string;
  rule_type: "income_to_savings" | "low_account_balance";
  category_id: string | null;
  goal_id: string | null;
  account_id: string | null;
  percentage: number | null;
  threshold_amount: number | null;
  is_active: boolean;
};
type Options = {
  categories: { id: string; name: string }[];
  goals: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
};
const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400/50";

export function AutomationRulesManager() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [options, setOptions] = useState<Options>({ categories: [], goals: [], accounts: [] });
  const [ruleType, setRuleType] = useState<Rule["rule_type"]>("income_to_savings");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [goalId, setGoalId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [percentage, setPercentage] = useState("20");
  const [threshold, setThreshold] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch("/api/automation-rules");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Aturan otomatis tidak dapat dimuat.");
    setRules(data.rules ?? []);
    setOptions({ categories: data.categories ?? [], goals: data.goals ?? [], accounts: data.accounts ?? [] });
  }

  useEffect(() => {
    let active = true;
    fetch("/api/automation-rules").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aturan otomatis tidak dapat dimuat.");
      if (active) {
        setRules(data.rules ?? []);
        setOptions({ categories: data.categories ?? [], goals: data.goals ?? [], accounts: data.accounts ?? [] });
      }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Aturan otomatis tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = ruleType === "income_to_savings"
      ? { name: name.trim(), rule_type: ruleType, category_id: categoryId, goal_id: goalId, percentage: Number(percentage) }
      : { name: name.trim(), rule_type: ruleType, account_id: accountId, threshold_amount: Number(threshold) };
    try {
      const response = await fetch("/api/automation-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aturan otomatis tidak dapat dibuat.");
      setName("");
      setThreshold("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aturan otomatis tidak dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(rule: Rule) {
    setError("");
    try {
      const response = await fetch(`/api/automation-rules/${rule.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_active: !rule.is_active }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aturan tidak dapat diperbarui.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aturan tidak dapat diperbarui.");
    }
  }

  async function remove(rule: Rule) {
    if (!window.confirm(`Hapus aturan "${rule.name}"?`)) return;
    setError("");
    try {
      const response = await fetch(`/api/automation-rules/${rule.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aturan tidak dapat dihapus.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aturan tidak dapat dihapus.");
    }
  }

  const displayRule = (rule: Rule) => {
    if (rule.rule_type === "income_to_savings") {
      const category = options.categories.find((item) => item.id === rule.category_id)?.name ?? "Kategori pemasukan";
      const goal = options.goals.find((item) => item.id === rule.goal_id)?.name ?? "Target tabungan";
      return `${rule.percentage}% pemasukan ${category} dialokasikan ke ${goal}`;
    }
    const account = options.accounts.find((item) => item.id === rule.account_id)?.name ?? "Rekening";
    return `Peringatan saat saldo ${account} di bawah ${formatIDR(Number(rule.threshold_amount))}`;
  };

  return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
    <h2 className="font-medium">Aturan otomatis</h2>
    <p className="mt-1 text-xs text-slate-500">Atur alokasi pemasukan ke target atau peringatan saldo rendah. Jadwal transaksi dan peringatan anggaran memiliki pengaturannya sendiri.</p>
    {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <form onSubmit={create} className="mt-4 grid gap-3 rounded-lg border border-white/[0.05] p-4 sm:grid-cols-2">
      <label className="text-xs text-slate-400 sm:col-span-2">Nama aturan<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className={input} placeholder="Contoh: Sisihkan sebagian gaji"/></label>
      <label className="text-xs text-slate-400 sm:col-span-2">Kondisi<select value={ruleType} onChange={(event) => setRuleType(event.target.value as Rule["rule_type"])} className={input}><option value="income_to_savings">Pemasukan kategori tertentu masuk → alokasikan ke target</option><option value="low_account_balance">Saldo rekening di bawah batas → beri peringatan</option></select></label>
      {ruleType === "income_to_savings" ? <>
        <label className="text-xs text-slate-400">Kategori pemasukan<select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={input}><option value="">Pilih kategori</option>{options.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs text-slate-400">Target tabungan<select required value={goalId} onChange={(event) => setGoalId(event.target.value)} className={input}><option value="">Pilih target</option>{options.goals.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs text-slate-400 sm:col-span-2">Persentase pemasukan<input required type="number" min="0.01" max="100" step="0.01" value={percentage} onChange={(event) => setPercentage(event.target.value)} className={input}/></label>
        <p className="text-[11px] leading-5 text-amber-200/80 sm:col-span-2">Alokasi dicatat sebagai setoran target virtual. Sistem tidak memindahkan uang pada rekening bank nyata.</p>
      </> : <>
        <label className="text-xs text-slate-400">Rekening<select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className={input}><option value="">Pilih rekening</option>{options.accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs text-slate-400">Batas saldo (IDR)<input required type="number" min="1" step="1" value={threshold} onChange={(event) => setThreshold(event.target.value)} className={input}/></label>
        <p className="text-[11px] text-slate-500 sm:col-span-2">Pengecekan dan notifikasi dilakukan oleh cron harian pukul 20.00 WIB.</p>
      </>}
      <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50 sm:col-span-2"><Plus size={15}/>{busy ? "Menyimpan…" : "Tambah aturan"}</button>
    </form>
    {rules.length ? <div className="mt-4 divide-y divide-white/[0.05]">{rules.map((rule) => <div key={rule.id} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"><div><p className="text-sm text-slate-300">{rule.name}</p><p className="mt-1 text-xs text-slate-500">{displayRule(rule)}</p></div><div className="flex gap-2"><button onClick={() => void toggle(rule)} className={`rounded-full px-3 py-1.5 text-xs ${rule.is_active ? "bg-emerald-400/10 text-emerald-300" : "bg-white/5 text-slate-500"}`}>{rule.is_active ? "Aktif" : "Dijeda"}</button><button aria-label={`Hapus aturan ${rule.name}`} onClick={() => void remove(rule)} className="rounded-lg p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={14}/></button></div></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Belum ada aturan otomatis.</p>}
  </section>;
}
