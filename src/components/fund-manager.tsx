"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle, Banknote, CalendarClock, CheckCircle2, Clock3, Download,
  FileSpreadsheet, FileText, HandCoins, Plus, RotateCcw, Wallet,
} from "lucide-react";
import { formatIDR } from "@/lib/finance";
import { fundFrequencyLabels, fundTypeLabels, getJakartaDate } from "@/lib/fund-schema";

type Account = { id: string; name: string; type: string };
type Category = { id: string; name: string; type: "income" | "expense" };
type PaymentRecord = { amount_actual: number | string; paid_at: string; account_id: string; transaction_id: string; payment_method: string | null; notes: string | null } | null;
type Schedule = { id: string; installment_number: number; scheduled_amount: number | string; due_date: string; status: string; payment: PaymentRecord };
type Allocation = {
  id: string;
  name: string;
  recipient: string | null;
  total_amount: number | string;
  installment_amount: number | string;
  frequency: keyof typeof fundFrequencyLabels;
  start_date: string;
  installment_count: number;
  category_id: string | null;
  priority: string;
  status: string;
  notes: string | null;
  schedules: Schedule[];
};
type Fund = {
  id: string;
  name: string;
  source: string;
  amount_received: number | string;
  received_at: string;
  account_id: string;
  account: Account | null;
  fund_type: keyof typeof fundTypeLabels;
  purpose: string;
  notes: string | null;
  counts_as_income: boolean;
  status: string;
  receipt_url: string | null;
  allocations: Allocation[];
  returns: { amount: number | string; returned_at: string; transaction_id: string }[];
  activity: { id: number; entity_type: string; action: string; created_at: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null }[];
};
type Payload = { funds: Fund[]; accounts: Account[]; categories: Category[] };

const fieldClass = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-emerald-400/50";
const statusLabels: Record<string, string> = {
  active: "Aktif", completed: "Selesai", cancelled: "Dibatalkan",
  unpaid: "Belum dibayar", scheduled: "Terjadwal", awaiting_confirmation: "Menunggu konfirmasi",
  paid: "Sudah dibayar", overdue: "Terlambat",
};
const frequencyOptions = Object.entries(fundFrequencyLabels) as [keyof typeof fundFrequencyLabels, string][];

function localDateTimeValue() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 16);
}

function StatusBadge({ status }: { status: string }) {
  const color = status === "paid" || status === "completed" ? "text-emerald-300 bg-emerald-400/10"
    : status === "overdue" || status === "cancelled" ? "text-rose-300 bg-rose-400/10"
      : status === "awaiting_confirmation" ? "text-amber-300 bg-amber-400/10"
        : "text-slate-300 bg-white/[0.06]";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] ${color}`}>{statusLabels[status] ?? status}</span>;
}

export function FundManager() {
  const [payload, setPayload] = useState<Payload>({ funds: [], accounts: [], categories: [] });
  const [selectedId, setSelectedId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [allocationOpen, setAllocationOpen] = useState(false);
  const [paymentSchedule, setPaymentSchedule] = useState<Schedule | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [incomeEnabled, setIncomeEnabled] = useState(false);
  const [filters, setFilters] = useState({ source: "", status: "", fundType: "", from: "", to: "", recipient: "", categoryId: "" });
  const [frequency, setFrequency] = useState<keyof typeof fundFrequencyLabels>("once");
  const [allocationAmount, setAllocationAmount] = useState("");
  const [installmentCount, setInstallmentCount] = useState("1");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const selectedFund = payload.funds.find((fund) => fund.id === selectedId) ?? payload.funds[0] ?? null;
  const filteredFunds = useMemo(() => payload.funds.filter((fund) => {
    const sourceMatches = !filters.source || fund.source.toLowerCase().includes(filters.source.toLowerCase());
    const statusMatches = !filters.status || fund.status === filters.status;
    const typeMatches = !filters.fundType || fund.fund_type === filters.fundType;
    const fromMatches = !filters.from || fund.received_at >= filters.from;
    const toMatches = !filters.to || fund.received_at <= filters.to;
    const recipientMatches = !filters.recipient || fund.allocations.some((allocation) =>
      `${allocation.recipient ?? ""} ${allocation.name}`.toLowerCase().includes(filters.recipient.toLowerCase()));
    const categoryMatches = !filters.categoryId || fund.allocations.some((allocation) => allocation.category_id === filters.categoryId);
    return sourceMatches && statusMatches && typeMatches && fromMatches && toMatches && recipientMatches && categoryMatches;
  }), [payload.funds, filters]);
  const totals = useMemo(() => payload.funds.reduce((value, fund) => {
    const received = Number(fund.amount_received);
    const allocated = fund.allocations.filter((item) => item.status !== "cancelled").reduce((sum, item) => sum + Number(item.total_amount), 0);
    const used = fund.allocations.flatMap((item) => item.schedules).reduce((sum, schedule) => sum + Number(schedule.payment?.amount_actual ?? 0), 0);
    const returned = fund.returns.reduce((sum, item) => sum + Number(item.amount), 0);
    value.received += received;
    value.allocated += allocated;
    value.used += used;
    value.remaining += received - used - returned;
    return value;
  }, { received: 0, allocated: 0, used: 0, remaining: 0 }), [payload.funds]);
  const selectedTotals = useMemo(() => {
    if (!selectedFund) return null;
    const received = Number(selectedFund.amount_received);
    const allocations = selectedFund.allocations.filter((item) => item.status !== "cancelled");
    const allocated = allocations.reduce((sum, item) => sum + Number(item.total_amount), 0);
    const used = allocations.flatMap((item) => item.schedules).reduce((sum, schedule) => sum + Number(schedule.payment?.amount_actual ?? 0), 0);
    const returned = selectedFund.returns.reduce((sum, item) => sum + Number(item.amount), 0);
    const outstanding = allocations.flatMap((item) => item.schedules)
      .filter((schedule) => !["paid", "cancelled"].includes(schedule.status))
      .reduce((sum, schedule) => sum + Number(schedule.scheduled_amount), 0);
    const spent = allocations.flatMap((item) => item.schedules)
      .reduce((sum, schedule) => sum + Number(schedule.payment?.amount_actual ?? 0), 0);
    const reserved = allocations.flatMap((item) => item.schedules)
      .filter((schedule) => !["paid", "cancelled"].includes(schedule.status))
      .reduce((sum, schedule) => sum + Number(schedule.scheduled_amount), 0);
    const unallocated = Math.max(0, received - spent - reserved - returned);
    const progress = received ? Math.min(100, Math.round(((used + returned) / received) * 100)) : 0;
    const schedules = allocations.flatMap((item) => item.schedules);
    return {
      received,
      allocated,
      used,
      returned,
      remaining: Math.max(0, received - used - returned),
      outstanding,
      unallocated,
      progress,
      paidCount: schedules.filter((item) => item.status === "paid").length,
      pendingCount: schedules.filter((item) => !["paid", "cancelled"].includes(item.status)).length,
    };
  }, [selectedFund]);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/funds", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Data dana tidak dapat dimuat.");
    setPayload(result);
    setSelectedId((current) => result.funds.some((fund: Fund) => fund.id === current) ? current : result.funds[0]?.id ?? "");
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/funds", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Data dana tidak dapat dimuat.");
      if (active) {
        setPayload(result);
        setSelectedId(result.funds[0]?.id ?? "");
      }
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Data dana tidak dapat dimuat.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    const formData = new FormData(event.currentTarget);
    formData.set("counts_as_income", incomeEnabled ? "true" : "false");
    try {
      const response = await fetch("/api/funds", { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Dana tidak dapat disimpan.");
      setCreateOpen(false);
      setIncomeEnabled(false);
      setSelectedId(result.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Dana tidak dapat disimpan.");
    } finally { setBusy(false); }
  }

  async function submitAllocation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFund) return;
    setBusy(true); setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const body = {
      ...values,
      installment_amount: Number(values.installment_amount),
      installment_count: Number(values.installment_count),
      custom_interval_days: values.custom_interval_days ? Number(values.custom_interval_days) : null,
      category_id: values.category_id || null,
      recipient: values.recipient || null,
      end_date: values.end_date || null,
    };
    try {
      const response = await fetch(`/api/funds/${selectedFund.id}/allocations`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Alokasi tidak dapat disimpan.");
      setAllocationOpen(false); setAllocationAmount(""); setInstallmentCount("1"); setFrequency("once");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Alokasi tidak dapat disimpan.");
    } finally { setBusy(false); }
  }

  async function setScheduleStatus(schedule: Schedule, status: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/fund-schedules/${schedule.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Status jadwal tidak dapat diperbarui.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Status jadwal tidak dapat diperbarui.");
    } finally { setBusy(false); }
  }

  async function submitPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFund || !paymentSchedule) return;
    const form = event.currentTarget;
    if (!window.confirm(`Konfirmasi pembayaran ${formatIDR(Number(new FormData(form).get("amount")))}? Pembayaran akan menjadi transaksi pengeluaran dan mengurangi saldo rekening satu kali.`)) return;
    setBusy(true); setError("");
    const formData = new FormData(form);
    const localDate = String(formData.get("paid_at") ?? "");
    formData.set("paid_at", new Date(localDate).toISOString());
    try {
      const response = await fetch(`/api/fund-schedules/${paymentSchedule.id}/paid`, { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Pembayaran tidak dapat disimpan.");
      setPaymentSchedule(null);
      await refresh();
      window.dispatchEvent(new Event("finora:transactions-changed"));
      if (result.warning) setError(result.warning);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Pembayaran tidak dapat disimpan.");
    } finally { setBusy(false); }
  }

  async function submitReturn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFund || !selectedTotals) return;
    const form = event.currentTarget;
    const amount = Number(new FormData(form).get("amount"));
    if (!window.confirm(`Konfirmasi pengembalian ${formatIDR(amount)} kepada ${selectedFund.source}?`)) return;
    setBusy(true); setError("");
    const formData = new FormData(form);
    formData.set("returned_at", new Date(String(formData.get("returned_at"))).toISOString());
    try {
      const response = await fetch(`/api/funds/${selectedFund.id}/returns`, { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Pengembalian tidak dapat disimpan.");
      setReturnOpen(false);
      await refresh();
      window.dispatchEvent(new Event("finora:transactions-changed"));
      if (result.warning) setError(result.warning);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Pengembalian tidak dapat disimpan.");
    } finally { setBusy(false); }
  }

  async function closeFund(status: "completed" | "cancelled") {
    if (!selectedFund) return;
    const message = status === "completed"
      ? "Tandai pengelolaan dana ini selesai? Sisa saldo akan tetap berada di rekening dan bukan dianggap sebagai pendapatan."
      : "Batalkan dana ini? Dana yang sudah memiliki pembayaran tidak dapat dibatalkan.";
    if (!window.confirm(message)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/funds/${selectedFund.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Status dana tidak dapat diperbarui.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Status dana tidak dapat diperbarui.");
    } finally { setBusy(false); }
  }

  function getExportRows(): (string | number)[][] {
    const rows: (string | number)[][] = [[
      "Jenis rekaman", "Nama dana", "Sumber", "Jenis dana", "Alokasi", "Kategori",
      "Penerima", "Tanggal", "Nominal terjadwal (IDR)", "Nominal aktual (IDR)", "Status", "Referensi transaksi",
    ]];
    for (const fund of payload.funds) {
      rows.push(["Dana diterima", fund.name, fund.source, fundTypeLabels[fund.fund_type] ?? fund.fund_type, "", "",
        "", fund.received_at, "", Number(fund.amount_received), statusLabels[fund.status] ?? fund.status, ""]);
      for (const allocation of fund.allocations) {
        const category = payload.categories.find((item) => item.id === allocation.category_id)?.name ?? "";
        rows.push(["Alokasi", fund.name, fund.source, fundTypeLabels[fund.fund_type] ?? fund.fund_type,
          allocation.name, category, allocation.recipient ?? "", allocation.start_date, Number(allocation.total_amount), "",
          statusLabels[allocation.status] ?? allocation.status, ""]);
        for (const schedule of allocation.schedules) {
          rows.push(["Jadwal pembayaran", fund.name, fund.source, fundTypeLabels[fund.fund_type] ?? fund.fund_type,
            allocation.name, category, allocation.recipient ?? "", schedule.due_date, Number(schedule.scheduled_amount),
            schedule.payment ? Number(schedule.payment.amount_actual) : "", statusLabels[schedule.status] ?? schedule.status,
            schedule.payment?.transaction_id ?? ""]);
        }
      }
      for (const fundReturn of fund.returns) {
        rows.push(["Pengembalian", fund.name, fund.source, fundTypeLabels[fund.fund_type] ?? fund.fund_type, "", "",
          "", fundReturn.returned_at, "", Number(fundReturn.amount), "Dikembalikan", fundReturn.transaction_id]);
      }
    }
    return rows;
  }

  function exportCsv() {
    const rows = getExportRows();
    const csv = rows.map((row) => row.map((field) => {
      const text = String(field);
      const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safe.replaceAll('"', '""')}"`;
    }).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    link.download = `finora-funds-${getJakartaDate()}.csv`; link.click(); URL.revokeObjectURL(link.href);
  }

  async function exportExcel() {
    const { zipSync, strToU8 } = await import("fflate");
    const rows = getExportRows();
    const xmlEscape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
    const sheet = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
      let column = ""; let number = columnIndex + 1;
      while (number > 0) { const remainder = (number - 1) % 26; column = String.fromCharCode(65 + remainder) + column; number = Math.floor((number - 1) / 26); }
      const cell = `${column}${rowIndex + 1}`;
      return typeof value === "number" ? `<c r="${cell}"><v>${value}</v></c>` : `<c r="${cell}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`;
    }).join("")}</row>`).join("");
    const files = {
      "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
      "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Dana" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
      "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`),
    };
    const bytes = zipSync(files, { level: 6 });
    const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const link = document.createElement("a"); link.href = url; link.download = `finora-funds-${getJakartaDate()}.xlsx`; link.click(); URL.revokeObjectURL(url);
  }

  async function exportPdf() {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    pdf.setFontSize(18); pdf.text("Laporan Manajemen Dana Finora", 14, 20);
    pdf.setFontSize(10); pdf.text(`Dibuat ${getJakartaDate()} · Semua nominal dalam Rupiah`, 14, 28);
    let y = 40;
    for (const fund of payload.funds) {
      if (y > 265) { pdf.addPage(); y = 20; }
      const received = Number(fund.amount_received);
      const used = fund.allocations.flatMap((item) => item.schedules).reduce((sum, schedule) => sum + Number(schedule.payment?.amount_actual ?? 0), 0);
      const returned = fund.returns.reduce((sum, item) => sum + Number(item.amount), 0);
      pdf.setFontSize(12); pdf.text(`${fund.name} · ${statusLabels[fund.status] ?? fund.status}`, 14, y); y += 7;
      pdf.setFontSize(9);
      for (const line of [
        `Sumber: ${fund.source} · ${fundTypeLabels[fund.fund_type] ?? fund.fund_type} · Diterima ${fund.received_at}`,
        `Diterima: ${formatIDR(received)} · Digunakan: ${formatIDR(used)} · Dikembalikan: ${formatIDR(returned)} · Sisa: ${formatIDR(received - used - returned)}`,
      ]) { pdf.text(pdf.splitTextToSize(line, 180), 14, y); y += 6; }
      for (const allocation of fund.allocations) {
        if (y > 275) { pdf.addPage(); y = 20; }
        pdf.text(`- ${allocation.name}: ${formatIDR(allocation.total_amount)} (${allocation.schedules.filter((item) => item.status === "paid").length}/${allocation.schedules.length} pembayaran selesai)`, 18, y);
        y += 5;
        for (const schedule of allocation.schedules) {
          const actual = schedule.payment ? ` · aktual ${formatIDR(schedule.payment.amount_actual)}` : "";
          const transaction = schedule.payment ? ` · transaksi ${schedule.payment.transaction_id.slice(0, 8)}` : "";
          const lines = pdf.splitTextToSize(`  ${schedule.due_date} · ${statusLabels[schedule.status] ?? schedule.status} · jadwal ${formatIDR(schedule.scheduled_amount)}${actual}${transaction}`, 175);
          if (y + lines.length * 5 > 280) { pdf.addPage(); y = 20; }
          pdf.text(lines, 20, y);
          y += lines.length * 5;
        }
      }
      for (const fundReturn of fund.returns) {
        const lines = pdf.splitTextToSize(`Pengembalian ${fundReturn.returned_at.slice(0, 10)} · ${formatIDR(fundReturn.amount)} · transaksi ${fundReturn.transaction_id.slice(0, 8)}`, 180);
        if (y + lines.length * 5 > 280) { pdf.addPage(); y = 20; }
        pdf.text(lines, 18, y);
        y += lines.length * 5;
      }
      y += 5;
    }
    pdf.save(`finora-funds-${getJakartaDate()}.pdf`);
  }

  if (loading) return <div className="space-y-4"><div className="h-8 w-64 animate-pulse rounded bg-white/5"/><div className="h-40 animate-pulse rounded-xl bg-white/5"/></div>;
  const incomeCategories = payload.categories.filter((category) => category.type === "income");
  const expenseCategories = payload.categories.filter((category) => category.type === "expense");
  const totalAllocation = (Number(allocationAmount) || 0) * (Number(installmentCount) || 1);
  const allocationRemaining = selectedTotals?.unallocated ?? 0;
  const fundFilterControls = <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
    <input aria-label="Filter sumber dana" value={filters.source} onChange={(event) => setFilters({ ...filters, source: event.target.value })} placeholder="Sumber dana" className={fieldClass}/>
    <input aria-label="Filter penerima dana" value={filters.recipient} onChange={(event) => setFilters({ ...filters, recipient: event.target.value })} placeholder="Penerima/alokasi" className={fieldClass}/>
    <div className="grid grid-cols-2 gap-2">
      <select aria-label="Filter status dana" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className={fieldClass}><option value="">Semua status</option>{["active", "completed", "cancelled"].map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select>
      <select aria-label="Filter jenis dana" value={filters.fundType} onChange={(event) => setFilters({ ...filters, fundType: event.target.value })} className={fieldClass}><option value="">Semua jenis</option>{Object.entries(fundTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <input aria-label="Diterima mulai tanggal" type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} className={fieldClass}/>
      <input aria-label="Diterima sampai tanggal" type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} className={fieldClass}/>
    </div>
    <select aria-label="Filter kategori alokasi" value={filters.categoryId} onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })} className={fieldClass}><option value="">Semua kategori</option>{expenseCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
    <button onClick={() => setFilters({ source: "", status: "", fundType: "", from: "", to: "", recipient: "", categoryId: "" })} className="w-full rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-white/5">Hapus filter</button>
  </div>;
  const fundCards = filteredFunds.length ? filteredFunds.map((fund) => <button key={fund.id} onClick={() => setSelectedId(fund.id)} className={`w-full rounded-xl border p-4 text-left transition ${selectedFund?.id === fund.id ? "border-emerald-400/40 bg-emerald-400/[0.06]" : "border-[var(--border)] bg-[var(--surface)] hover:border-white/20"}`}>
    <div className="flex justify-between gap-3"><span className="truncate text-sm font-medium text-slate-100">{fund.name}</span><StatusBadge status={fund.status}/></div>
    <p className="mt-2 text-xs text-slate-500">{fund.source} · {fundTypeLabels[fund.fund_type] ?? "Lainnya"}</p>
    <p className="mt-1 font-semibold">{formatIDR(fund.amount_received)}</p>
    <p className="mt-1 text-[11px] text-slate-500">Diterima {fund.received_at} · {fund.account?.name ?? "Rekening tidak aktif"}</p>
  </button>) : <div className="rounded-xl border border-dashed border-white/10 px-5 py-10 text-center"><HandCoins className="mx-auto text-slate-600" size={24}/><p className="mt-3 text-sm text-slate-300">{payload.funds.length ? "Tidak ada dana yang cocok" : "Belum ada dana"}</p><p className="mt-1 text-xs text-slate-500">{payload.funds.length ? "Ubah atau hapus filter untuk melihat riwayat lain." : "Catat dana masuk untuk mulai mengatur alokasi."}</p></div>;

  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="mb-1 text-sm text-slate-500">Perencanaan keuangan / Manajemen Dana</p><h1 className="text-2xl font-semibold">Manajemen Dana</h1><p className="mt-1 text-sm text-slate-400">Pisahkan dana bertujuan dari pendapatan pribadi dan lacak penyalurannya.</p></div>
      <div className="flex flex-wrap gap-2">
        <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><Download size={14}/> CSV</button>
        <button onClick={() => exportExcel().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Excel tidak dapat dibuat."))} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><FileSpreadsheet size={14}/> Excel</button>
        <button onClick={() => exportPdf().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "PDF tidak dapat dibuat."))} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><FileText size={14}/> PDF</button>
        <button onClick={() => setCreateOpen(!createOpen)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] hover:bg-emerald-300"><Plus size={16}/> Dana baru</button>
      </div>
    </header>
    {payload.funds.length > 0 && <label className="block text-sm text-slate-300 xl:hidden">Dana yang dibuka<select aria-label="Pilih dana" value={selectedFund?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)} className={fieldClass}>{payload.funds.map((fund) => <option key={fund.id} value={fund.id}>{fund.name} · {formatIDR(fund.amount_received)}</option>)}</select></label>}
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}

    {createOpen && <form onSubmit={submitCreate} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 md:grid-cols-2 xl:grid-cols-3">
      <label className="text-sm text-slate-300">Nama dana<input required name="name" maxLength={120} className={fieldClass} placeholder="Dana Kebutuhan Keluarga Desember"/></label>
      <label className="text-sm text-slate-300">Sumber/pemberi<input required name="source" maxLength={100} className={fieldClass} placeholder="Ibu, kantor, proyek"/></label>
      <label className="text-sm text-slate-300">Nominal diterima (IDR)<input required name="amount_received" type="number" min="1" step="1" className={fieldClass}/></label>
      <label className="text-sm text-slate-300">Tanggal diterima<input required name="received_at" type="date" defaultValue={getJakartaDate()} className={fieldClass}/></label>
      <label className="text-sm text-slate-300">Rekening referensi penerimaan<select required name="account_id" className={fieldClass} defaultValue=""><option value="" disabled>Pilih rekening</option>{payload.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><span className="mt-1 block text-xs text-slate-500">Dana tetap dikelola di dompet terpisah; rekening ini hanya memengaruhi saldo jika pendapatan pribadi diaktifkan.</span></label>
      <label className="text-sm text-slate-300">Jenis dana<select name="fund_type" defaultValue="family_trust" className={fieldClass}>{Object.entries(fundTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="text-sm text-slate-300 md:col-span-2">Tujuan penggunaan<input required name="purpose" maxLength={1000} className={fieldClass} placeholder="Transfer keluarga, tagihan, operasional"/></label>
      <label className="text-sm text-slate-300">Catatan<input name="notes" maxLength={2000} className={fieldClass}/></label>
      <label className="text-sm text-slate-300">Bukti penerimaan (opsional)<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp" className={`${fieldClass} file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1`}/><span className="mt-1 block text-xs text-slate-500">Gambar besar otomatis dikompres sebelum disimpan (maksimal 4 MB).</span></label>
      <div className="flex flex-col gap-2 rounded-lg border border-white/10 p-3 md:col-span-2 xl:col-span-3">
        <label className="flex items-center gap-2 text-sm text-slate-200"><input type="checkbox" checked={incomeEnabled} onChange={(event) => setIncomeEnabled(event.target.checked)} className="accent-emerald-400"/>Hitung dana ini sebagai pendapatan pribadi</label>
        <p className="text-xs text-slate-500">{incomeEnabled ? "Penerimaan ini dicatat sebagai pendapatan pribadi dan menambah saldo rekening yang dipilih." : "Penerimaan masuk ke dompet dana terkelola yang terpisah, tidak menambah saldo rekening atau laporan pribadi."}</p>
        {incomeEnabled && <label className="max-w-sm text-sm text-slate-300">Kategori pemasukan<select name="income_category_id" required className={fieldClass} defaultValue=""><option value="" disabled>Pilih kategori</option>{incomeCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>}
      </div>
      <div className="flex justify-end gap-3 md:col-span-2 xl:col-span-3"><button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 text-sm text-slate-400">Batal</button><button disabled={busy || !payload.accounts.length} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan dana"}</button></div>
      {!payload.accounts.length && <p className="text-xs text-amber-300 md:col-span-2 xl:col-span-3">Tambahkan rekening terlebih dahulu untuk mencatat penerimaan dana.</p>}
    </form>}

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{ label: "Total diterima", amount: totals.received, icon: Banknote }, { label: "Total dialokasikan", amount: totals.allocated, icon: HandCoins }, { label: "Sudah digunakan", amount: totals.used, icon: CheckCircle2 }, { label: "Saldo dompet dana", amount: totals.remaining, icon: Wallet }].map(({ label, amount, icon: Icon }) => <article key={label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><div className="flex items-center justify-between text-slate-400"><span className="text-xs">{label}</span><Icon size={16} className="text-emerald-300"/></div><p className="mt-3 text-xl font-semibold">{formatIDR(amount)}</p>{label === "Saldo dompet dana" && <p className="mt-1 text-[11px] text-slate-500">Terpisah dari saldo rekening pribadi</p>}</article>)}
    </section>

    <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
      <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 xl:hidden">
        <summary className="cursor-pointer text-sm font-medium text-slate-200">Riwayat dana dan filter · {filteredFunds.length}</summary>
        <div className="mt-3 space-y-3">{fundFilterControls}{fundCards}</div>
      </details>
      <aside className="hidden space-y-3 xl:block">
        <h2 className="text-sm font-medium text-slate-300">Riwayat dana</h2>
        {fundFilterControls}
        {fundCards}
      </aside>

      {selectedFund && selectedTotals ? <section className="min-w-0 space-y-5">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{selectedFund.name}</h2><StatusBadge status={selectedFund.status}/></div><p className="mt-1 text-sm text-slate-400">{selectedFund.source} · {fundTypeLabels[selectedFund.fund_type] ?? "Lainnya"} · {selectedFund.received_at} · {selectedFund.account?.name ?? "Rekening tidak aktif"}</p><p className="mt-3 max-w-3xl text-sm text-slate-300">{selectedFund.purpose}</p>{selectedFund.notes && <p className="mt-1 text-xs text-slate-500">{selectedFund.notes}</p>}{selectedFund.receipt_url && <a className="mt-2 inline-block text-xs text-emerald-300 underline" href={selectedFund.receipt_url} target="_blank" rel="noreferrer">Lihat bukti penerimaan</a>}</div>
            {selectedFund.status === "active" && <div className="flex flex-wrap gap-2"><button onClick={() => setAllocationOpen(!allocationOpen)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/20 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-400/5"><Plus size={14}/> Alokasikan</button><button onClick={() => setReturnOpen(!returnOpen)} disabled={selectedTotals.unallocated <= 0} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-40"><RotateCcw size={14}/> Kembalikan sisa</button><button onClick={() => closeFund("completed")} disabled={selectedTotals.pendingCount > 0 || busy} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-40">Tandai selesai</button></div>}
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[["Dana diterima", selectedTotals.received], ["Dialokasikan", selectedTotals.allocated], ["Terpakai", selectedTotals.used], ["Belum digunakan", selectedTotals.remaining], ["Kewajiban tertunda", selectedTotals.outstanding], ["Belum dialokasikan", selectedTotals.unallocated]].map(([label, amount]) => <div key={String(label)} className="rounded-lg bg-white/[0.03] p-3"><p className="text-[11px] text-slate-500">{label}</p><p className="mt-1 text-sm font-medium">{formatIDR(Number(amount))}</p></div>)}
          </div>
          <div className="mt-5">
            <div className="flex justify-between text-xs text-slate-400"><span>Penyelesaian dana</span><span>{selectedTotals.progress}% · {selectedTotals.paidCount} selesai / {selectedTotals.pendingCount} tertunda</span></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${selectedTotals.progress}%` }}/></div>
            <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-slate-500"><span>Diterima <b className="text-slate-300">{formatIDR(selectedTotals.received)}</b></span><span>Dialokasikan <b className="text-sky-300">{formatIDR(selectedTotals.allocated)}</b></span><span>Digunakan <b className="text-amber-300">{formatIDR(selectedTotals.used)}</b></span><span>Tersisa <b className="text-emerald-300">{formatIDR(selectedTotals.remaining)}</b></span></div>
          </div>
          {selectedFund.counts_as_income && <p className="mt-4 rounded-lg border border-amber-400/15 bg-amber-400/[0.04] p-3 text-xs text-amber-200">Penerimaan dana ini juga dicatat sebagai transaksi pemasukan pribadi.</p>}
        </article>

        {allocationOpen && <form onSubmit={submitAllocation} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><h3 className="font-medium">Alokasi dana baru</h3><p className="mt-1 text-xs text-slate-500">Sisa belum dialokasikan: {formatIDR(allocationRemaining)}</p></div>
          <label className="text-sm text-slate-300">Nama alokasi<input required name="name" maxLength={120} className={fieldClass} placeholder="Transfer kepada adik"/></label>
          <label className="text-sm text-slate-300">Penerima/tujuan<input name="recipient" maxLength={100} className={fieldClass} placeholder="Adik, PLN, toko"/></label>
          <label className="text-sm text-slate-300">Nominal per pembayaran<input required name="installment_amount" type="number" min="1" step="1" value={allocationAmount} onChange={(event) => setAllocationAmount(event.target.value)} className={fieldClass}/></label>
          <label className="text-sm text-slate-300">Frekuensi<select name="frequency" value={frequency} onChange={(event) => { const value = event.target.value as keyof typeof fundFrequencyLabels; setFrequency(value); if (value === "once") setInstallmentCount("1"); }} className={fieldClass}>{frequencyOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label className="text-sm text-slate-300">Jumlah pembayaran<input required name="installment_count" type="number" min="1" max="365" disabled={frequency === "once"} value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} className={`${fieldClass} disabled:opacity-50`}/></label>
          {frequency === "custom" && <label className="text-sm text-slate-300">Jarak antar pembayaran (hari)<input required name="custom_interval_days" type="number" min="1" max="3650" className={fieldClass}/></label>}
          <label className="text-sm text-slate-300">Tanggal mulai<input required name="start_date" type="date" defaultValue={selectedFund.received_at} className={fieldClass}/></label>
          <label className="text-sm text-slate-300">Tanggal selesai (opsional)<input name="end_date" type="date" className={fieldClass}/></label>
          <label className="text-sm text-slate-300">Kategori pengeluaran<select name="category_id" className={fieldClass} defaultValue=""><option value="">Tanpa kategori</option>{expenseCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label className="text-sm text-slate-300">Prioritas<select name="priority" defaultValue="normal" className={fieldClass}><option value="low">Rendah</option><option value="normal">Normal</option><option value="high">Tinggi</option><option value="urgent">Mendesak</option></select></label>
          <label className="text-sm text-slate-300 sm:col-span-2">Catatan<input name="notes" maxLength={2000} className={fieldClass}/></label>
          <div className="rounded-lg border border-white/10 p-3 text-sm sm:col-span-2"><span className="text-slate-400">Total alokasi yang dibuat: </span><b>{formatIDR(totalAllocation)}</b>{totalAllocation > allocationRemaining && <p role="alert" className="mt-1 text-xs text-rose-300">Nominal alokasi melebihi sisa dana yang belum dialokasikan.</p>}</div>
          <div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={() => setAllocationOpen(false)} className="px-3 py-2 text-sm text-slate-400">Batal</button><button disabled={busy || !allocationAmount || totalAllocation > allocationRemaining} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan alokasi"}</button></div>
        </form>}

        {returnOpen && <form onSubmit={submitReturn} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><h3 className="font-medium">Kembalikan dana kepada {selectedFund.source}</h3><p className="mt-1 text-xs text-slate-500">Hanya sisa yang belum digunakan dan tidak terikat pada jadwal yang dapat dikembalikan.</p></div>
          <label className="text-sm text-slate-300">Nominal pengembalian<input required name="amount" type="number" min="1" max={selectedTotals.unallocated} step="1" className={fieldClass}/></label>
          <label className="text-sm text-slate-300">Rekening referensi pengembalian<select required name="account_id" defaultValue={selectedFund.account_id} className={fieldClass}>{payload.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><span className="mt-1 block text-xs text-slate-500">Pengembalian memperbarui dompet dana, bukan saldo rekening pribadi.</span></label>
          <label className="text-sm text-slate-300">Tanggal pengembalian<input required name="returned_at" type="datetime-local" defaultValue={localDateTimeValue()} className={fieldClass}/></label>
          <label className="text-sm text-slate-300">Bukti pengembalian (opsional)<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp" className={fieldClass}/><span className="mt-1 block text-xs text-slate-500">Gambar besar otomatis dikompres sebelum disimpan (maksimal 4 MB).</span></label>
          <label className="text-sm text-slate-300 sm:col-span-2">Catatan<input name="notes" maxLength={2000} className={fieldClass}/></label>
          <div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={() => setReturnOpen(false)} className="px-3 py-2 text-sm text-slate-400">Batal</button><button disabled={busy} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50">Konfirmasi pengembalian</button></div>
        </form>}

        <div className="space-y-4">
          <div className="flex items-center justify-between"><h3 className="font-medium">Alokasi dan jadwal pembayaran</h3><span className="text-xs text-slate-500">{selectedFund.allocations.length} alokasi</span></div>
          {selectedFund.allocations.length ? selectedFund.allocations.map((allocation) => {
            const schedules = allocation.schedules;
            const paid = schedules.filter((schedule) => schedule.status === "paid").reduce((sum, schedule) => sum + Number(schedule.payment?.amount_actual ?? 0), 0);
            const progress = Number(allocation.total_amount) ? Math.min(100, Math.round(paid / Number(allocation.total_amount) * 100)) : 0;
            return <article key={allocation.id} className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="p-4 sm:p-5"><div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start"><div><div className="flex flex-wrap items-center gap-2"><h4 className="font-medium">{allocation.name}</h4><StatusBadge status={allocation.status}/></div><p className="mt-1 text-xs text-slate-500">{allocation.recipient ? `Penerima: ${allocation.recipient} · ` : ""}{fundFrequencyLabels[allocation.frequency]} · {schedules.length} pembayaran · Prioritas {allocation.priority}</p></div><div className="text-left sm:text-right"><p className="text-sm font-semibold">{formatIDR(allocation.total_amount)}</p><p className="mt-1 text-xs text-slate-500">{formatIDR(paid)} sudah dibayar</p></div></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${progress}%` }}/></div></div>
              <div className="divide-y divide-white/[0.05] border-t border-[var(--border)]">
                {schedules.map((schedule) => {
                  const effectiveStatus = !["paid", "cancelled"].includes(schedule.status) && schedule.due_date < getJakartaDate() ? "overdue" : schedule.status;
                  return <div key={schedule.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="flex items-center gap-3"><span className={`grid size-8 place-items-center rounded-lg ${schedule.status === "paid" ? "bg-emerald-400/10 text-emerald-300" : effectiveStatus === "overdue" ? "bg-rose-400/10 text-rose-300" : "bg-white/[0.04] text-slate-400"}`}>{schedule.status === "paid" ? <CheckCircle2 size={15}/> : <CalendarClock size={15}/>}</span><div><p className="text-sm text-slate-200">Pembayaran {schedule.installment_number} · {formatIDR(schedule.scheduled_amount)}</p><p className="text-[11px] text-slate-500">Jadwal {schedule.due_date}{schedule.payment ? ` · Dibayar ${new Date(schedule.payment.paid_at).toLocaleDateString("id-ID")}` : ""}</p></div></div>
                    <div className="flex flex-wrap items-center gap-2"><StatusBadge status={effectiveStatus}/>{schedule.payment ? <span className="text-[11px] text-slate-500">Transaksi terhubung</span> : selectedFund.status === "active" && <><select aria-label={`Status pembayaran ${schedule.installment_number}`} value={schedule.status} disabled={busy || schedule.status === "paid"} onChange={(event) => setScheduleStatus(schedule, event.target.value)} className="rounded-md border border-white/10 bg-[#0a0f14] px-2 py-1.5 text-xs text-slate-300"><option value="unpaid">Belum dibayar</option><option value="scheduled">Terjadwal</option><option value="awaiting_confirmation">Menunggu konfirmasi</option><option value="cancelled">Dibatalkan</option></select><button disabled={busy || schedule.status === "cancelled"} onClick={() => setPaymentSchedule(schedule)} className="rounded-md bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-[#07120f] disabled:opacity-50">Tandai dibayar</button></>}</div>
                  </div>;
                })}
              </div>
            </article>;
          }) : <div className="rounded-xl border border-dashed border-white/10 py-10 text-center"><Clock3 className="mx-auto text-slate-600" size={22}/><p className="mt-2 text-sm text-slate-300">Belum ada alokasi</p><p className="mt-1 text-xs text-slate-500">Tambahkan alokasi agar jadwal penggunaan dana tercatat.</p></div>}
        </div>

        {selectedFund.activity.length > 0 && <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><summary className="cursor-pointer text-sm font-medium">Riwayat aktivitas ({selectedFund.activity.length})</summary><div className="mt-3 space-y-3">{selectedFund.activity.slice(0, 30).map((item) => {
          const record = item.new_data ?? item.old_data;
          const detail = record ? ["name", "source", "amount_received", "amount_actual", "amount", "total_amount", "scheduled_amount", "status", "due_date", "recipient"]
            .filter((key) => record[key] !== undefined && record[key] !== null)
            .map((key) => `${key.replaceAll("_", " ")}: ${String(record[key])}`).join(" · ") : "";
          return <div key={item.id} className="flex flex-col gap-1 text-xs sm:flex-row sm:items-start sm:justify-between"><div><p className="text-slate-400">{item.entity_type.replace("fund_", "").replaceAll("_", " ")} · {item.action === "insert" ? "dibuat" : item.action === "update" ? "diperbarui" : "dihapus"}</p>{detail && <p className="mt-1 text-[11px] text-slate-600">{detail}</p>}</div><time className="shrink-0 text-slate-600">{new Date(item.created_at).toLocaleString("id-ID")}</time></div>;
        })}</div></details>}
      </section> : <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-sm text-slate-500"><AlertCircle className="mx-auto mb-2" size={22}/>Pilih atau tambahkan dana untuk melihat detail.</div>}
    </div>

    {paymentSchedule && selectedFund && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentSchedule(null); }}>
      <form onSubmit={submitPayment} className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl border border-[var(--border)] bg-[#0c1117] p-5">
        <div><h3 className="text-lg font-semibold">Konfirmasi pembayaran</h3><p className="mt-1 text-xs text-slate-500">Pembayaran mengurangi saldo dompet dana terpisah, bukan saldo rekening pribadi atau pengeluaran pribadi.</p></div>
        <label className="block text-sm text-slate-300">Nominal aktual<input required name="amount" type="number" min="1" max={paymentSchedule.scheduled_amount} step="1" defaultValue={schedulePaymentAmount(selectedFund, paymentSchedule)} className={fieldClass}/></label>
        <label className="block text-sm text-slate-300">Rekening referensi pembayaran<select required name="account_id" defaultValue={selectedFund.account_id} className={fieldClass}>{payload.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><span className="mt-1 block text-xs text-slate-500">Hanya referensi; saldo rekening pribadi tidak berubah.</span></label>
        <label className="block text-sm text-slate-300">Tanggal pembayaran<input required name="paid_at" type="datetime-local" defaultValue={localDateTimeValue()} className={fieldClass}/></label>
        <label className="block text-sm text-slate-300">Metode pembayaran<input name="payment_method" maxLength={60} className={fieldClass} placeholder="Transfer, tunai"/></label>
        <label className="block text-sm text-slate-300">Bukti transaksi (opsional)<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp" className={fieldClass}/><span className="mt-1 block text-xs text-slate-500">Gambar besar otomatis dikompres sebelum disimpan (maksimal 4 MB).</span></label>
        <label className="block text-sm text-slate-300">Catatan<input name="notes" maxLength={2000} className={fieldClass}/></label>
        <div className="flex justify-end gap-3"><button type="button" onClick={() => setPaymentSchedule(null)} className="px-3 py-2 text-sm text-slate-400">Batal</button><button disabled={busy} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : "Konfirmasi dan catat"}</button></div>
      </form>
    </div>}
    <div className="sr-only" aria-live="polite">{busy ? "Memproses perubahan dana" : ""}</div>
  </div>;
}

function schedulePaymentAmount(fund: Fund, schedule: Schedule) {
  const allocation = fund.allocations.find((item) => item.schedules.some((entry) => entry.id === schedule.id));
  return Number(schedule.scheduled_amount ?? allocation?.installment_amount ?? 0);
}
