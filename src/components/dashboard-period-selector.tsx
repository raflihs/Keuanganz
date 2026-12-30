"use client";

import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";

const periods = [["today", "Hari ini"], ["week", "7 hari terakhir"], ["month", "Siklus gajian ini"], ["last_month", "Siklus gajian lalu"], ["year", "Tahun ini"]];

export function DashboardPeriodSelector({ period }: { period: string }) {
  const router = useRouter();
  return <div className="flex items-center gap-2"><CalendarDays size={14} className="text-slate-500"/><select aria-label="Rentang tanggal dasbor" value={period} onChange={(event) => router.push(`/?period=${event.target.value}`)} className="rounded-md border border-[var(--border)] bg-[#0a0f14] px-2.5 py-1.5 text-xs text-slate-300">{periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>;
}
