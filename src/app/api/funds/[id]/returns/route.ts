import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fundReturnSchema } from "@/lib/fund-schema";
import { readFundActionRequest } from "@/lib/fund-http";
import { removeTransactionReceipt, uploadTransactionReceipt } from "@/lib/transaction-receipt";
import { sendTransactionNotifications } from "@/lib/transaction-notifications";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  let requestData: Awaited<ReturnType<typeof readFundActionRequest>>;
  try { requestData = await readFundActionRequest(request, ["amount", "account_id", "returned_at", "notes"]); }
  catch { return NextResponse.json({ error: "Data pengembalian tidak dapat dibaca." }, { status: 400 }); }
  const parsed = fundReturnSchema.safeParse(requestData.body);
  if (!parsed.success) return NextResponse.json({ error: "Data pengembalian tidak valid.", details: parsed.error.flatten() }, { status: 400 });

  const { id: fundId } = await context.params;
  const returnId = crypto.randomUUID();
  const transactionId = crypto.randomUUID();
  let receiptPath: string | null = null;
  if (requestData.receipt) {
    try { receiptPath = await uploadTransactionReceipt(supabase, user.id, transactionId, new Uint8Array(await requestData.receipt.arrayBuffer())); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Bukti pengembalian tidak dapat diunggah." }, { status: 400 }); }
  }
  const { data, error } = await supabase.rpc("return_fund_balance", {
    p_return_id: returnId,
    p_transaction_id: transactionId,
    p_fund_id: fundId,
    p_amount: parsed.data.amount,
    p_account_id: parsed.data.account_id,
    p_returned_at: parsed.data.returned_at,
    p_notes: parsed.data.notes ?? null,
    p_receipt_path: receiptPath,
  });
  if (error) {
    if (receiptPath) {
      try { await removeTransactionReceipt(supabase, receiptPath); }
      catch (cleanupError) { console.error("Pengembalian gagal, tetapi bukti sementara tidak dapat dibersihkan:", cleanupError); }
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  const { data: fund, error: fundError } = await supabase.from("managed_funds").select("name").eq("id", fundId).eq("user_id", user.id).maybeSingle();
  if (fundError) {
    console.error("Pengembalian tersimpan, tetapi detail dana tidak dapat dimuat untuk notifikasi:", fundError);
    return NextResponse.json({ id: data, warning: "Pengembalian tersimpan, tetapi notifikasi transaksi belum dapat disiapkan." }, { status: 201 });
  }
  await sendTransactionNotifications(supabase, user.id, {
    type: "expense",
    amount: parsed.data.amount,
    counts_toward_personal_totals: false,
    occurred_at: parsed.data.returned_at,
    description: `Pengembalian dana: ${fund?.name ?? "Finora"}`,
  });
  return NextResponse.json({ id: data }, { status: 201 });
}
