import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { transactionSchema } from "@/lib/schemas";
import { saveTransactionTags } from "@/lib/transaction-tags";
import { getMerchantPattern } from "@/lib/transaction-category";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { removeTransactionReceipt, uploadTransactionReceipt } from "@/lib/transaction-receipt";

async function readTransactionRequest(request: Request) {
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    return { body: await request.json().catch(() => null) as unknown, receipt: null as File | null };
  }
  const formData = await request.formData();
  const body: Record<string, unknown> = {};
  for (const key of ["type", "amount", "category_id", "account_id", "transfer_account_id", "occurred_at", "payment_method", "description", "notes"]) {
    if (formData.has(key)) body[key] = formData.get(key);
  }
  const tags = formData.get("tags");
  if (typeof tags === "string" && tags) {
    try { body.tags = JSON.parse(tags); }
    catch { body.tags = tags; }
  }
  const receiptEntry = formData.get("receipt");
  return { body, receipt: receiptEntry instanceof File && receiptEntry.size > 0 ? receiptEntry : null };
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  let requestData: Awaited<ReturnType<typeof readTransactionRequest>>;
  try { requestData = await readTransactionRequest(request); }
  catch { return NextResponse.json({ error: "Data transaksi tidak dapat dibaca." }, { status: 400 }); }
  const { body, receipt } = requestData;
  const parsed = transactionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Data transaksi tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  if (parsed.data.type === "transfer" && (!parsed.data.transfer_account_id || parsed.data.transfer_account_id === parsed.data.account_id)) {
    return NextResponse.json({ error: "Pilih dua rekening yang berbeda untuk transfer." }, { status: 400 });
  }
  const { id } = await context.params;
  const { data: previous, error: previousError } = await supabase.from("transactions")
    .select("type,category_id,description,receipt_path").eq("id", id).eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (previousError) return NextResponse.json({ error: previousError.message }, { status: 500 });
  if (!previous) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
  const { tags, ...transaction } = parsed.data;
  let receiptPath = previous.receipt_path;
  if (receipt) {
    try {
      receiptPath = await uploadTransactionReceipt(supabase, user.id, id, new Uint8Array(await receipt.arrayBuffer()));
    } catch (uploadError) {
      return NextResponse.json({ error: uploadError instanceof Error ? uploadError.message : "Foto nota tidak dapat diunggah." }, { status: 400 });
    }
  }
  const { data, error } = await supabase.from("transactions").update({
    ...transaction,
    category_id: transaction.type === "transfer" ? null : transaction.category_id,
    receipt_path: receiptPath,
  }).eq("id", id).eq("user_id", user.id).eq("status", "active").select("id").maybeSingle();
  if (error) {
    if (receipt && receiptPath) {
      try { await removeTransactionReceipt(supabase, receiptPath); }
      catch (cleanupError) { console.error("Pembaruan transaksi gagal dan foto nota sementara tidak dapat dibersihkan:", cleanupError); }
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!data) {
    if (receipt && receiptPath) {
      try { await removeTransactionReceipt(supabase, receiptPath); }
      catch (cleanupError) { console.error("Transaksi tidak ditemukan dan foto nota sementara tidak dapat dibersihkan:", cleanupError); }
    }
    return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
  }
  if (receipt && previous.receipt_path) {
    try { await removeTransactionReceipt(supabase, previous.receipt_path); }
    catch (cleanupError) { console.error("Transaksi diperbarui, tetapi foto nota lama tidak dapat dihapus:", cleanupError); }
  }
  const tagWarning = tags?.length ? await saveTransactionTags(supabase, user.id, id, tags) : null;
  if (tagWarning) console.error("Transaksi diperbarui, tetapi tag tidak dapat ditautkan:", tagWarning);
  let learningWarning = false;
  if (transaction.type !== "transfer" && transaction.category_id &&
    (previous.category_id !== transaction.category_id || previous.type !== transaction.type)) {
    try {
      if (await isFeatureEnabled(supabase, user.id, "automatic_categorization")) {
        const pattern = getMerchantPattern(transaction.description);
        if (pattern) {
          const { error: learningError } = await supabase.from("transaction_category_rules").upsert({
            user_id: user.id,
            normalized_pattern: pattern,
            category_id: transaction.category_id,
            source: "learned",
            is_active: true,
          }, { onConflict: "user_id,normalized_pattern" });
          if (learningError) throw new Error(learningError.message);
        }
      }
    } catch (error) {
      console.error("Kategori berhasil diperbarui, tetapi aturan pembelajaran gagal disimpan:", error);
      learningWarning = true;
    }
  }
  const warnings = [
    tagWarning ? "Tag transaksi tidak dapat ditautkan." : null,
    learningWarning ? "Kategori tersimpan, tetapi pembelajaran aturan kategori gagal." : null,
  ].filter(Boolean);
  return NextResponse.json({ success: true, ...(warnings.length ? { warning: warnings.join(" ") } : {}) });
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
