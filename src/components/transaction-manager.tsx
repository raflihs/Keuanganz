"use client";

import { useCallback, useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import { Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { transactionSchema, type TransactionInput } from "@/lib/schemas";
import { formatIDR } from "@/lib/finance";
import { parseNaturalTransaction } from "@/lib/natural-transaction";
import { extractReceiptTotal } from "@/lib/receipt-total";

type Account = { id: string; name: string };
type Category = { id: string; name: string; type: string };
type Transaction = { id: string; type: "income" | "expense" | "transfer"; amount: number; description: string; occurred_at: string; status: "active" | "void"; account_id: string; category_id: string | null; transfer_account_id: string | null; payment_method: string | null; notes: string | null; receipt_url: string | null; category: { name: string } | null; account: { name: string } | null; tags?: { tag: { name: string } | null }[] };
type Payload = { transactions: Transaction[]; accounts: Account[]; categories: Category[]; count: number; pageSize: number };

const fieldClass = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400/50";
const transactionTypes = { income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer" } as const;
function jakartaDateTimeValue(value: string) {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

export function TransactionManager() {
  const searchParams = useSearchParams();
  const [payload, setPayload] = useState<Payload>({ transactions: [], accounts: [], categories: [], count: 0, pageSize: 20 });
  const [open, setOpen] = useState(searchParams.get("new") === "1");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [query, setQuery] = useState("");
  const [quickEntryText, setQuickEntryText] = useState("");
  const [quickEntryError, setQuickEntryError] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [accountFilter, setAccountFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tagsInput, setTagsInput] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptOcrBusy, setReceiptOcrBusy] = useState(false);
  const [receiptOcrProgress, setReceiptOcrProgress] = useState<number | null>(null);
  const [receiptOcrSuggestion, setReceiptOcrSuggestion] = useState<number | null>(null);
  const [receiptOcrError, setReceiptOcrError] = useState("");
  const [editingReceiptUrl, setEditingReceiptUrl] = useState<string | null>(null);
  const [categorySuggestion, setCategorySuggestion] = useState<{ id: string; name: string; source: string; confidence: number; description: string; type: string } | null>(null);
  const [categorySuggestionError, setCategorySuggestionError] = useState<{ description: string; type: string; message: string } | null>(null);
  const form = useForm<import("zod").input<typeof transactionSchema>, unknown, TransactionInput>({
    resolver: zodResolver(transactionSchema),
    defaultValues: { type: "expense", amount: 0, account_id: "", category_id: null, transfer_account_id: null, occurred_at: new Date().toISOString(), description: "", payment_method: "", notes: "" },
  });
  const currentType = useWatch({ control: form.control, name: "type" });
  const selectedAccountId = useWatch({ control: form.control, name: "account_id" });
  const selectedCategoryId = useWatch({ control: form.control, name: "category_id" });
  const description = useWatch({ control: form.control, name: "description" });
  const occurredAt = useWatch({ control: form.control, name: "occurred_at" });

  async function suggestReceiptAmount() {
    if (!receiptFile) return;
    setReceiptOcrError("");
    setReceiptOcrSuggestion(null);
    setReceiptOcrBusy(true);
    setReceiptOcrProgress(0);
    let terminateWorker: (() => Promise<unknown>) | null = null;
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng+ind", undefined, {
        logger: ({ status, progress }) => {
          if (status === "recognizing text") setReceiptOcrProgress(Math.round(progress * 100));
        },
      });
      terminateWorker = () => worker.terminate();
      const { data } = await worker.recognize(receiptFile);
      const amount = extractReceiptTotal(data.text);
      if (amount === null) {
        setReceiptOcrError("Nominal total belum terbaca dengan yakin. Silakan periksa foto atau masukkan nominal secara manual.");
      } else {
        setReceiptOcrSuggestion(amount);
      }
    } catch (reason) {
      setReceiptOcrError(reason instanceof Error
        ? `Nota tidak dapat dibaca: ${reason.message}`
        : "Nota tidak dapat dibaca. Silakan coba lagi atau masukkan nominal secara manual.");
    } finally {
      try {
        if (terminateWorker) await terminateWorker();
      } finally {
        setReceiptOcrBusy(false);
        setReceiptOcrProgress(null);
      }
    }
  }

  const refresh = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), sort, status: showDeleted ? "void" : "active" });
    if (query.trim()) params.set("search", query.trim());
    if (typeFilter !== "all") params.set("type", typeFilter);
    if (accountFilter) params.set("account", accountFilter);
    if (categoryFilter) params.set("category", categoryFilter);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    const response = await fetch(`/api/transactions?${params}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Transaksi tidak dapat dimuat.");
    setPayload(result);
    if (!form.getValues("account_id") && result.accounts.length) form.setValue("account_id", result.accounts[0].id);
  }, [form, page, query, sort, typeFilter, accountFilter, categoryFilter, dateFrom, dateTo, showDeleted]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), sort, status: showDeleted ? "void" : "active" });
    if (query.trim()) params.set("search", query.trim());
    if (typeFilter !== "all") params.set("type", typeFilter);
    if (accountFilter) params.set("account", accountFilter);
    if (categoryFilter) params.set("category", categoryFilter);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    fetch(`/api/transactions?${params}`).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Transaksi tidak dapat dimuat.");
      if (active) {
        setPayload(result);
        if (!form.getValues("account_id") && result.accounts.length) form.setValue("account_id", result.accounts[0].id);
      }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Transaksi tidak dapat dimuat."); });
    return () => { active = false; };
  }, [form, page, query, sort, typeFilter, accountFilter, categoryFilter, dateFrom, dateTo, showDeleted]);
  useEffect(() => {
    const listener = () => { refresh().catch((reason) => setError(reason.message)); };
    window.addEventListener("finora:transactions-changed", listener);
    return () => window.removeEventListener("finora:transactions-changed", listener);
  }, [refresh]);

  useEffect(() => {
    if (!open || editingId || selectedCategoryId || (currentType !== "income" && currentType !== "expense") || description.trim().length < 2) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      fetch("/api/category-suggestion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: description.trim(), type: currentType }),
      }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Saran kategori tidak dapat dimuat.");
        if (active) {
          const suggestion = result.suggestion ? {
            id: result.suggestion.category.id,
            name: result.suggestion.category.name,
            source: result.suggestion.source,
            confidence: result.suggestion.confidence,
            description: description.trim(),
            type: currentType,
          } : null;
          setCategorySuggestion(suggestion);
          if (suggestion && (suggestion.source === "user" || suggestion.source === "learned") &&
            suggestion.confidence >= 0.95 && !form.getValues("category_id")) {
            form.setValue("category_id", suggestion.id, { shouldValidate: true });
          }
        }
      }).catch((reason: unknown) => {
        if (active) {
          setCategorySuggestion(null);
          setCategorySuggestionError({
            description: description.trim(),
            type: currentType,
            message: reason instanceof Error ? reason.message : "Saran kategori tidak dapat dimuat.",
          });
        }
      });
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, editingId, selectedCategoryId, currentType, description, form]);

  async function save(values: TransactionInput) {
    setError(""); setBusy(true);
    try {
      const tags = tagsInput.split(",").map((tag) => tag.trim()).filter(Boolean);
      const createRequestBody = (confirmDuplicate = false) => {
        const requestBody = new FormData();
        for (const [key, value] of Object.entries(values)) {
          if (value !== undefined) requestBody.append(key, value === null ? "" : String(value));
        }
        if (tags.length) requestBody.append("tags", JSON.stringify(tags));
        if (receiptFile) requestBody.append("receipt", receiptFile);
        if (confirmDuplicate) requestBody.append("confirm_possible_duplicate", "true");
        return requestBody;
      };
      let response = await fetch(editingId ? `/api/transactions/${editingId}` : "/api/transactions", { method: editingId ? "PATCH" : "POST", body: createRequestBody() });
      let result = await response.json();
      if (!editingId && response.status === 409 && result.code === "possible_duplicate") {
        const similar = result.similar as { description?: string; amount?: number } | undefined;
        const detail = similar ? `\n\nMirip dengan: ${similar.description ?? "transaksi sebelumnya"} · ${formatIDR(Number(similar.amount ?? 0))}` : "";
        if (!window.confirm(`${result.error ?? "Transaksi ini mirip dengan transaksi sebelumnya."}${detail}\n\nTetap simpan transaksi ini?`)) return;
        response = await fetch("/api/transactions", { method: "POST", body: createRequestBody(true) });
        result = await response.json();
      }
      if (!response.ok) throw new Error(result.error ?? "Transaksi tidak dapat disimpan.");
      if (result.warning) setError(result.warning);
      setTagsInput("");
      setReceiptFile(null);
      setReceiptOcrSuggestion(null);
      setReceiptOcrError("");
      setEditingReceiptUrl(null);
      form.reset({ type: "expense", amount: 0, account_id: payload.accounts[0]?.id ?? "", category_id: null, transfer_account_id: null, occurred_at: new Date().toISOString(), description: "", payment_method: "", notes: "" });
      setOpen(false); setEditingId(null); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Transaksi tidak dapat disimpan."); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (!window.confirm("Hapus transaksi ini dari laporan?")) return;
    const response = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Transaksi tidak dapat dihapus."); return; }
    await refresh();
  }

  async function restore(id: string) {
    const response = await fetch(`/api/transactions/${id}`, { method: "POST" });
    const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Transaksi tidak dapat dipulihkan."); return; }
    await refresh();
  }

  function edit(item: Transaction) {
    setTagsInput(item.tags?.map(({ tag }) => tag?.name).filter(Boolean).join(", ") ?? "");
    setReceiptFile(null);
    setReceiptOcrSuggestion(null);
    setReceiptOcrError("");
    setEditingReceiptUrl(item.receipt_url);
    form.reset({
      type: item.type, amount: Number(item.amount), account_id: item.account_id,
      category_id: item.category_id, transfer_account_id: item.transfer_account_id,
      occurred_at: new Date(item.occurred_at).toISOString(),
      description: item.description, payment_method: item.payment_method ?? "", notes: item.notes ?? "",
    });
    setEditingId(item.id);
    setOpen(true);
  }

  function startQuickEntry() {
    const parsed = parseNaturalTransaction(quickEntryText, payload.accounts, payload.categories);
    if (!("data" in parsed)) {
      setQuickEntryError(parsed.error);
      return;
    }

    setQuickEntryError("");
    setEditingId(null);
    setTagsInput("");
    setReceiptFile(null);
    setReceiptOcrSuggestion(null);
    setReceiptOcrError("");
    setEditingReceiptUrl(null);
    form.reset({
      ...parsed.data,
      account_id: parsed.data.account_id ?? "",
    });
    setOpen(true);
  }

  const totalPages = Math.max(1, Math.ceil(payload.count / payload.pageSize));
  const categories = payload.categories.filter((category) => category.type === currentType);

  return <div className="space-y-5">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="mb-1 text-sm text-slate-500">Ringkasan / Transaksi</p><h1 className="text-2xl font-semibold">Transaksi</h1><p className="mt-1 text-sm text-slate-400">Catat dan tinjau aktivitas keuangan Anda.</p></div>
      <div className="flex flex-wrap gap-2"><button onClick={() => { setShowDeleted(!showDeleted); setPage(1); }} className="rounded-lg border border-white/10 px-3 py-2.5 text-sm text-slate-300 hover:bg-white/5">{showDeleted ? "Kembali ke transaksi" : "Lihat yang dihapus"}</button>{!showDeleted && <button onClick={() => { setEditingId(null); setTagsInput(""); setReceiptFile(null); setReceiptOcrSuggestion(null); setReceiptOcrError(""); setEditingReceiptUrl(null); form.reset({ type: "expense", amount: 0, account_id: payload.accounts[0]?.id ?? "", category_id: null, transfer_account_id: null, occurred_at: new Date().toISOString(), description: "", payment_method: "", notes: "" }); setOpen(true); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300"><Plus size={17}/> Tambah transaksi</button>}</div>
    </div>
    {!showDeleted && <section className="rounded-xl border border-emerald-400/15 bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="text-sm font-medium text-slate-200">Pencatatan cepat dengan teks</h2>
      <p className="mt-1 text-xs text-slate-500">Tulis seperti di Telegram. Periksa detailnya sebelum menyimpan.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input aria-label="Teks transaksi cepat" value={quickEntryText} onChange={(event) => { setQuickEntryText(event.target.value); setQuickEntryError(""); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); startQuickEntry(); } }} placeholder="Contoh: pengeluaran 12rb beli makan SeaBank" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400/50"/>
        <button type="button" onClick={startQuickEntry} disabled={!quickEntryText.trim()} className="rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50">Isi detail transaksi</button>
      </div>
      {quickEntryError && <p role="alert" className="mt-2 text-xs text-rose-300">{quickEntryError}</p>}
    </section>}
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] p-3 text-sm text-rose-300">{error}</p>}
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:flex-wrap">
      <label className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16}/><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Cari keterangan…" className="w-full rounded-lg border border-white/10 bg-[#0a0f14] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-400/40"/></label>
      <select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }} className="rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-300"><option value="all">Semua jenis</option><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option><option value="transfer">Transfer</option></select>
      <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} aria-label="Urutkan transaksi" className="rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-300"><option value="newest">Terbaru dahulu</option><option value="oldest">Terlama dahulu</option></select>
      <select value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value); setPage(1); }} aria-label="Filter berdasarkan rekening" className="rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-300"><option value="">Semua rekening</option>{payload.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select>
      <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }} aria-label="Filter berdasarkan kategori" className="rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-300"><option value="">Semua kategori</option>{payload.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
      <input type="date" aria-label="Tanggal mulai" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} className="rounded-lg border border-white/10 bg-[#0a0f14] px-2 py-2 text-xs text-slate-300"/>
      <input type="date" aria-label="Tanggal akhir" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} className="rounded-lg border border-white/10 bg-[#0a0f14] px-2 py-2 text-xs text-slate-300"/>
    </div>
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_48px] gap-4 border-b border-[var(--border)] px-5 py-3 text-xs font-medium uppercase tracking-wide text-slate-500 md:grid"><span>Keterangan</span><span>Kategori</span><span>Rekening</span><span>Tanggal</span><span/></div>
      {payload.transactions.length ? payload.transactions.map((item) => <div key={item.id} className="grid gap-2 border-b border-white/[0.05] px-4 py-4 last:border-0 md:grid-cols-[1.4fr_1fr_1fr_1fr_80px] md:items-center md:gap-4 md:px-5">
        <div><p className="text-sm font-medium text-slate-200">{item.description}</p><p className={`mt-1 text-xs ${item.type === "income" ? "text-emerald-300" : item.type === "expense" ? "text-rose-300" : "text-sky-300"}`}>{transactionTypes[item.type]} · {formatIDR(item.amount)}{item.tags?.map(({ tag }) => tag?.name).filter(Boolean).map((tag) => ` · #${tag}`)}{item.receipt_url && <> · <a href={item.receipt_url} target="_blank" rel="noreferrer" className="text-emerald-300 hover:underline">Lihat nota</a></>}</p></div>
        <p className="text-xs text-slate-400 md:text-sm">{item.category?.name ?? "—"}</p><p className="text-xs text-slate-400 md:text-sm">{item.account?.name ?? "—"}</p>
        <p className="text-xs text-slate-500">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(item.occurred_at))}</p>
        <div className="flex gap-1 justify-self-start md:justify-self-end">{showDeleted ? <button title="Pulihkan transaksi" onClick={() => void restore(item.id)} className="rounded-md p-2 text-slate-500 hover:bg-emerald-400/10 hover:text-emerald-300"><RefreshCw size={14}/></button> : <><button title="Ubah transaksi" onClick={() => edit(item)} className="rounded-md p-2 text-slate-500 hover:bg-emerald-400/10 hover:text-emerald-300"><Pencil size={14}/></button><button title="Hapus transaksi" onClick={() => remove(item.id)} className="rounded-md p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"><Trash2 size={15}/></button></>}</div>
      </div>) : <div className="grid min-h-48 place-items-center px-5 text-center"><div><p className="text-sm text-slate-300">{query || typeFilter !== "all" || accountFilter || categoryFilter || dateFrom || dateTo ? "Transaksi tidak ditemukan" : "Belum ada transaksi"}</p><p className="mt-1 text-xs text-slate-500">Riwayat transaksi Anda akan muncul di sini.</p></div></div>}
    </div>
    <div className="flex items-center justify-between text-xs text-slate-500"><span>{payload.count ? `Halaman ${page} dari ${totalPages} · ${payload.count} transaksi` : "Tidak ada hasil"}</span><div className="flex gap-2"><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-md border border-white/10 px-3 py-2 text-slate-300 disabled:opacity-40">Sebelumnya</button><button disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)} className="rounded-md border border-white/10 px-3 py-2 text-slate-300 disabled:opacity-40">Berikutnya</button></div></div>
    {open && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) { setOpen(false); setEditingId(null); } }}>
      <div className="my-auto w-full max-w-xl rounded-2xl border border-white/10 bg-[#111820] p-5 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-semibold">{editingId ? "Ubah transaksi" : "Transaksi baru"}</h2><p className="mt-1 text-xs text-slate-500">Nominal dicatat dalam Rupiah Indonesia.</p></div><button onClick={() => { setOpen(false); setEditingId(null); }} aria-label="Tutup formulir" className="rounded-lg p-2 text-slate-400 hover:bg-white/5"><X size={18}/></button></div>
        <form onSubmit={form.handleSubmit(save)} className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-slate-300">Jenis<select {...form.register("type")} className={fieldClass}><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option><option value="transfer">Transfer</option></select></label>
          <label className="text-sm text-slate-300">Nominal (IDR)<input type="number" min="1" step="1" {...form.register("amount")} className={fieldClass}/>{form.formState.errors.amount && <span className="text-xs text-rose-300">Masukkan nominal yang valid.</span>}</label>
          <label className="text-sm text-slate-300">Rekening<select {...form.register("account_id")} className={fieldClass}><option value="">Pilih rekening</option>{payload.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
          {currentType === "transfer" ? <label className="text-sm text-slate-300">Rekening tujuan<select {...form.register("transfer_account_id")} className={fieldClass}><option value="">Pilih rekening tujuan</option>{payload.accounts.filter((account) => account.id !== selectedAccountId).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label> : <div><label className="text-sm text-slate-300">Kategori<select {...form.register("category_id")} className={fieldClass}><option value="">Pilih kategori</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>{categorySuggestion && categorySuggestion.description === description.trim() && categorySuggestion.type === currentType && selectedCategoryId === categorySuggestion.id && (categorySuggestion.source === "user" || categorySuggestion.source === "learned") && <p role="status" className="mt-2 text-xs text-emerald-300">Kategori dipilih otomatis dari aturan Anda: {categorySuggestion.name}.</p>}{categorySuggestion && categorySuggestion.description === description.trim() && categorySuggestion.type === currentType && !selectedCategoryId && <button type="button" onClick={() => form.setValue("category_id", categorySuggestion.id, { shouldValidate: true })} className="mt-2 rounded-md border border-emerald-400/20 bg-emerald-400/[0.05] px-2.5 py-1.5 text-xs text-emerald-200">Saran {categorySuggestion.source === "history" ? "dari riwayat" : "merchant"}: {categorySuggestion.name} · Gunakan</button>}{categorySuggestionError?.description === description.trim() && categorySuggestionError.type === currentType && !selectedCategoryId && <p role="status" className="mt-1 text-[11px] text-amber-300">{categorySuggestionError.message}</p>}</div>}
          <label className="text-sm text-slate-300">Tanggal dan waktu<input type="datetime-local" value={occurredAt ? jakartaDateTimeValue(occurredAt) : ""} onChange={(event) => { if (event.target.value) form.setValue("occurred_at", new Date(`${event.target.value}:00+07:00`).toISOString()); }} className={fieldClass}/></label>
          <label className="text-sm text-slate-300">Metode pembayaran<input {...form.register("payment_method")} className={fieldClass} placeholder="Tunai, kartu debit…"/></label>
          <label className="text-sm text-slate-300 sm:col-span-2">Keterangan<input {...form.register("description")} className={fieldClass} placeholder="Untuk apa transaksi ini?"/>{form.formState.errors.description && <span className="text-xs text-rose-300">Keterangan wajib diisi.</span>}</label>
          <label className="text-sm text-slate-300 sm:col-span-2">Catatan<textarea {...form.register("notes")} rows={2} className={fieldClass} placeholder="Catatan opsional"/></label>
          <div className="text-sm text-slate-300 sm:col-span-2"><label>Foto nota (opsional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const selected = event.target.files?.[0] ?? null; setReceiptOcrSuggestion(null); setReceiptOcrError(""); if (selected && selected.size > 4 * 1024 * 1024) { setError("Foto nota maksimal berukuran 4 MB."); event.target.value = ""; setReceiptFile(null); return; } setError(""); setReceiptFile(selected); }} className={fieldClass}/></label><span className="mt-1 block text-xs text-slate-500">JPEG, PNG, atau WebP, maksimal 4 MB. Gambar besar otomatis dikompres sebelum disimpan.{editingReceiptUrl ? <> Nota tersimpan: <a href={editingReceiptUrl} target="_blank" rel="noreferrer" className="text-emerald-300 hover:underline">lihat foto</a>. Unggah foto baru untuk menggantinya.</> : ""}</span>{receiptFile && <div className="mt-2 flex flex-wrap items-center gap-2"><button type="button" disabled={receiptOcrBusy} onClick={() => void suggestReceiptAmount()} className="rounded-md border border-emerald-400/20 px-3 py-1.5 text-xs text-emerald-200 disabled:opacity-50">{receiptOcrBusy ? `Membaca nota${receiptOcrProgress === null ? "…" : ` ${receiptOcrProgress}%`}` : "Deteksi nominal dari nota"}</button>{receiptOcrSuggestion !== null && <><span role="status" className="text-xs text-slate-300">Usulan nominal: {formatIDR(receiptOcrSuggestion)}</span><button type="button" onClick={() => { form.setValue("amount", receiptOcrSuggestion, { shouldValidate: true, shouldDirty: true }); setReceiptOcrError(""); }} className="rounded-md bg-emerald-400 px-3 py-1.5 text-xs font-medium text-[#07120f]">Gunakan {formatIDR(receiptOcrSuggestion)}</button></>}</div>}{receiptOcrError && <p role="alert" className="mt-2 text-xs text-amber-300">{receiptOcrError}</p>}<span className="mt-1 block text-[11px] text-slate-600">Pembacaan berjalan di peramban Anda; foto tidak dikirim untuk OCR. Nominal hanya saran dan tidak berubah sebelum Anda memilih Gunakan.</span></div>
          <label className="text-sm text-slate-300 sm:col-span-2">Tag<input value={tagsInput} onChange={(event) => setTagsInput(event.target.value)} className={fieldClass} placeholder="Pisahkan tag dengan koma"/></label>
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><button type="button" onClick={() => { setOpen(false); setEditingId(null); }} className="rounded-lg px-4 py-2.5 text-sm text-slate-400 hover:bg-white/5">Batal</button><button disabled={busy || payload.accounts.length === 0} className="rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan transaksi"}</button></div>
          {payload.accounts.length === 0 && <p className="text-xs text-amber-300 sm:col-span-2">Buat rekening terlebih dahulu sebelum menambahkan transaksi.</p>}
        </form>
      </div>
    </div>}
  </div>;
}
