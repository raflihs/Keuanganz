import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const categorySchema = z.object({ name: z.string().trim().min(1).max(60), type: z.enum(["income", "expense"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = categorySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data kategori tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { id } = await context.params;
  const { data, error } = await supabase.from("categories").update(parsed.data).eq("id", id).eq("user_id", user.id).eq("is_default", false).select("id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Kategori khusus tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ success: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { id } = await context.params;
  const { error } = await supabase.from("categories").delete().eq("id", id).eq("user_id", user.id).eq("is_default", false);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
