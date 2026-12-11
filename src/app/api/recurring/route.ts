import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const recurringSchema = z.object({
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive().max(999999999999),
  category_id: z.string().uuid().optional().nullable(),
  account_id: z.string().uuid(),
  description: z.string().trim().min(1).max(180),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  next_occurrence: z.string().date(),
});

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const [{ data, error }, { data: accounts }, { data: categories }] = await Promise.all([
    supabase.from("recurring_transactions").select("id,type,amount,description,frequency,next_occurrence,is_active,category:categories(name),account:accounts(name)").order("next_occurrence"),
    supabase.from("accounts").select("id,name").eq("is_active", true),
    supabase.from("categories").select("id,name,type").eq("is_active", true),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ recurring: data, accounts, categories });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = recurringSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data transaksi berulang tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { data, error } = await supabase.from("recurring_transactions").insert({ ...parsed.data, user_id: user.id }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}
