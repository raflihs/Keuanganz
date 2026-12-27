import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fundCreateSchema } from "@/lib/fund-schema";
import { removeTransactionReceipt, uploadTransactionReceipt } from "@/lib/transaction-receipt";
import { sendTransactionNotifications } from "@/lib/transaction-notifications";

type FundRecord = {
  id: string;
  name: string;
  source: string;
  amount_received: number;
  received_at: string;
  account_id: string;
  fund_type: string;
  purpose: string;
  notes: string | null;
  receipt_path: string | null;
  counts_as_income: boolean;
  status: string;
  closed_at: string | null;
};
type AllocationRecord = {
  id: string;
  fund_id: string;
  name: string;
  recipient: string | null;
  total_amount: number | string;
  installment_amount: number | string;
  frequency: string;
  custom_interval_days: number | null;
  start_date: string;
  end_date: string | null;
  installment_count: number;
  category_id: string | null;
  priority: string;
  notes: string | null;
  status: string;
};
type ScheduleRecord = {
  id: string;
  fund_id: string;
  allocation_id: string;
  installment_number: number;
  scheduled_amount: number | string;
  due_date: string;
  status: string;
};
type AllocationWithSchedules = AllocationRecord & { schedules: (ScheduleRecord & { payment: Record<string, unknown> | null })[] };

async function readCreateRequest(request: Request) {
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    return { body: await request.json().catch(() => null) as unknown, receipt: null as File | null };
  }
  const formData = await request.formData();
  const body: Record<string, unknown> = {};
  for (const key of ["name", "source", "amount_received", "received_at", "account_id", "fund_type", "purpose", "notes", "income_category_id"]) {
    if (formData.has(key)) body[key] = formData.get(key);
  }
  if (body.income_category_id === "") body.income_category_id = null;
  if (body.notes === "") body.notes = null;
  body.counts_as_income = formData.get("counts_as_income") === "true";
  const receiptEntry = formData.get("receipt");
  return { body, receipt: receiptEntry instanceof File && receiptEntry.size > 0 ? receiptEntry : null };
}

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  const [
    { data: funds, error: fundError },
    { data: allocations, error: allocationError },
    { data: schedules, error: scheduleError },
    { data: payments, error: paymentError },
    { data: returns, error: returnError },
    { data: activity, error: activityError },
    { data: accounts, error: accountError },
    { data: categories, error: categoryError },
  ] = await Promise.all([
    supabase.from("managed_funds").select("id,name,source,amount_received,received_at,account_id,fund_type,purpose,notes,receipt_path,counts_as_income,status,closed_at,created_at").eq("user_id", user.id).order("received_at", { ascending: false }),
    supabase.from("fund_allocations").select("id,fund_id,name,recipient,total_amount,installment_amount,frequency,custom_interval_days,start_date,end_date,installment_count,category_id,priority,notes,status").eq("user_id", user.id).order("created_at"),
    supabase.from("fund_payment_schedules").select("id,fund_id,allocation_id,installment_number,scheduled_amount,due_date,status").eq("user_id", user.id).order("due_date"),
    supabase.from("fund_payment_records").select("id,fund_id,allocation_id,schedule_id,transaction_id,account_id,amount_actual,payment_method,paid_at,notes").eq("user_id", user.id).order("paid_at", { ascending: false }),
    supabase.from("fund_returns").select("id,fund_id,transaction_id,account_id,amount,returned_at,notes").eq("user_id", user.id).order("returned_at", { ascending: false }),
    supabase.from("fund_activity_logs").select("id,fund_id,entity_type,entity_id,action,old_data,new_data,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(300),
    supabase.from("accounts").select("id,name,type,is_active").eq("user_id", user.id).eq("is_active", true).order("name"),
    supabase.from("categories").select("id,name,type").eq("user_id", user.id).eq("is_active", true).order("name"),
  ]);
  const queryError = fundError ?? allocationError ?? scheduleError ?? paymentError ?? returnError ?? activityError ?? accountError ?? categoryError;
  if (queryError) return NextResponse.json({ error: queryError.message }, { status: 500 });

  const linkedTransactionIds = [...new Set([
    ...(payments ?? []).map((payment) => payment.transaction_id),
    ...(returns ?? []).map((fundReturn) => fundReturn.transaction_id),
  ])];
  const { data: linkedTransactions, error: linkedTransactionError } = linkedTransactionIds.length
    ? await supabase.from("transactions").select("id,receipt_path").eq("user_id", user.id).in("id", linkedTransactionIds)
    : { data: [], error: null };
  if (linkedTransactionError) return NextResponse.json({ error: linkedTransactionError.message }, { status: 500 });

  const receiptUrlByTransaction = new Map<string, string>();
  try {
    const signedReceipts = await Promise.all((linkedTransactions ?? []).map(async (transaction) => {
      if (!transaction.receipt_path) return null;
      const { data, error } = await supabase.storage.from("transaction-receipts").createSignedUrl(transaction.receipt_path, 3600);
      if (error) throw new Error(`Nota transaksi dana tidak dapat dimuat: ${error.message}`);
      return { transactionId: transaction.id, receiptUrl: data.signedUrl };
    }));
    for (const receipt of signedReceipts) {
      if (receipt) receiptUrlByTransaction.set(receipt.transactionId, receipt.receiptUrl);
    }
  } catch (receiptError) {
    return NextResponse.json({ error: receiptError instanceof Error ? receiptError.message : "Nota transaksi dana tidak dapat dimuat." }, { status: 500 });
  }

  const paymentBySchedule = new Map((payments ?? []).map((payment) => [payment.schedule_id, {
    ...payment as Record<string, unknown>,
    receipt_url: receiptUrlByTransaction.get(payment.transaction_id) ?? null,
  }]));
  const schedulesByAllocation = new Map<string, ScheduleRecord[]>();
  for (const schedule of (schedules ?? []) as ScheduleRecord[]) {
    const items = schedulesByAllocation.get(schedule.allocation_id) ?? [];
    items.push(schedule);
    schedulesByAllocation.set(schedule.allocation_id, items);
  }
  const allocationsByFund = new Map<string, AllocationWithSchedules[]>();
  for (const allocation of (allocations ?? []) as AllocationRecord[]) {
    const items = allocationsByFund.get(allocation.fund_id) ?? [];
    items.push({ ...allocation, schedules: (schedulesByAllocation.get(allocation.id) ?? []).map((schedule) => ({
      ...schedule,
      payment: paymentBySchedule.get(schedule.id) ?? null,
    })) });
    allocationsByFund.set(allocation.fund_id, items);
  }
  const returnsByFund = new Map<string, Record<string, unknown>[]>();
  for (const fundReturn of returns ?? []) {
    const items = returnsByFund.get(fundReturn.fund_id) ?? [];
    items.push({
      ...fundReturn as Record<string, unknown>,
      receipt_url: receiptUrlByTransaction.get(fundReturn.transaction_id) ?? null,
    });
    returnsByFund.set(fundReturn.fund_id, items);
  }
  const activityByFund = new Map<string, Record<string, unknown>[]>();
  for (const item of activity ?? []) {
    const items = activityByFund.get(item.fund_id) ?? [];
    items.push(item as Record<string, unknown>);
    activityByFund.set(item.fund_id, items);
  }
  const accountsById = new Map((accounts ?? []).map((account) => [account.id, account]));
  let fundsWithDetails;
  try {
    fundsWithDetails = await Promise.all(((funds ?? []) as FundRecord[]).map(async (fund) => {
      let receiptUrl: string | null = null;
      if (fund.receipt_path) {
        const { data, error } = await supabase.storage.from("transaction-receipts").createSignedUrl(fund.receipt_path, 3600);
        if (error) throw new Error(`Bukti penerimaan dana tidak dapat dimuat: ${error.message}`);
        receiptUrl = data.signedUrl;
      }
      return {
        ...fund,
        amount_received: Number(fund.amount_received),
        account: accountsById.get(fund.account_id) ?? null,
        receipt_url: receiptUrl,
        allocations: allocationsByFund.get(fund.id) ?? [],
        returns: returnsByFund.get(fund.id) ?? [],
        activity: activityByFund.get(fund.id) ?? [],
      };
    }));
  } catch (receiptError) {
    return NextResponse.json({ error: receiptError instanceof Error ? receiptError.message : "Data dana tidak dapat disiapkan." }, { status: 500 });
  }
  return NextResponse.json({ funds: fundsWithDetails, accounts, categories });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  let requestData: Awaited<ReturnType<typeof readCreateRequest>>;
  try { requestData = await readCreateRequest(request); }
  catch { return NextResponse.json({ error: "Data dana tidak dapat dibaca." }, { status: 400 }); }
  const parsed = fundCreateSchema.safeParse(requestData.body);
  if (!parsed.success) return NextResponse.json({ error: "Data dana tidak valid.", details: parsed.error.flatten() }, { status: 400 });

  const fundId = crypto.randomUUID();
  let receiptPath: string | null = null;
  if (requestData.receipt) {
    try {
      receiptPath = await uploadTransactionReceipt(supabase, user.id, fundId, new Uint8Array(await requestData.receipt.arrayBuffer()));
    } catch (uploadError) {
      return NextResponse.json({ error: uploadError instanceof Error ? uploadError.message : "Bukti penerimaan tidak dapat diunggah." }, { status: 400 });
    }
  }

  const { error } = await supabase.rpc("create_managed_fund", {
    p_fund_id: fundId,
    p_name: parsed.data.name,
    p_source: parsed.data.source,
    p_amount: parsed.data.amount_received,
    p_received_at: parsed.data.received_at,
    p_account_id: parsed.data.account_id,
    p_fund_type: parsed.data.fund_type,
    p_purpose: parsed.data.purpose,
    p_notes: parsed.data.notes ?? null,
    p_counts_as_income: parsed.data.counts_as_income,
    p_income_category_id: parsed.data.income_category_id ?? null,
    p_receipt_path: receiptPath,
  });
  if (error) {
    if (receiptPath) {
      try { await removeTransactionReceipt(supabase, receiptPath); }
      catch (cleanupError) { console.error("Dana gagal disimpan, tetapi bukti sementara tidak dapat dibersihkan:", cleanupError); }
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (parsed.data.counts_as_income) {
    try {
      await sendTransactionNotifications(supabase, user.id, {
        type: "income",
        amount: parsed.data.amount_received,
        category_id: parsed.data.income_category_id ?? null,
        occurred_at: new Date(`${parsed.data.received_at}T12:00:00+07:00`).toISOString(),
        description: `Penerimaan dana: ${parsed.data.name}`,
      });
    } catch (notificationError) {
      console.error("Dana tersimpan sebagai pemasukan, tetapi notifikasi gagal:", notificationError);
    }
  }
  return NextResponse.json({ id: fundId }, { status: 201 });
}
