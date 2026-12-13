import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { transactionSchema } from "@/lib/schemas";
import { saveTransactionTags } from "@/lib/transaction-tags";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = transactionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data transaksi tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  if (parsed.data.type === "transfer" && (!parsed.data.transfer_account_id || parsed.data.transfer_account_id === parsed.data.account_id)) {
    return NextResponse.json({ error: "Pilih dua rekening yang berbeda untuk transfer." }, { status: 400 });
  }
  const { id } = await context.params;
  const { tags, ...transaction } = parsed.data;
  const { data, error } = await supabase.from("transactions").update({
    ...transaction,
    category_id: transaction.type === "transfer" ? null : transaction.category_id,
  }).eq("id", id).eq("user_id", user.id).eq("status", "active").select("id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
  const tagWarning = tags?.length ? await saveTransactionTags(supabase, user.id, id, tags) : null;
  if (tagWarning) console.error("Transaksi diperbarui, tetapi tag tidak dapat ditautkan:", tagWarning);
  return NextResponse.json({ success: true, ...(tagWarning ? { warning: "Transaksi diperbarui, tetapi tag tidak dapat ditautkan." } : {}) });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { id } = await context.params;
  const { data, error } = await supabase.from("transactions").update({ status: "void" }).eq("id", id).eq("user_id", user.id).eq("status", "active").select("id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ success: true });
}

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { id } = await context.params;
  const { data, error } = await supabase.from("transactions").update({ status: "active" })
    .eq("id", id).eq("user_id", user.id).eq("status", "void").select("id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Transaksi yang dihapus tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ success: true });
}
