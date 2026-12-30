import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPeriodRange } from "@/lib/finance";

type ReportRow = {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number | string;
  description: string;
  occurred_at: string;
  category: unknown;
};

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const isDate = (value: string | null) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!isDate(from) || !isDate(to) || !from || !to || from > to) {
    return NextResponse.json({ error: "Masukkan rentang tanggal yang valid pada kolom mulai dan akhir." }, { status: 400 });
  }
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("payday_day")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError) return NextResponse.json({ error: profileError.message }, { status: 500 });
  const start = new Date(`${from}T00:00:00+07:00`).toISOString();
  const end = new Date(`${to}T23:59:59.999+07:00`).toISOString();
  const { data: scheduledPayments, error: scheduleError } = await supabase.from("fund_payment_schedules")
    .select("id,fund_id,allocation_id,installment_number,scheduled_amount,due_date,status")
    .eq("user_id", user.id)
    .neq("status", "cancelled")
    .gte("due_date", from)
    .lte("due_date", to)
    .order("due_date");
  if (scheduleError) return NextResponse.json({ error: scheduleError.message }, { status: 500 });
  const fundIds = [...new Set((scheduledPayments ?? []).map((item) => item.fund_id))];
  const allocationIds = [...new Set((scheduledPayments ?? []).map((item) => item.allocation_id))];
  const [{ data: funds, error: fundsError }, { data: allocations, error: allocationsError }] = await Promise.all([
    fundIds.length
      ? supabase.from("managed_funds").select("id,name").eq("user_id", user.id).in("id", fundIds)
      : Promise.resolve({ data: [], error: null }),
    allocationIds.length
      ? supabase.from("fund_allocations").select("id,name,recipient").eq("user_id", user.id).in("id", allocationIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (fundsError || allocationsError) return NextResponse.json({ error: fundsError?.message ?? allocationsError?.message }, { status: 500 });
  const fundNames = new Map((funds ?? []).map((fund) => [fund.id, fund.name]));
  const allocationById = new Map((allocations ?? []).map((allocation) => [allocation.id, allocation]));
  const fundScheduleDetails = (scheduledPayments ?? []).map((schedule) => ({
    ...schedule,
    fund_name: fundNames.get(schedule.fund_id) ?? "Dana",
    allocation_name: allocationById.get(schedule.allocation_id)?.name ?? "Alokasi",
    recipient: allocationById.get(schedule.allocation_id)?.recipient ?? null,
  }));
  const data: ReportRow[] = [];
  for (let offset = 0; offset <= 10000; offset += 1000) {
    const { data: batch, error } = await supabase.from("transactions").select("id,type,amount,description,occurred_at,category:categories(name)").eq("status", "active").eq("counts_toward_personal_totals", true).gte("occurred_at", start).lte("occurred_at", end).order("occurred_at").range(offset, offset + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (offset === 10000 && (batch?.length ?? 0) > 0) return NextResponse.json({ error: "Laporan ini memuat lebih dari 10.000 transaksi. Persempit rentang tanggal sebelum mengekspor." }, { status: 413 });
    data.push(...((batch ?? []) as unknown as ReportRow[]));
    if ((batch?.length ?? 0) < 1000) break;
  }

  const categories = new Map<string, { name: string; type: string; amount: number }>();
  const byDay = new Map<string, { date: string; income: number; expense: number }>();
  let income = 0; let expense = 0;
  for (const transaction of data ?? []) {
    const amount = Number(transaction.amount);
    if (transaction.type === "income") income += amount;
    if (transaction.type === "expense") expense += amount;
    if (transaction.type !== "transfer") {
      const joinedCategory = transaction.category as unknown as { name: string } | { name: string }[] | null;
      const category = Array.isArray(joinedCategory) ? joinedCategory[0]?.name : joinedCategory?.name;
      const name = category ?? "Lainnya";
      const key = `${transaction.type}:${name}`;
      const existing = categories.get(key);
      categories.set(key, { name, type: transaction.type, amount: (existing?.amount ?? 0) + amount });
    }
    const day = transaction.occurred_at.slice(0, 10);
    const totals = byDay.get(day) ?? { date: day, income: 0, expense: 0 };
    if (transaction.type === "income") totals.income += amount;
    if (transaction.type === "expense") totals.expense += amount;
    byDay.set(day, totals);
  }
  const previousRange = getPeriodRange("last_month", new Date(), Number(profile?.payday_day ?? 1));
  const { data: previousTotals, error: previousError } = await supabase.rpc("get_financial_totals", {
    p_start: previousRange.start,
    p_end: previousRange.end,
  });
  if (previousError) return NextResponse.json({ error: previousError.message }, { status: 500 });
  const previous = previousTotals?.[0];

  return NextResponse.json({
    from, to, income, expense, net: income - expense,
    savingRate: income === 0 ? null : ((income - expense) / income) * 100,
    comparison: {
      income: Number(previous?.total_income ?? 0),
      expense: Number(previous?.total_expense ?? 0),
      net: Number(previous?.total_income ?? 0) - Number(previous?.total_expense ?? 0),
    },
    categories: [...categories.values()].sort((a, b) => b.amount - a.amount),
    byDay: [...byDay.values()],
    transactions: data ?? [],
    fundSchedules: fundScheduleDetails,
  });
}
