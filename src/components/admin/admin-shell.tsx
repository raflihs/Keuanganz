"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  Activity, BarChart3, Bot, BriefcaseBusiness, Database, HardDrive, LayoutDashboard,
  ListChecks, LogOut, ShieldCheck, Settings, Sparkles, Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { signOut } from "@/app/actions/auth";

const links: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/database", label: "Database", icon: Database },
  { href: "/admin/integrity", label: "Data Integrity", icon: Database },
  { href: "/admin/storage", label: "Storage", icon: HardDrive },
  { href: "/admin/backup", label: "Backup & Recovery", icon: HardDrive },
  { href: "/admin/users", label: "User Management", icon: Users },
  { href: "/admin/adoption", label: "Feature Adoption", icon: BarChart3 },
  { href: "/admin/support", label: "Customer Support", icon: Activity },
  { href: "/admin/analytics", label: "User Analytics", icon: BarChart3 },
  { href: "/admin/activity", label: "Activity Logs", icon: Activity },
  { href: "/admin/api", label: "API Monitoring", icon: BriefcaseBusiness },
  { href: "/admin/gemini", label: "Gemini Usage", icon: Sparkles },
  { href: "/admin/security", label: "Security", icon: ShieldCheck },
  { href: "/admin/suspicious", label: "Suspicious Activity", icon: ShieldCheck },
  { href: "/admin/admin-audit", label: "Admin Access History", icon: Activity },
  { href: "/admin/telegram", label: "Telegram", icon: Bot },
  { href: "/admin/jobs", label: "Background Jobs", icon: ListChecks },
  { href: "/admin/feature-flags", label: "Feature Flags", icon: Settings },
  { href: "/admin/incidents", label: "Incident Management", icon: ShieldCheck },
  { href: "/admin/maintenance", label: "Maintenance Mode", icon: Settings },
  { href: "/admin/environment", label: "Environment Inspector", icon: Activity },
  { href: "/admin/deployment", label: "Deployment History", icon: BriefcaseBusiness },
  { href: "/admin/migrations", label: "Migration History", icon: Database },
  { href: "/admin/privacy", label: "Data Privacy", icon: ShieldCheck },
  { href: "/admin/ai-analyst", label: "AI System Analyst", icon: Sparkles },
  { href: "/admin/ai-reports", label: "AI Daily Reports", icon: Sparkles },
  { href: "/admin/settings", label: "System Settings", icon: Settings },
];

export function AdminShell({ role, children }: { role: string; children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-[100dvh] bg-[#090d12] text-slate-100 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-800/80 bg-[#0c1117] lg:flex">
        <Link href="/admin" className="flex h-[72px] items-center gap-3 border-b border-slate-800 px-5">
          <span className="grid size-9 place-items-center rounded-lg border border-cyan-400/20 bg-cyan-400/10 text-cyan-300"><ShieldCheck size={18}/></span>
          <div><p className="font-semibold">Finora Admin</p><p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">{role}</p></div>
        </Link>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          {links.map(({ href, label, icon: Icon }) => {
            const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
            return <Link key={href} href={href} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${active ? "bg-cyan-400/10 text-cyan-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}><Icon size={16}/>{label}</Link>;
          })}
        </nav>
        <div className="border-t border-slate-800 p-3">
          <Link href="/" className="block rounded-lg px-3 py-2 text-xs text-slate-500 hover:text-slate-200">Kembali ke aplikasi</Link>
          <form action={signOut}><button className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"><LogOut size={14}/> Keluar</button></form>
        </div>
      </aside>
      <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-slate-800/80 bg-[#090d12]/90 px-4 backdrop-blur-xl sm:px-7">
        <div><p className="text-sm font-medium">System &amp; User Analytics</p><p className="text-xs text-slate-500">Monitoring administratif Finora</p></div>
        <span className="rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-1.5 text-xs text-cyan-200">Server protected</span>
      </header>
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-7 sm:py-8">{children}</main>
    </div>
  );
}
