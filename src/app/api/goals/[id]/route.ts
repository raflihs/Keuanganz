import { NextResponse } from "next/server";
import { goalSchema } from "@/lib/goal-schema";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = goalSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data target tabungan tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { id } = await context.params;
  const { data: goal, error: goalError } = await supabase.from("savings_goals").select("current_amount,status").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (goalError) return NextResponse.json({ error: goalError.message }, { status: 500 });
  if (!goal) return NextResponse.json({ error: "Target tabungan tidak ditemukan." }, { status: 404 });
  const status = goal.status === "paused"
    ? "paused"
    : Number(goal.current_amount) >= parsed.data.target_amount ? "completed" : "active";
  const { data, error } = await supabase.from("savings_goals").update({ ...parsed.data, status }).eq("id", id).eq("user_id", user.id).select("id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Target tabungan tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ success: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { id } = await context.params;
  const { data, error } = await supabase.from("savings_goals").delete().eq("id", id).eq("user_id", user.id).select("id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Target tabungan tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ success: true });
}
