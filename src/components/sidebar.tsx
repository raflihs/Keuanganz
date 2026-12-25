"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, ArrowLeftRight, Bot, CalendarDays, ChartNoAxesCombined, CircleDollarSign, HandCoins,
  LayoutDashboard, LifeBuoy, Menu, Settings, ShieldCheck, Sparkles, Tag, Target, Wallet, X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { defaultFeaturePreferences, type FeatureKey, type FeaturePreferences } from "@/lib/feature-preferences";

const groups: { title: string; links: { href: string; label: string; icon: LucideIcon; feature?: FeatureKey }[] }[] = [
  { title: "RINGKASAN", links: [
    { href: "/", label: "Dasbor", icon: LayoutDashboard },
    { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
    { href: "/accounts", label: "Rekening", icon: Wallet },
    { href: "/categories", label: "Kategori", icon: Tag },
  ]},
  { title: "PERENCANAAN KEUANGAN", links: [
    { href: "/budget", label: "Anggaran", icon: CircleDollarSign },
    { href: "/funds", label: "Manajemen Dana", icon: HandCoins },
    { href: "/goals", label: "Target Tabungan", icon: Target },
    { href: "/recurring", label: "Transaksi Berulang", icon: CalendarDays },
    { href: "/purchase-decision", label: "Keputusan Pembelian", icon: CircleDollarSign, feature: "purchase_decision" },
  ]},
  { title: "ANALISIS", links: [
    { href: "/reports", label: "Laporan", icon: ChartNoAxesCombined },
    { href: "/calendar", label: "Kalender Keuangan", icon: CalendarDays },
    { href: "/insights", label: "Wawasan Keuangan", icon: Activity },
    { href: "/wrapped", label: "Monthly Wrapped", icon: Sparkles, feature: "monthly_wrapped" },
  ]},
];

const mobileLinks = [
  { href: "/", label: "Beranda", icon: LayoutDashboard },
  { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { href: "/funds", label: "Dana", icon: HandCoins },
  { href: "/reports", label: "Laporan", icon: ChartNoAxesCombined },
];

function NavContent({ close, features, isAdmin }: { close?: () => void; features: FeaturePreferences; isAdmin: boolean }) {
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
              {group.links.filter((link) => !link.feature || features[link.feature]).map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} onClick={close} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${pathname === href ? "bg-emerald-400/10 text-emerald-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}>
                  <Icon size={16}/>{label}
                </Link>
              ))}
            </div>
          </section>
        ))}
        <div className="border-t border-[var(--border)] pt-4">
          {[{ href: "/support", label: "Bantuan", icon: LifeBuoy }, { href: "/telegram", label: "Bot Telegram", icon: Bot }, { href: "/settings", label: "Pengaturan", icon: Settings }].map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} onClick={close} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${pathname === href ? "bg-emerald-400/10 text-emerald-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}><Icon size={16}/>{label}</Link>
          ))}
          {isAdmin && <Link href="/admin" onClick={close} className={`mt-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${pathname.startsWith("/admin") ? "bg-cyan-400/10 text-cyan-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}><ShieldCheck size={16}/>Admin Dashboard</Link>}
        </div>
      </nav>
      <div className="border-t border-[var(--border)] px-5 py-4 text-xs text-slate-500">Fokus pada keuangan Anda.</div>
    </>
  );
}

function MobileNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigasi utama" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-[var(--border)] bg-[#0c1117]/95 px-1 pt-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
      {mobileLinks.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return <Link key={href} href={href} aria-current={active ? "page" : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-medium transition ${active ? "text-emerald-300" : "text-slate-500 hover:text-slate-200"}`}>
          <Icon size={19} strokeWidth={active ? 2.4 : 1.8}/><span>{label}</span>
        </Link>;
      })}
    </nav>
  );
}

export function Sidebar() {
  const [open, setOpen] = useState(false);
  const [features, setFeatures] = useState<FeaturePreferences>(defaultFeaturePreferences);
  const [featureError, setFeatureError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => {
      fetch("/api/features").then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Pengaturan fitur tidak dapat dimuat.");
        if (active) { setFeatures(data.features); setFeatureError(""); }
      }).catch((reason: unknown) => {
        if (active) setFeatureError(reason instanceof Error ? reason.message : "Pengaturan fitur tidak dapat dimuat.");
      });
    };
    load();
    fetch("/api/admin/session", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (active) setIsAdmin(response.ok && Boolean(data.role));
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    window.addEventListener("finora:features-changed", load);
    return () => { active = false; window.removeEventListener("finora:features-changed", load); };
  }, []);
  return (
    <>
      <button aria-label="Buka navigasi" onClick={() => setOpen(true)} className="fixed left-4 top-[calc(1rem+env(safe-area-inset-top))] z-40 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-slate-200 lg:hidden"><Menu size={19}/></button>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[var(--border)] bg-[#0c1117] lg:flex"><NavContent features={features} isAdmin={isAdmin}/>{featureError && <p role="status" className="border-t border-[var(--border)] px-4 py-2 text-[10px] text-amber-300">{featureError}</p>}</aside>
      {open && <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setOpen(false)}>
        <aside className="flex h-full w-72 flex-col border-r border-[var(--border)] bg-[#0c1117] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" onClick={(event) => event.stopPropagation()}>
          <button aria-label="Tutup navigasi" onClick={() => setOpen(false)} className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] rounded-lg p-2 text-slate-400"><X size={18}/></button>
          <NavContent close={() => setOpen(false)} features={features} isAdmin={isAdmin}/>
          {featureError && <p role="status" className="border-t border-[var(--border)] px-4 py-2 text-[10px] text-amber-300">{featureError}</p>}
        </aside>
      </div>}
      <MobileNavigation/>
    </>
  );
}
