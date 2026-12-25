import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const budgetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amount: z.coerce.number().positive().max(999999999999),
  category_id: z.string().uuid().optional().nullable(),
  period_start: z.string().date(),
  period_end: z.string().date(),
});

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const [{ data: budgets, error }, { data: expenses, error: expenseError }] = await Promise.all([
    supabase.from("budgets").select("id,name,amount,category_id,period_start,period_end,category:categories(name)").order("period_start", { ascending: false }),
    supabase.from("transactions").select("amount,category_id,occurred_at").eq("type", "expense").eq("status", "active").eq("counts_toward_personal_totals", true),
  ]);
  if (error || expenseError) {
    console.error("Gagal memuat data anggaran:", error ?? expenseError);
    return NextResponse.json({ error: "Gagal memuat anggaran dan pengeluaran." }, { status: 500 });
  }
  const result = (budgets ?? []).map((budget) => ({
    ...budget,
    spent: (expenses ?? []).filter((expense) => {
      const date = expense.occurred_at.slice(0, 10);
      return date >= budget.period_start && date <= budget.period_end &&
        (!budget.category_id || budget.category_id === expense.category_id);
    }).reduce((sum, expense) => sum + Number(expense.amount), 0),
  }));
  return NextResponse.json({ budgets: result });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = budgetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data anggaran tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { data, error } = await supabase.from("budgets").insert({ ...parsed.data, user_id: user.id }).select("id").single();
  if (error) return NextResponse.json({ error: "Anggaran tidak dapat disimpan." }, { status: 400 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}
