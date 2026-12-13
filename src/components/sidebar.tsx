"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, ArrowLeftRight, Bot, CalendarDays, ChartNoAxesCombined, CircleDollarSign,
  LayoutDashboard, Menu, Settings, Tag, Target, Wallet, X,
} from "lucide-react";
import { useState } from "react";

const groups = [
  { title: "RINGKASAN", links: [
    { href: "/", label: "Dasbor", icon: LayoutDashboard },
    { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
    { href: "/accounts", label: "Rekening", icon: Wallet },
    { href: "/categories", label: "Kategori", icon: Tag },
  ]},
  { title: "PERENCANAAN KEUANGAN", links: [
    { href: "/budget", label: "Anggaran", icon: CircleDollarSign },
    { href: "/goals", label: "Target Tabungan", icon: Target },
    { href: "/recurring", label: "Transaksi Berulang", icon: CalendarDays },
  ]},
  { title: "ANALISIS", links: [
    { href: "/reports", label: "Laporan", icon: ChartNoAxesCombined },
    { href: "/calendar", label: "Kalender Keuangan", icon: CalendarDays },
    { href: "/insights", label: "Wawasan Keuangan", icon: Activity },
  ]},
];

function NavContent({ close }: { close?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      <Link href="/" className="flex items-center gap-2 border-b border-[var(--border)] px-6 py-5 text-lg font-semibold tracking-tight" onClick={close}>
        <span className="grid size-8 place-items-center rounded-lg bg-emerald-400/10 text-emerald-300"><Wallet size={18}/></span>
        Finora
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {groups.map((group) => (
          <section key={group.title}>
            <p className="px-3 pb-2 text-[10px] font-semibold tracking-[0.16em] text-emerald-300">{group.title}</p>
            <div className="space-y-1">
              {group.links.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} onClick={close} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${pathname === href ? "bg-emerald-400/10 text-emerald-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}>
                  <Icon size={16}/>{label}
                </Link>
              ))}
            </div>
          </section>
        ))}
        <div className="border-t border-[var(--border)] pt-4">
          {[{ href: "/telegram", label: "Bot Telegram", icon: Bot }, { href: "/settings", label: "Pengaturan", icon: Settings }].map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} onClick={close} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${pathname === href ? "bg-emerald-400/10 text-emerald-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}><Icon size={16}/>{label}</Link>
          ))}
        </div>
      </nav>
      <div className="border-t border-[var(--border)] px-5 py-4 text-xs text-slate-500">Fokus pada keuangan Anda.</div>
    </>
  );
}

export function Sidebar() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button aria-label="Buka navigasi" onClick={() => setOpen(true)} className="fixed left-4 top-4 z-40 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-slate-200 lg:hidden"><Menu size={19}/></button>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[var(--border)] bg-[#0c1117] lg:flex"><NavContent/></aside>
      {open && <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setOpen(false)}>
        <aside className="flex h-full w-72 flex-col border-r border-[var(--border)] bg-[#0c1117]" onClick={(event) => event.stopPropagation()}>
          <button aria-label="Tutup navigasi" onClick={() => setOpen(false)} className="absolute right-4 top-4 rounded-lg p-2 text-slate-400"><X size={18}/></button>
          <NavContent close={() => setOpen(false)}/>
        </aside>
      </div>}
    </>
  );
}
