import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateLinkCode, hashLinkCode } from "@/lib/telegram";

export async function POST() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { data: existing, error: lookupError } = await supabase.from("telegram_connections").select("telegram_user_id").eq("user_id", user.id).maybeSingle();
  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 });
  if (existing?.telegram_user_id) return NextResponse.json({ error: "Putuskan tautan akun Telegram saat ini sebelum membuat kode baru." }, { status: 409 });

  const code = generateLinkCode();
  const { data: created, error } = await supabase.rpc("create_telegram_link_code", {
    p_code_hash: hashLinkCode(code),
    p_expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!created) return NextResponse.json({ error: "Putuskan tautan akun Telegram saat ini sebelum membuat kode baru." }, { status: 409 });
  return NextResponse.json({ code, expiresInSeconds: 600 });
}

export async function DELETE() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { error } = await supabase.rpc("unlink_telegram_account");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
