import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Plus, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { calculateSavingRate, formatIDR, getPeriodRange } from "@/lib/finance";
import { CashflowChart } from "@/components/cashflow-chart";
import { DashboardPeriodSelector } from "@/components/dashboard-period-selector";
import { DailyFinancialWisdom } from "@/components/daily-financial-wisdom";
import { FinancialVisualizations } from "@/components/financial-visualizations";

type Transaction = {
  id: string; type: "income" | "expense" | "transfer"; amount: number; description: string;
  occurred_at: string; category: { name: string } | null; account: { name: string } | null;
};
type BudgetItem = { id: string; name: string; amount: number; category_id: string | null; category: { name: string } | null; spent: number };
type GoalItem = { id: string; name: string; target_amount: number; current_amount: number; deadline: string | null };

const iconStyles = {
  income: "bg-emerald-400/10 text-emerald-300",
  expense: "bg-rose-400/10 text-rose-300",
  transfer: "bg-sky-400/10 text-sky-300",
};

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const params = await searchParams;
  const periods = ["today", "week", "month", "last_month", "year"] as const;
  const selectedPeriod = periods.includes(params.period as (typeof periods)[number]) ? params.period as (typeof periods)[number] : "month";
  const selectedPeriodLabel = {
    today: "hari ini",
    week: "7 hari terakhir",
    month: "siklus gajian ini",
    last_month: "siklus gajian lalu",
    year: "tahun ini",
  }[selectedPeriod];
  const supabase = await createClient();
  let income = 0;
  let expense = 0;
  let savings = 0;
  let balance = 0;
  let transactions: Transaction[] = [];
  let chartData: { label: string; income: number; expense: number }[] = [];
  let budgetItems: BudgetItem[] = [];
  let goalItems: GoalItem[] = [];
  let dataError: string | null = null;
  let configured = Boolean(supabase);

  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: profile, error: profileError } = await supabase.from("profiles").select("payday_day").eq("user_id", user.id).maybeSingle();
      const paydayDay = Number(profile?.payday_day ?? 1);
      const { start, end } = getPeriodRange(selectedPeriod === "week" ? "last7" : selectedPeriod, new Date(), paydayDay);
      const payCycles = [getPeriodRange("month", new Date(), paydayDay)];
      while (payCycles.length < 6) {
        const previousCycle = getPeriodRange("month", new Date(new Date(payCycles[payCycles.length - 1].start).getTime() - 1), paydayDay);
        payCycles.push(previousCycle);
      }
      const chartStart = payCycles[payCycles.length - 1].start;
      const chartEnd = payCycles[0].end;
      const currentDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
      const payCycle = getPeriodRange("month", new Date(), paydayDay);
      const [{ data: totals, error: totalsError }, { data: recentRows, error: recentError }, { data: yearRows, error: chartError }, { data: goals, error: goalsError }, { data: budgets, error: budgetsError }, { data: budgetExpenses, error: spendingError }] = await Promise.all([
        supabase.rpc("get_financial_totals", { p_start: start, p_end: end }),
        supabase.from("transactions").select("id,type,amount,description,occurred_at,category:categories(name),account:accounts!transactions_user_id_account_id_fkey(name)").eq("status", "active").eq("counts_toward_personal_totals", true).order("occurred_at", { ascending: false }).limit(6),
        supabase.from("transactions").select("type,amount,occurred_at").eq("status", "active").eq("counts_toward_personal_totals", true).gte("occurred_at", chartStart).lte("occurred_at", chartEnd).order("occurred_at"),
        supabase.from("savings_goals").select("id,name,target_amount,current_amount,deadline"),
        supabase.from("budgets").select("id,name,amount,category_id,category:categories(name)").lte("period_start", currentDay).gte("period_end", currentDay),
        supabase.from("transactions").select("amount,category_id,occurred_at").eq("type", "expense").eq("status", "active").eq("counts_toward_personal_totals", true).gte("occurred_at", payCycle.start).lte("occurred_at", payCycle.end),
      ]);
      const totalsRow = totals?.[0];
      income = Number(totalsRow?.total_income ?? 0);
      expense = Number(totalsRow?.total_expense ?? 0);
      balance = Number(totalsRow?.total_balance ?? 0);
      savings = Number(totalsRow?.total_savings ?? 0);
      dataError = profileError?.message ?? totalsError?.message ?? recentError?.message ?? chartError?.message ?? goalsError?.message ?? budgetsError?.message ?? spendingError?.message ?? null;
      budgetItems = (budgets ?? []).map((budget) => ({
        ...budget,
        spent: (budgetExpenses ?? []).filter((row) => !budget.category_id || budget.category_id === row.category_id).reduce((sum, row) => sum + Number(row.amount), 0),
      })) as unknown as BudgetItem[];
      goalItems = (goals ?? []) as unknown as GoalItem[];
      transactions = (recentRows ?? []) as unknown as Transaction[];
      chartData = [...payCycles].reverse().map((cycle) => {
        const startTime = new Date(cycle.start).getTime();
        const endTime = new Date(cycle.end).getTime();
        const monthRows = (yearRows ?? []).filter((row) => {
          const time = new Date(row.occurred_at).getTime();
          return time >= startTime && time <= endTime;
        });
        const dateLabel = (value: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
        return {
          label: `${dateLabel(cycle.start)}–${dateLabel(cycle.end)}`,
          income: monthRows.filter((row) => row.type === "income").reduce((sum, row) => sum + Number(row.amount), 0),
          expense: monthRows.filter((row) => row.type === "expense").reduce((sum, row) => sum + Number(row.amount), 0),
        };
      });
    } else {
      configured = false;
    }
  }

  const cards = [
    { title: "Total Saldo", value: balance, icon: Wallet, color: "text-sky-300", change: "Dari seluruh rekening" },
    { title: "Total Pemasukan", value: income, icon: ArrowDownLeft, color: "text-emerald-300", change: "Periode yang dipilih" },
    { title: "Total Pengeluaran", value: expense, icon: ArrowUpRight, color: "text-rose-300", change: "Periode yang dipilih" },
    { title: "Total Tabungan", value: savings, icon: Wallet, color: "text-emerald-300", change: "Dari seluruh target tabungan" },
    { title: "Rasio Tabungan", value: calculateSavingRate(income, expense), icon: ArrowRight, color: "text-violet-300", change: "Dari pemasukan Anda" },
  ];

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="mb-1 text-sm text-slate-500">Ringkasan / Dasbor</p><h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Senang bertemu kembali</h1><p className="mt-1 text-sm text-slate-400">Ringkasan keuangan Anda untuk {selectedPeriodLabel}.</p></div>
        <Link href="/transactions?new=1" className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] transition hover:bg-emerald-300"><Plus size={17}/> Tambah transaksi</Link>
      </div>
      {!configured && <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-100">Hubungkan Supabase dengan mengisi variabel lingkungan di <code>.env.local</code>. Data keuangan contoh tidak ditampilkan.</div>}
      {dataError && <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200">Gagal memuat seluruh data keuangan: {dataError}</div>}
      {configured && <DailyFinancialWisdom/>}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map(({ title, value, icon: Icon, color, change }) => (
          <article key={title} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-white/15">
            <div className="flex items-start justify-between"><p className="text-sm text-slate-400">{title}</p><span className={`grid size-9 place-items-center rounded-lg bg-white/[0.04] ${color}`}><Icon size={17}/></span></div>
            <p className="mt-5 text-2xl font-semibold tracking-tight text-white">{value === null ? "Tidak tersedia" : title === "Rasio Tabungan" ? `${Number(value).toFixed(1)}%` : formatIDR(Number(value))}</p>
            <p className="mt-1 text-xs text-slate-500">{title === "Total Pemasukan" || title === "Total Pengeluaran" ? `Periode terpilih · ${selectedPeriodLabel}` : change}</p>
          </article>
        ))}
      </section>
      <section className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-medium text-slate-100">Arus kas</h2><p className="mt-1 text-xs text-slate-500">Pemasukan dan pengeluaran · 6 bulan terakhir</p></div><DashboardPeriodSelector period={selectedPeriod}/></div>
          <CashflowChart data={chartData}/>
        </article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-medium text-slate-100">Transaksi terbaru</h2><p className="mt-1 text-xs text-slate-500">Aktivitas keuangan terkini</p></div><Link href="/transactions" className="text-xs text-emerald-300 hover:text-emerald-200">Lihat semua <ArrowRight className="ml-1 inline" size={13}/></Link></div>
          {transactions.length === 0 ? <div className="grid min-h-56 place-items-center text-center"><div><span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-white/[0.04] text-slate-500"><Wallet size={19}/></span><p className="text-sm text-slate-300">Belum ada transaksi</p><p className="mt-1 text-xs text-slate-500">Tambahkan transaksi pertama Anda untuk memulai.</p><Link href="/transactions?new=1" className="mt-3 inline-block text-xs font-medium text-emerald-300">Tambah transaksi</Link></div></div> : <div className="divide-y divide-white/[0.06]">
            {transactions.map((transaction) => <div key={transaction.id} className="flex items-center gap-3 py-3.5">
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${iconStyles[transaction.type]}`}>{transaction.type === "income" ? <ArrowDownLeft size={16}/> : transaction.type === "expense" ? <ArrowUpRight size={16}/> : <ArrowRight size={16}/>}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-200">{transaction.description}</p><p className="mt-0.5 truncate text-xs text-slate-500">{transaction.category?.name ?? transaction.account?.name ?? "Transfer"} · {new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" }).format(new Date(transaction.occurred_at))}</p></div>
              <p className={`shrink-0 text-sm font-medium ${transaction.type === "income" ? "text-emerald-300" : transaction.type === "expense" ? "text-slate-200" : "text-sky-300"}`}>{transaction.type === "income" ? "+" : transaction.type === "expense" ? "−" : ""}{formatIDR(transaction.amount)}</p>
            </div>)}
          </div>}
        </article>
      </section>
      <section className="grid gap-5 xl:grid-cols-2">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-medium">Ringkasan anggaran</h2><p className="mt-1 text-xs text-slate-500">Pengeluaran sejak tanggal gajian</p></div><Link href="/budget" className="text-xs text-emerald-300 hover:text-emerald-200">Kelola anggaran</Link></div>
          {budgetItems.length ? <div className="space-y-4">{budgetItems.slice(0, 4).map((budget) => {
            const percent = budget.amount > 0 ? Math.min(budget.spent / budget.amount * 100, 100) : 0;
            return <div key={budget.id}><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm text-slate-300">{budget.name}</p><p className="mt-0.5 text-xs text-slate-500">{budget.category?.name ?? "Semua pengeluaran"}</p></div><p className="shrink-0 text-xs text-slate-400">{formatIDR(budget.spent)} <span className="text-slate-600">/ {formatIDR(budget.amount)}</span></p></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full rounded-full ${percent >= 100 ? "bg-rose-400" : percent >= 80 ? "bg-amber-300" : "bg-emerald-400"}`} style={{ width: `${percent}%` }}/></div></div>;
          })}</div> : <div className="grid min-h-32 place-items-center text-center"><div><p className="text-sm text-slate-300">Belum ada anggaran aktif</p><Link href="/budget" className="mt-2 inline-block text-xs text-emerald-300">Buat anggaran</Link></div></div>}
        </article>
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-medium">Target tabungan</h2><p className="mt-1 text-xs text-slate-500">Progres menuju target Anda</p></div><Link href="/goals" className="text-xs text-emerald-300 hover:text-emerald-200">Lihat target</Link></div>
          {goalItems.length ? <div className="space-y-4">{goalItems.slice(0, 4).map((goal) => {
            const percent = Math.min(Number(goal.current_amount) / Number(goal.target_amount) * 100, 100);
            return <div key={goal.id}><div className="flex items-center justify-between gap-3"><p className="truncate text-sm text-slate-300">{goal.name}</p><p className="shrink-0 text-xs text-slate-400">{percent.toFixed(0)}%</p></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${percent}%` }}/></div><p className="mt-1 text-right text-[11px] text-slate-500">{formatIDR(goal.current_amount)} / {formatIDR(goal.target_amount)}</p></div>;
          })}</div> : <div className="grid min-h-32 place-items-center text-center"><div><p className="text-sm text-slate-300">Belum ada target tabungan</p><Link href="/goals" className="mt-2 inline-block text-xs text-emerald-300">Buat target tabungan</Link></div></div>}
        </article>
      </section>
      <FinancialVisualizations/>
    </div>
  );
}
