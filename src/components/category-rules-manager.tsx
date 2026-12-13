"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

type Category = { id: string; name: string; type: "income" | "expense" };
type Rule = { id: string; normalized_pattern: string; category_id: string; source: "user" | "learned"; category: { name: string; type: string } | null };

export function CategoryRulesManager() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [pattern, setPattern] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch("/api/category-rules");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Aturan kategori tidak dapat dimuat.");
    setCategories(data.categories);
    setRules(data.rules);
    if (!categoryId && data.categories.length) setCategoryId(data.categories[0].id);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/category-rules").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aturan kategori tidak dapat dimuat.");
      if (!active) return;
      setCategories(data.categories);
      setRules(data.rules);
      setCategoryId(data.categories[0]?.id ?? "");
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Aturan kategori tidak dapat dimuat.");
    });
    return () => { active = false; };
  }, []);

  async function addRule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/category-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pattern, category_id: categoryId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Aturan tidak dapat disimpan.");
      setPattern("");
      setNotice("Aturan kategori berhasil disimpan.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aturan tidak dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function removeRule(id: string) {
    const response = await fetch(`/api/category-rules/${id}`, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Aturan tidak dapat dihapus."); return; }
    setRules((current) => current.filter((rule) => rule.id !== id));
  }

  return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
    <div><h2 className="font-medium">Aturan kategorisasi otomatis</h2><p className="mt-1 text-xs leading-5 text-slate-500">Contoh: Netflix → Hiburan. Koreksi kategori pada transaksi juga dipelajari untuk nama merchant tersebut. Aturan berlaku hanya pada akun Anda.</p></div>
    {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {notice && <p role="status" className="mt-3 text-sm text-emerald-300">{notice}</p>}
    <form onSubmit={addRule} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <label className="text-xs text-slate-400">Nama merchant atau pola<input value={pattern} onChange={(event) => setPattern(event.target.value)} maxLength={100} required placeholder="Contoh: Kopi Kenangan" className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200"/></label>
      <label className="text-xs text-slate-400">Kategori tujuan<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200">{categories.map((category) => <option key={category.id} value={category.id}>{category.name} · {category.type === "income" ? "Pemasukan" : "Pengeluaran"}</option>)}</select></label>
      <button disabled={busy || !categoryId} className="mt-auto inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50"><Plus size={15}/>{busy ? "Menyimpan…" : "Tambah aturan"}</button>
    </form>
    {rules.length > 0 && <div className="mt-4 divide-y divide-white/[0.05]">{rules.map((rule) => <div key={rule.id} className="flex items-center justify-between gap-3 py-3"><p className="text-sm text-slate-300"><span className="font-medium">{rule.normalized_pattern}</span><span className="mx-2 text-slate-600">→</span>{rule.category?.name ?? "Kategori"}<span className="ml-2 text-[10px] uppercase text-slate-500">{rule.source === "learned" ? "dipelajari" : "aturan Anda"}</span></p><button aria-label={`Hapus aturan ${rule.normalized_pattern}`} onClick={() => void removeRule(rule.id)} className="rounded-md p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={14}/></button></div>)}</div>}
    {!rules.length && <p className="mt-4 text-sm text-slate-500">Belum ada aturan khusus. Anda bisa membuat aturan di atas atau mengoreksi kategori transaksi.</p>}
  </section>;
}
