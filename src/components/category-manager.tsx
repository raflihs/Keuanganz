"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { CategoryRulesManager } from "@/components/category-rules-manager";

type Category = { id: string; name: string; type: "income" | "expense"; is_default: boolean };
export function CategoryManager() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  async function refresh() {
    const response = await fetch("/api/categories"); const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Kategori tidak dapat dimuat.");
    setCategories(data.categories);
  }
  useEffect(() => {
    let active = true;
    fetch("/api/categories").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Kategori tidak dapat dimuat.");
      if (active) setCategories(data.categories);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Kategori tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  async function add(type: "income" | "expense") {
    const name = window.prompt(`Nama kategori ${type === "income" ? "pemasukan" : "pengeluaran"} baru:`);
    if (!name?.trim()) return;
    const response = await fetch("/api/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, type }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Kategori tidak dapat dibuat."); return; }
    await refresh();
  }
  async function remove(id: string) {
    if (!window.confirm("Hapus kategori khusus ini?")) return;
    const response = await fetch(`/api/categories/${id}`, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Kategori sedang digunakan dan tidak dapat dihapus."); return; }
    await refresh();
  }
  async function edit(category: Category) {
    const name = window.prompt("Nama kategori:", category.name);
    if (!name?.trim() || name.trim() === category.name) return;
    const response = await fetch(`/api/categories/${category.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, type: category.type }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error ?? "Kategori tidak dapat diperbarui."); return; }
    await refresh();
  }
  return <div className="space-y-6">
    <div><p className="mb-1 text-sm text-slate-500">Ringkasan / Kategori</p><h1 className="text-2xl font-semibold">Kategori</h1><p className="mt-1 text-sm text-slate-400">Kelompokkan pemasukan dan pengeluaran dengan label Anda.</p></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <section className="grid gap-5 lg:grid-cols-2">{(["income", "expense"] as const).map((type) => <article key={type} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><div className="flex items-center justify-between"><div><h2 className="font-medium">{type === "income" ? "Kategori pemasukan" : "Kategori pengeluaran"}</h2><p className="mt-1 text-xs text-slate-500">{categories.filter((item) => item.type === type).length} kategori</p></div><button onClick={() => add(type)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><Plus size={14}/> Tambah</button></div><div className="mt-4 divide-y divide-white/[0.05]">{categories.filter((item) => item.type === type).map((item) => <div key={item.id} className="flex items-center justify-between py-3"><span className="flex items-center gap-2 text-sm text-slate-300"><Tag size={14} className={type === "income" ? "text-emerald-300" : "text-rose-300"}/>{item.name}{item.is_default && <span className="text-[10px] text-slate-600">BAWAAN</span>}</span>{!item.is_default && <span className="flex"><button aria-label={`Ubah ${item.name}`} onClick={() => edit(item)} className="rounded-md p-1.5 text-slate-500 hover:bg-emerald-400/10 hover:text-emerald-300"><Pencil size={14}/></button><button aria-label={`Hapus ${item.name}`} onClick={() => remove(item.id)} className="rounded-md p-1.5 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={14}/></button></span>}</div>)}</div></article>)}</section>
    <CategoryRulesManager/>
  </div>;
}
