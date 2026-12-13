import { NextResponse } from "next/server";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "automatic_categorization")) {
      return NextResponse.json({ error: "Kategorisasi otomatis dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    const { id } = await context.params;
    const { data, error } = await supabase.from("transaction_category_rules").update({ is_active: false })
      .eq("id", id).eq("user_id", user.id).eq("is_active", true).select("id").maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!data) return NextResponse.json({ error: "Aturan kategori tidak ditemukan." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Aturan kategori gagal dinonaktifkan:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Aturan kategori tidak dapat dinonaktifkan." }, { status: 500 });
  }
}
