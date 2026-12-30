"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { formatIDR, getPeriodRange } from "@/lib/finance";

type Report = {
  from: string; to: string; income: number; expense: number; net: number; savingRate: number | null;
  comparison: { income: number; expense: number; net: number };
  categories: { name: string; type: string; amount: number }[];
  byDay: { date: string; income: number; expense: number }[];
  transactions: { occurred_at: string; type: string; amount: number; description: string }[];
};
const colors = ["#31d6a0", "#60a5fa", "#fbbf24", "#fb7185", "#a78bfa", "#22d3ee", "#f97316", "#94a3b8"];
const labelType = (type: string) => type === "income" ? "Pemasukan" : type === "expense" ? "Pengeluaran" : "Transfer";

function initialDates(period: string, paydayDay = 1) {
  if (period === "month" || period === "last_month") {
    const { start, end } = getPeriodRange(period, new Date(), paydayDay);
    const dateInJakarta = (value: string) => new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return { from: dateInJakarta(start), to: dateInJakarta(end) };
  }
  const now = new Date();
  const from = new Date(now);
  if (period === "week") from.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  if (period === "year") from.setMonth(0, 1);
  return { from: from.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
}

export function ReportsManager() {
  const [paydayDay, setPaydayDay] = useState(1);
  const [range, setRange] = useState({ from: "", to: "" });
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/settings").then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Pengaturan tanggal gajian tidak dapat dimuat.");
      const day = Number(result.profile?.payday_day ?? 1);
      if (!active) return;
      setPaydayDay(day);
      const initial = initialDates("month", day);
      setRange(initial);
      setAppliedRange(initial);
    }).catch((reason: unknown) => {
      if (!active) return;
      setError(reason instanceof Error ? reason.message : "Pengaturan tanggal gajian tidak dapat dimuat.");
      const initial = initialDates("month");
      setRange(initial);
      setAppliedRange(initial);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!appliedRange.from || !appliedRange.to) return;
    let active = true;
    fetch(`/api/reports?from=${appliedRange.from}&to=${appliedRange.to}`).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Laporan tidak dapat dimuat.");
      if (active) setReport(data);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Laporan tidak dapat dimuat."); });
    return () => { active = false; };
  }, [appliedRange.from, appliedRange.to]);

  function choosePeriod(period: string) {
    const next = initialDates(period, paydayDay);
    setRange(next);
    setAppliedRange(next);
  }
  function downloadCsv() {
    if (!report) return;
    const rows = [["Tanggal", "Jenis", "Keterangan", "Nominal (IDR)"], ...report.transactions.map((row) => [row.occurred_at, labelType(row.type), row.description, String(row.amount)])];
    const csv = rows.map((row) => row.map((field) => {
      const safe = /^[=+\-@]/.test(field) ? `'${field}` : field;
      return `"${safe.replaceAll('"', '""')}"`;
    }).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    link.download = `finora-report-${report.from}-${report.to}.csv`; link.click(); URL.revokeObjectURL(link.href);
  }
  async function downloadExcel() {
    if (!report) return;
    const { zipSync, strToU8 } = await import("fflate");
    const xmlEscape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
    const makeSheet = (rows: (string | number)[][]) => {
      const content = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
        let column = ""; let number = columnIndex + 1;
        while (number > 0) { const remainder = (number - 1) % 26; column = String.fromCharCode(65 + remainder) + column; number = Math.floor((number - 1) / 26); }
        const cell = `${column}${rowIndex + 1}`;
        return typeof value === "number" ? `<c r="${cell}"><v>${value}</v></c>` : `<c r="${cell}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`;
      }).join("")}</row>`).join("");
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${content}</sheetData></worksheet>`;
    };
    const transactionRows = [["Tanggal", "Jenis", "Keterangan", "Nominal (IDR)"], ...report.transactions.map((row) => [row.occurred_at, labelType(row.type), row.description, Number(row.amount)])];
    const categoryRows = [["Kategori", "Jenis", "Nominal (IDR)"], ...report.categories.map((row) => [row.name, labelType(row.type), row.amount])];
    const files = {
      "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
      "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Transaksi" sheetId="1" r:id="rId1"/><sheet name="Kategori" sheetId="2" r:id="rId2"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'),
      "xl/worksheets/sheet1.xml": strToU8(makeSheet(transactionRows)),
      "xl/worksheets/sheet2.xml": strToU8(makeSheet(categoryRows)),
    };
    const bytes = zipSync(files, { level: 6 });
    const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const link = document.createElement("a");
    link.href = url; link.download = `finora-report-${report.from}-${report.to}.xlsx`; link.click(); URL.revokeObjectURL(url);
  }
  async function downloadPdf() {
    if (!report) return;
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    pdf.setFontSize(18); pdf.text("Laporan Keuangan Finora", 14, 20);
    pdf.setFontSize(10); pdf.text(`${report.from} sampai ${report.to}`, 14, 28);
    pdf.setFontSize(12); pdf.text(`Total pemasukan: ${formatIDR(report.income)}`, 14, 42);
    pdf.text(`Total pengeluaran: ${formatIDR(report.expense)}`, 14, 50);
    pdf.text(`Arus kas bersih: ${formatIDR(report.net)}`, 14, 58);
    pdf.text(`Rasio menabung: ${report.savingRate === null ? "Tidak tersedia" : `${report.savingRate.toFixed(1)}%`}`, 14, 66);
    pdf.setFontSize(11); pdf.text("Transaksi", 14, 82);
    let y = 90;
    for (const row of report.transactions.slice(0, 30)) {
      const line = `${row.occurred_at.slice(0, 10)}  ${labelType(row.type)}  ${row.description}  ${formatIDR(row.amount)}`;
      const wrapped = pdf.splitTextToSize(line, 180);
      if (y + wrapped.length * 5 > 280) { pdf.addPage(); y = 20; }
      pdf.text(wrapped, 14, y); y += wrapped.length * 5 + 2;
    }
    pdf.save(`finora-report-${report.from}-${report.to}.pdf`);
  }

  return <div className="space-y-6">
    <div><p className="mb-1 text-sm text-slate-500">Analisis / Laporan</p><h1 className="text-2xl font-semibold">Laporan dan analisis</h1><p className="mt-1 text-sm text-slate-400">Pahami tren keuangan untuk mengambil keputusan yang tepat.</p></div>
    <section className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-wrap gap-2">{[["today", "Hari ini"], ["week", "Minggu ini"], ["month", "Siklus gajian ini"], ["last_month", "Siklus gajian lalu"], ["year", "Tahun ini"]].map(([value, label]) => <button key={value} onClick={() => choosePeriod(value)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 transition hover:border-emerald-400/30 hover:text-emerald-200">{label}</button>)}</div>
      <div className="flex flex-wrap items-end gap-2"><label className="text-[11px] text-slate-500">Dari<input type="date" value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} className="mt-1 block rounded-md border border-white/10 bg-[#0a0f14] px-2 py-1.5 text-xs text-slate-300"/></label><label className="text-[11px] text-slate-500">Sampai<input type="date" value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} className="mt-1 block rounded-md border border-white/10 bg-[#0a0f14] px-2 py-1.5 text-xs text-slate-300"/></label><button onClick={() => setAppliedRange(range)} className="rounded-lg bg-white/[0.07] px-3 py-2 text-xs text-slate-200 hover:bg-white/10">Terapkan</button></div>
    </section>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {report && <>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Total pemasukan", report.income, "text-emerald-300"], ["Total pengeluaran", report.expense, "text-rose-300"], ["Arus kas bersih", report.net, report.net >= 0 ? "text-emerald-300" : "text-rose-300"], ["Rasio menabung", report.savingRate === null ? "Tidak tersedia" : `${report.savingRate.toFixed(1)}%`, "text-violet-300"]].map(([title, value, color]) => <article key={String(title)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><p className="text-sm text-slate-400">{title}</p><p className={`mt-4 text-xl font-semibold ${color}`}>{typeof value === "number" ? formatIDR(value) : value}</p></article>)}</section>
      <section className="grid gap-5 xl:grid-cols-3">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Pemasukan dan pengeluaran</h2><p className="mt-1 text-xs text-slate-500">Arus kas harian pada periode yang dipilih</p><div className="mt-5 h-64">{report.byDay.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={report.byDay}><CartesianGrid stroke="rgba(148,163,184,.1)" vertical={false}/><XAxis dataKey="date" tick={{ fill: "#82909e", fontSize: 10 }}/><YAxis tick={{ fill: "#82909e", fontSize: 10 }} tickFormatter={(value) => `${Math.round(value / 1000)}k`}/><Tooltip formatter={(value) => formatIDR(Number(value))} contentStyle={{ background: "#111820", border: "1px solid rgba(148,163,184,.16)", borderRadius: 12 }}/><Legend/><Bar dataKey="income" name="Pemasukan" fill="#31d6a0" radius={[4,4,0,0]}/><Bar dataKey="expense" name="Pengeluaran" fill="#fb7185" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-slate-500">Tidak ada transaksi pada periode ini.</div>}</div></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Pengeluaran per kategori</h2><p className="mt-1 text-xs text-slate-500">Rincian pengeluaran pada periode yang dipilih</p><div className="mt-5 h-64">{report.categories.filter((item) => item.type === "expense").length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={report.categories.filter((item) => item.type === "expense")} dataKey="amount" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>{report.categories.filter((item) => item.type === "expense").map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]}/>)}</Pie><Tooltip formatter={(value) => formatIDR(Number(value))} contentStyle={{ background: "#111820", border: "1px solid rgba(148,163,184,.16)", borderRadius: 12 }}/><Legend/></PieChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-slate-500">Tidak ada pengeluaran pada periode ini.</div>}</div></article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Pemasukan per kategori</h2><p className="mt-1 text-xs text-slate-500">Rincian pemasukan pada periode yang dipilih</p><div className="mt-5 h-64">{report.categories.filter((item) => item.type === "income").length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={report.categories.filter((item) => item.type === "income")} dataKey="amount" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>{report.categories.filter((item) => item.type === "income").map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]}/>)}</Pie><Tooltip formatter={(value) => formatIDR(Number(value))} contentStyle={{ background: "#111820", border: "1px solid rgba(148,163,184,.16)", borderRadius: 12 }}/><Legend/></PieChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-slate-500">Tidak ada pemasukan pada periode ini.</div>}</div></article>
      </section>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Perbandingan bulanan</h2><p className="mt-1 text-xs text-slate-500">Dibandingkan dengan siklus gajian sebelumnya</p><div className="mt-4 grid gap-4 sm:grid-cols-3">{[["Pemasukan", report.comparison.income], ["Pengeluaran", report.comparison.expense], ["Arus kas bersih", report.comparison.net]].map(([label, amount]) => <div key={String(label)} className="rounded-lg bg-white/[0.03] p-4"><p className="text-xs text-slate-500">{label}</p><p className={`mt-2 text-lg font-semibold ${label === "Pemasukan" ? "text-emerald-300" : label === "Pengeluaran" ? "text-rose-300" : Number(amount) >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{formatIDR(Number(amount))}</p></div>)}</div></section>
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><div><h2 className="font-medium">Ekspor laporan</h2><p className="mt-1 text-xs text-slate-500">Unduh laporan untuk rentang tanggal yang dipilih.</p></div><div className="flex flex-wrap gap-2"><button onClick={downloadCsv} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><Download size={14}/> CSV</button><button onClick={() => downloadExcel().catch((reason) => setError(reason.message))} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><FileSpreadsheet size={14}/> Excel</button><button onClick={() => downloadPdf().catch((reason) => setError(reason.message))} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"><FileText size={14}/> PDF</button></div></section>
    </>}
  </div>;
}
