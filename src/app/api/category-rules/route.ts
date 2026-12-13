import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeCategoryText } from "@/lib/transaction-category";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { createClient } from "@/lib/supabase/server";

const ruleSchema = z.object({
  pattern: z.string().trim().min(1).max(100),
  category_id: z.string().uuid(),
}).strict();

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "automatic_categorization")) {
      return NextResponse.json({ error: "Kategorisasi otomatis dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    const [{ data: rules, error: rulesError }, { data: categories, error: categoriesError }] = await Promise.all([
      supabase.from("transaction_category_rules").select("id,normalized_pattern,category_id,source,is_active,category:categories(name,type)")
        .eq("is_active", true).order("created_at", { ascending: false }),
      supabase.from("categories").select("id,name,type").eq("is_active", true).order("name"),
    ]);
    if (rulesError || categoriesError) throw new Error(rulesError?.message ?? categoriesError?.message);
    return NextResponse.json({ rules: rules ?? [], categories: categories ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Aturan kategori gagal dimuat:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Aturan kategori tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = ruleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aturan kategori tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "automatic_categorization")) {
      return NextResponse.json({ error: "Kategorisasi otomatis dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    const pattern = normalizeCategoryText(parsed.data.pattern);
    if (!pattern || pattern.length > 80) return NextResponse.json({ error: "Pola harus berisi 1–80 huruf atau angka." }, { status: 400 });
    const { data: category, error: categoryError } = await supabase.from("categories")
      .select("id,type").eq("id", parsed.data.category_id).eq("is_active", true).maybeSingle();
    if (categoryError) throw new Error(categoryError.message);
    if (!category) return NextResponse.json({ error: "Kategori aktif tidak ditemukan." }, { status: 400 });
    const { data, error } = await supabase.from("transaction_category_rules").upsert({
      user_id: user.id,
      normalized_pattern: pattern,
      category_id: category.id,
      source: "user",
      is_active: true,
    }, { onConflict: "user_id,normalized_pattern" })
      .select("id,normalized_pattern,category_id,source,is_active").single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ rule: data }, { status: 201 });
  } catch (error) {
    console.error("Aturan kategori gagal disimpan:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Aturan kategori tidak dapat disimpan." }, { status: 500 });
  }
}
