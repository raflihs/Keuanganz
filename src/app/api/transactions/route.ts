import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { transactionSchema } from "@/lib/schemas";
import { saveTransactionTags } from "@/lib/transaction-tags";
import { sendTransactionNotifications } from "@/lib/transaction-notifications";
import { findPotentialDuplicate, inspectNewTransaction } from "@/lib/transaction-anomaly-service";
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
  if (formData.get("confirm_possible_duplicate") === "true") body.confirm_possible_duplicate = true;
  const receiptEntry = formData.get("receipt");
  return { body, receipt: receiptEntry instanceof File && receiptEntry.size > 0 ? receiptEntry : null };
}

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const url = new URL(request.url);
  const page = Math.max(1, Math.min(10000, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1));
  const pageSize = 20;
  const type = url.searchParams.get("type");
  const search = (url.searchParams.get("search") ?? "").trim().replace(/[%_]/g, "");
  const ascending = url.searchParams.get("sort") === "oldest";
  const accountId = url.searchParams.get("account");
  const categoryId = url.searchParams.get("category");
  const dateFrom = url.searchParams.get("from");
  const dateTo = url.searchParams.get("to");
  const status = url.searchParams.get("status") === "void" ? "void" : "active";
  const isValidDate = (value: string | null) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!isValidDate(dateFrom) || !isValidDate(dateTo) || (dateFrom && dateTo && dateFrom > dateTo)) {
    return NextResponse.json({ error: "Pilih rentang tanggal transaksi yang valid." }, { status: 400 });
  }
  let transactionQuery = supabase.from("transactions").select("id,type,amount,description,occurred_at,status,account_id,category_id,transfer_account_id,payment_method,notes,receipt_path,counts_toward_personal_totals,category:categories(name),account:accounts!transactions_user_id_account_id_fkey(name),tags:transaction_tags(tag:tags(name))", { count: "exact" }).eq("status", status).eq("counts_toward_personal_totals", true).order("occurred_at", { ascending });
  if (type === "income" || type === "expense" || type === "transfer") transactionQuery = transactionQuery.eq("type", type);
  if (search) transactionQuery = transactionQuery.ilike("description", `%${search}%`);
  if (accountId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId)) transactionQuery = transactionQuery.eq("account_id", accountId);
  if (categoryId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(categoryId)) transactionQuery = transactionQuery.eq("category_id", categoryId);
  if (dateFrom) transactionQuery = transactionQuery.gte("occurred_at", `${dateFrom}T00:00:00+07:00`);
  if (dateTo) transactionQuery = transactionQuery.lte("occurred_at", `${dateTo}T23:59:59.999+07:00`);
  const [{ data: transactions, error, count }, { data: accounts }, { data: categories }] = await Promise.all([
    transactionQuery.range((page - 1) * pageSize, page * pageSize - 1),
    supabase.from("accounts").select("id,name").eq("is_active", true).order("name"),
    supabase.from("categories").select("id,name,type").eq("is_active", true).order("name"),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let transactionsWithReceiptUrls;
  try {
    transactionsWithReceiptUrls = await Promise.all((transactions ?? []).map(async ({ receipt_path, ...transaction }) => {
      if (!receipt_path) return { ...transaction, receipt_url: null };
      const { data: receipt, error: receiptError } = await supabase.storage.from("transaction-receipts").createSignedUrl(receipt_path, 3600);
      if (receiptError) throw new Error(receiptError.message);
      return { ...transaction, receipt_url: receipt.signedUrl };
    }));
  } catch (receiptError) {
    return NextResponse.json({ error: `Foto nota tidak dapat dimuat: ${receiptError instanceof Error ? receiptError.message : "kesalahan penyimpanan."}` }, { status: 500 });
  }
  return NextResponse.json({ transactions: transactionsWithReceiptUrls, accounts, categories, count: count ?? 0, page, pageSize });
}

export async function POST(request: Request) {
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
  const confirmedDuplicate = Boolean(body && typeof body === "object" && !Array.isArray(body) && "confirm_possible_duplicate" in body && body.confirm_possible_duplicate === true);
  if (!confirmedDuplicate) {
    try {
      const duplicate = await findPotentialDuplicate(supabase, user.id, {
        type: parsed.data.type,
        amount: parsed.data.amount,
        account_id: parsed.data.account_id,
        transfer_account_id: parsed.data.transfer_account_id ?? null,
        category_id: parsed.data.category_id ?? null,
        occurred_at: parsed.data.occurred_at,
      });
      if (duplicate) return NextResponse.json({
        code: "possible_duplicate",
        error: "Transaksi ini mirip dengan transaksi aktif yang dicatat dalam dua hari terakhir.",
        similar: { description: duplicate.description, amount: duplicate.amount, occurred_at: duplicate.occurred_at },
      }, { status: 409 });
    } catch (duplicateError) {
      console.error("Pemeriksaan duplikasi transaksi gagal:", duplicateError);
      return NextResponse.json({ error: "Transaksi belum disimpan karena pemeriksaan duplikasi gagal." }, { status: 500 });
    }
  }
  const { tags, ...transaction } = parsed.data;
  const id = crypto.randomUUID();
  let receiptPath: string | null = null;
  if (receipt) {
    try {
      receiptPath = await uploadTransactionReceipt(supabase, user.id, id, new Uint8Array(await receipt.arrayBuffer()));
    } catch (uploadError) {
      return NextResponse.json({ error: uploadError instanceof Error ? uploadError.message : "Foto nota tidak dapat diunggah." }, { status: 400 });
    }
  }
  const { data, error } = await supabase.from("transactions").insert({
    id,
    user_id: user.id,
    ...transaction,
    category_id: transaction.type === "transfer" ? null : transaction.category_id,
    receipt_path: receiptPath,
  }).select("id").single();
  if (error) {
    if (receiptPath) {
      try { await removeTransactionReceipt(supabase, receiptPath); }
      catch (cleanupError) { console.error("Nota transaksi gagal disimpan dan file sementara tidak dapat dibersihkan:", cleanupError); }
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  let tagWarning: string | null = null;
  if (tags?.length) tagWarning = await saveTransactionTags(supabase, user.id, data.id, tags);
  if (tagWarning) console.error("Transaksi tersimpan, tetapi tag tidak dapat ditautkan:", tagWarning);
  let anomalyWarning: string | null = null;
  try {
    await inspectNewTransaction(supabase, user.id, data.id);
  } catch (anomalyError) {
    console.error("Transaksi tersimpan, tetapi pemeriksaan anomali gagal:", anomalyError);
    anomalyWarning = "Transaksi tersimpan, tetapi pemeriksaan anomali belum berhasil.";
  }
  await sendTransactionNotifications(supabase, user.id, parsed.data);
  const warnings = [tagWarning ? "Tag transaksi tidak dapat ditautkan." : null, anomalyWarning].filter(Boolean);
  return NextResponse.json({ id: data.id, ...(warnings.length ? { warning: warnings.join(" ") } : {}) }, { status: 201 });
}
