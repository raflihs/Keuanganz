import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fundPaymentSchema } from "@/lib/fund-schema";
import { readFundActionRequest } from "@/lib/fund-http";
import { removeTransactionReceipt, uploadTransactionReceipt } from "@/lib/transaction-receipt";
import { sendTransactionNotifications } from "@/lib/transaction-notifications";
import { sendTelegramMessage } from "@/lib/telegram";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  let requestData: Awaited<ReturnType<typeof readFundActionRequest>>;
  try { requestData = await readFundActionRequest(request, ["amount", "account_id", "paid_at", "payment_method", "notes"]); }
  catch { return NextResponse.json({ error: "Data pembayaran tidak dapat dibaca." }, { status: 400 }); }
  const parsed = fundPaymentSchema.safeParse(requestData.body);
  if (!parsed.success) return NextResponse.json({ error: "Data pembayaran tidak valid.", details: parsed.error.flatten() }, { status: 400 });

  const { id: scheduleId } = await context.params;
  const transactionId = crypto.randomUUID();
  let receiptPath: string | null = null;
  if (requestData.receipt) {
    try { receiptPath = await uploadTransactionReceipt(supabase, user.id, transactionId, new Uint8Array(await requestData.receipt.arrayBuffer())); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Bukti pembayaran tidak dapat diunggah." }, { status: 400 }); }
  }
  const { data: resultTransactionId, error } = await supabase.rpc("complete_fund_payment", {
    p_schedule_id: scheduleId,
    p_transaction_id: transactionId,
    p_amount: parsed.data.amount,
    p_account_id: parsed.data.account_id,
    p_paid_at: parsed.data.paid_at,
    p_payment_method: parsed.data.payment_method ?? null,
    p_notes: parsed.data.notes ?? null,
    p_receipt_path: receiptPath,
  });
  if (error) {
    if (receiptPath) {
      try { await removeTransactionReceipt(supabase, receiptPath); }
      catch (cleanupError) { console.error("Pembayaran gagal, tetapi bukti sementara tidak dapat dibersihkan:", cleanupError); }
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (resultTransactionId !== transactionId && receiptPath) {
    try { await removeTransactionReceipt(supabase, receiptPath); }
    catch (cleanupError) { console.error("Pembayaran sudah pernah tersimpan, tetapi bukti duplikat tidak dapat dibersihkan:", cleanupError); }
  }
  let warning: string | undefined;
  if (resultTransactionId === transactionId) {
    const { data: schedule, error: scheduleError } = await supabase.from("fund_payment_schedules")
      .select("fund_id,allocation_id")
      .eq("id", scheduleId)
      .eq("user_id", user.id)
      .single();
    if (scheduleError) {
      console.error("Pembayaran tercatat, tetapi detail dana tidak dapat dimuat untuk notifikasi:", scheduleError);
      warning = "Pembayaran tersimpan, tetapi notifikasi belum berhasil disiapkan.";
    } else {
      const [{ data: fund }, { data: allocation }] = await Promise.all([
        supabase.from("managed_funds").select("name,amount_received").eq("id", schedule.fund_id).eq("user_id", user.id).single(),
        supabase.from("fund_allocations").select("name,category_id").eq("id", schedule.allocation_id).eq("user_id", user.id).single(),
      ]);
      try {
        await sendTransactionNotifications(supabase, user.id, {
          type: "expense",
          amount: parsed.data.amount,
          counts_toward_personal_totals: false,
          category_id: allocation?.category_id ?? null,
          occurred_at: parsed.data.paid_at,
          description: `Dana: ${fund?.name ?? "Finora"} — ${allocation?.name ?? "Pembayaran"}`,
        });
      } catch (notificationError) {
        console.error("Pembayaran tersimpan, tetapi notifikasi transaksi gagal:", notificationError);
        warning = "Pembayaran tersimpan, tetapi notifikasi transaksi belum berhasil dikirim.";
      }
      if (fund) {
        const [
          { data: allSchedules, error: allSchedulesError },
          { data: paymentRows, error: paymentRowsError },
          { data: returnRows, error: returnRowsError },
          { data: preferences, error: preferencesError },
          { data: connection, error: connectionError },
        ] = await Promise.all([
          supabase.from("fund_payment_schedules").select("id,status").eq("fund_id", schedule.fund_id).eq("user_id", user.id),
          supabase.from("fund_payment_records").select("amount_actual").eq("fund_id", schedule.fund_id).eq("user_id", user.id),
          supabase.from("fund_returns").select("amount").eq("fund_id", schedule.fund_id).eq("user_id", user.id),
          supabase.from("notification_preferences").select("fund_payment_reminders").eq("user_id", user.id).maybeSingle(),
          supabase.from("telegram_connections").select("telegram_chat_id").eq("user_id", user.id).maybeSingle(),
        ]);
        const completionError = allSchedulesError ?? paymentRowsError ?? returnRowsError ?? preferencesError ?? connectionError;
        if (completionError) {
          console.error("Pembayaran tersimpan, tetapi status penyelesaian dana tidak dapat diperiksa:", completionError);
          warning = "Pembayaran tersimpan, tetapi status penyelesaian dana belum dapat diperiksa.";
        } else if (preferences?.fund_payment_reminders && connection?.telegram_chat_id &&
          (allSchedules ?? []).length > 0 && (allSchedules ?? []).every((item) => ["paid", "cancelled"].includes(item.status))) {
          const notificationKey = `completed:${schedule.fund_id}`;
          const { data: previousLog, error: logLookupError } = await supabase.from("fund_notification_logs")
            .select("id").eq("schedule_id", scheduleId).eq("notification_key", notificationKey).eq("status", "sent").maybeSingle();
          if (logLookupError) {
            console.error("Pembayaran tersimpan, tetapi log notifikasi penyelesaian tidak dapat dibaca:", logLookupError);
            warning = "Pembayaran tersimpan, tetapi notifikasi penyelesaian belum dapat diverifikasi.";
          } else if (!previousLog) {
            const used = (paymentRows ?? []).reduce((sum, item) => sum + Number(item.amount_actual), 0);
            const returned = (returnRows ?? []).reduce((sum, item) => sum + Number(item.amount), 0);
            let notificationStatus: "sent" | "failed" = "sent";
            let notificationError: string | null = null;
            try {
              await sendTelegramMessage(connection.telegram_chat_id,
                `✅ Seluruh alokasi dana selesai\n${fund.name}\nDana awal: Rp${Number(fund.amount_received).toLocaleString("id-ID")}\nSudah digunakan: Rp${used.toLocaleString("id-ID")}\nSisa dana: Rp${(Number(fund.amount_received) - used - returned).toLocaleString("id-ID")}`);
            } catch (sendError) {
              notificationStatus = "failed";
              notificationError = sendError instanceof Error ? sendError.message.slice(0, 500) : "Pengiriman Telegram gagal.";
              console.error("Notifikasi penyelesaian dana gagal:", sendError);
              warning = "Pembayaran tersimpan, tetapi notifikasi penyelesaian dana gagal dikirim.";
            }
            const { error: logError } = await supabase.from("fund_notification_logs").upsert({
              user_id: user.id,
              schedule_id: scheduleId,
              notification_key: notificationKey,
              status: notificationStatus,
              sent_at: notificationStatus === "sent" ? new Date().toISOString() : null,
              error_message: notificationError,
            }, { onConflict: "schedule_id,notification_key" });
            if (logError) {
              console.error("Notifikasi dana terkirim, tetapi log penyelesaian tidak dapat disimpan:", logError);
              warning = "Notifikasi penyelesaian dikirim, tetapi log aktivitas gagal disimpan.";
            }
          }
        }
      }
    }
  }
  return NextResponse.json({ transaction_id: resultTransactionId, ...(warning ? { warning } : {}) }, { status: resultTransactionId === transactionId ? 201 : 200 });
}
