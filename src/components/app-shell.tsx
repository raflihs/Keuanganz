import { Sidebar } from "@/components/sidebar";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { LogOut, Sparkles } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { RealtimeSync } from "@/components/realtime-sync";
import { PwaInstallButton } from "@/components/pwa-install-button";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  let userId: string | null = null;
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    userId = user.id;
  }

  return (
    <div className="min-h-[100dvh] lg:pl-64">
      <Sidebar/>
      {userId && <RealtimeSync userId={userId}/>}
      <header className="sticky top-0 z-20 flex min-h-[calc(68px+env(safe-area-inset-top))] items-center justify-between border-b border-[var(--border)] bg-[#090d12]/90 px-5 pt-[env(safe-area-inset-top)] pl-16 backdrop-blur-xl sm:px-8 sm:pl-20 lg:pl-8">
        <div><p className="text-sm font-medium text-slate-200">Keuangan Pribadi</p><p className="hidden text-xs text-slate-500 sm:block">Pandangan keuangan yang lebih jelas</p></div>
        <div className="flex items-center gap-2 sm:gap-3"><PwaInstallButton/><span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-1.5 text-xs text-emerald-200 sm:flex"><Sparkles size={13}/> Keuangan Anda, lebih sederhana</span>
          <form action={signOut}><button className="rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-slate-200" aria-label="Keluar"><LogOut size={17}/></button></form>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-8 lg:pb-8">{children}</main>
    </div>
  );
}
