"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatIDR } from "@/lib/finance";

type CalendarData = { date: string; income: number; expense: number }[];
type Transaction = { id: string; type: string; amount: number; description: string; occurred_at: string };
type FundSchedule = { id: string; due_date: string; scheduled_amount: number; installment_number: number; status: string; fund_name: string; allocation_name: string; recipient: string | null };
const weekdays = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

export function CalendarManager() {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [days, setDays] = useState<CalendarData>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [fundSchedules, setFundSchedules] = useState<FundSchedule[]>([]);
  const [error, setError] = useState("");

  const monthString = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  useEffect(() => {
    const from = `${monthString}-01`;
    const to = new Date(month.getFullYear(), month.getMonth() + 1, 0).toISOString().slice(0, 10);
    fetch(`/api/reports?from=${from}&to=${to}`).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Kalender tidak dapat dimuat.");
      setDays(data.byDay); setTransactions(data.transactions); setFundSchedules(data.fundSchedules ?? []);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Kalender tidak dapat dimuat."));
  }, [month, monthString]);

  const leading = (month.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = useMemo(() => [...Array(leading).fill(null), ...Array.from({ length: dayCount }, (_, index) => index + 1)], [leading, dayCount]);
  const dailyMap = new Map(days.map((day) => [day.date.slice(8, 10), day]));
  const fundScheduleMap = new Map<string, FundSchedule[]>();
  for (const schedule of fundSchedules) {
    const key = schedule.due_date.slice(8, 10);
    fundScheduleMap.set(key, [...(fundScheduleMap.get(key) ?? []), schedule]);
  }
  const title = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(month);

  return <div className="space-y-6">
    <div><p className="mb-1 text-sm text-slate-500">Analisis / Kalender keuangan</p><h1 className="text-2xl font-semibold">Kalender keuangan</h1><p className="mt-1 text-sm text-slate-400">Lihat pergerakan keuangan Anda sepanjang bulan.</p></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] p-4"><button aria-label="Bulan sebelumnya" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-lg p-2 text-slate-400 hover:bg-white/5"><ChevronLeft size={18}/></button><h2 className="font-medium capitalize">{title}</h2><button aria-label="Bulan berikutnya" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-lg p-2 text-slate-400 hover:bg-white/5"><ChevronRight size={18}/></button></div>
      <div className="grid grid-cols-7 border-b border-[var(--border)]">{weekdays.map((day) => <p key={day} className="py-3 text-center text-[11px] font-medium text-slate-500">{day}</p>)}</div>
      <div className="grid grid-cols-7">{cells.map((day, index) => {
        const info = day ? dailyMap.get(String(day).padStart(2, "0")) : undefined;
        const today = Boolean(day && new Date().getFullYear() === month.getFullYear() && new Date().getMonth() === month.getMonth() && new Date().getDate() === day);
        return <div key={index} className="min-h-[74px] border-b border-r border-white/[0.04] p-1.5 sm:min-h-[110px] sm:p-3">
          {day && <><span className={`grid size-6 place-items-center rounded-full text-xs ${today ? "bg-emerald-400 font-semibold text-[#07120f]" : "text-slate-400"}`}>{day}</span>{info && <div className="mt-1 space-y-0.5 sm:mt-2">{info.income > 0 && <p className="truncate text-[9px] text-emerald-300 sm:text-xs">+{formatIDR(info.income)}</p>}{info.expense > 0 && <p className="truncate text-[9px] text-rose-300 sm:text-xs">−{formatIDR(info.expense)}</p>}</div>}{fundScheduleMap.get(String(day).padStart(2, "0"))?.slice(0, 1).map((schedule) => <p key={schedule.id} className="mt-1 truncate text-[8px] text-amber-300 sm:text-[10px]" title={`${schedule.allocation_name}: ${formatIDR(schedule.scheduled_amount)}`}>◎ {formatIDR(schedule.scheduled_amount)}</p>)}</>}
        </div>;
      })}</div>
    </section>
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Jadwal pembayaran dana bulan ini</h2>{fundSchedules.length ? <div className="mt-3 divide-y divide-white/[0.05]">{fundSchedules.map((schedule) => <div key={schedule.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm text-slate-200">{schedule.recipient || schedule.allocation_name} · {schedule.fund_name}</p><p className="mt-1 text-xs text-slate-500">{schedule.due_date} · Pembayaran {schedule.installment_number} · {schedule.status === "paid" ? "Sudah dibayar" : "Terjadwal"}</p></div><p className={`text-sm ${schedule.status === "paid" ? "text-emerald-300" : "text-amber-300"}`}>{formatIDR(schedule.scheduled_amount)}</p></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Tidak ada jadwal pembayaran dana pada bulan ini.</p>}</section>
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Transaksi bulan ini</h2>{transactions.length ? <div className="mt-3 divide-y divide-white/[0.05]">{transactions.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm text-slate-200">{item.description}</p><p className="mt-1 text-xs text-slate-500">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(item.occurred_at))}</p></div><p className={`text-sm ${item.type === "income" ? "text-emerald-300" : item.type === "expense" ? "text-slate-300" : "text-sky-300"}`}>{formatIDR(item.amount)}</p></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Belum ada transaksi yang dicatat bulan ini.</p>}</section>
  </div>;
}
