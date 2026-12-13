import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const ruleSchema = z.discriminatedUnion("rule_type", [
  z.object({
    name: z.string().trim().min(1).max(100),
    rule_type: z.literal("income_to_savings"),
    category_id: z.string().uuid(),
    goal_id: z.string().uuid(),
    percentage: z.coerce.number().positive().max(100),
  }),
  z.object({
    name: z.string().trim().min(1).max(100),
    rule_type: z.literal("low_account_balance"),
    account_id: z.string().uuid(),
    threshold_amount: z.coerce.number().positive().max(999999999999),
  }),
]);

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const [{ data: rules, error }, { data: categories, error: categoryError }, { data: goals, error: goalError }, { data: accounts, error: accountError }] = await Promise.all([
    supabase.from("automation_rules").select("id,name,rule_type,category_id,goal_id,account_id,percentage,threshold_amount,is_active,last_triggered_at").order("created_at", { ascending: false }),
    supabase.from("categories").select("id,name,type").eq("type", "income").eq("is_active", true).order("name"),
    supabase.from("savings_goals").select("id,name").eq("status", "active").order("name"),
    supabase.from("accounts").select("id,name").eq("is_active", true).order("name"),
  ]);
  const failure = error ?? categoryError ?? goalError ?? accountError;
  if (failure) return NextResponse.json({ error: failure.message }, { status: 500 });
  return NextResponse.json({ rules, categories, goals, accounts });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = ruleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aturan otomatis tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { data, error } = await supabase.from("automation_rules").insert({ ...parsed.data, user_id: user.id }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}
