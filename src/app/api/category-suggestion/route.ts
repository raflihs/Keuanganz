import { NextResponse } from "next/server";
import { z } from "zod";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { suggestTransactionCategory, type CategoryChoice, type CategoryHistory, type CategoryRule } from "@/lib/transaction-category";
import { createClient } from "@/lib/supabase/server";

const suggestionSchema = z.object({
  description: z.string().trim().min(2).max(180),
  type: z.enum(["income", "expense"]),
}).strict();

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = suggestionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Keterangan atau jenis transaksi tidak valid." }, { status: 400 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "automatic_categorization")) {
      return NextResponse.json({ suggestion: null });
    }
    const [{ data: categories, error: categoryError }, { data: rules, error: rulesError }, { data: transactions, error: transactionError }] = await Promise.all([
      supabase.from("categories").select("id,name,type").eq("is_active", true),
      supabase.from("transaction_category_rules").select("normalized_pattern,category_id,source").eq("is_active", true),
      supabase.from("transactions").select("description,category_id,type").eq("status", "active").eq("counts_toward_personal_totals", true).not("category_id", "is", null)
        .eq("type", parsed.data.type)
        .order("occurred_at", { ascending: false }).limit(300),
    ]);
    const error = categoryError ?? rulesError ?? transactionError;
    if (error) throw new Error(error.message);
    const suggestion = suggestTransactionCategory(
      parsed.data.description,
      parsed.data.type,
      (categories ?? []) as CategoryChoice[],
      (rules ?? []) as CategoryRule[],
      ((transactions ?? []) as CategoryHistory[]).filter((item) => item.category_id),
    );
    return NextResponse.json({ suggestion }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Saran kategori gagal dihitung:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Saran kategori tidak dapat dihitung." }, { status: 500 });
  }
}
