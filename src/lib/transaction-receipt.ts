import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { compressReceiptImage, MAX_TRANSACTION_RECEIPT_BYTES } from "@/lib/receipt-image";

export const TRANSACTION_RECEIPT_BUCKET = "transaction-receipts";

export async function uploadTransactionReceipt(
  supabase: SupabaseClient,
  userId: string,
  transactionId: string,
  bytes: Uint8Array,
) {
  const compressed = await compressReceiptImage(bytes);
  const format = compressed.format;
  const path = `${userId}/${transactionId}/${crypto.randomUUID()}.${format.extension}`;
  const { error } = await supabase.storage.from(TRANSACTION_RECEIPT_BUCKET).upload(path, compressed.bytes, {
    contentType: format.contentType,
    upsert: false,
  });
  if (error) throw new Error(`Foto nota tidak dapat diunggah: ${error.message}`);
  return path;
}

export async function removeTransactionReceipt(supabase: SupabaseClient, path: string) {
  const { error } = await supabase.storage.from(TRANSACTION_RECEIPT_BUCKET).remove([path]);
  if (error) throw new Error(`Foto nota tidak dapat dihapus: ${error.message}`);
}

export async function uploadTelegramReceipt(
  supabase: SupabaseClient,
  userId: string,
  transactionId: string,
  fileId: string,
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram bot is not configured.");
  const infoResponse = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const info = await infoResponse.json().catch(() => null) as {
    ok?: boolean;
    description?: string;
    result?: { file_path?: string; file_size?: number };
  } | null;
  const filePath = info?.result?.file_path;
  if (!infoResponse.ok || info?.ok !== true || !filePath) {
    throw new Error(info?.description ?? "Foto nota tidak dapat diambil dari Telegram.");
  }
  if (info.result?.file_size && info.result.file_size > MAX_TRANSACTION_RECEIPT_BYTES) {
    throw new Error("Foto nota maksimal berukuran 4 MB.");
  }
  const imageResponse = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!imageResponse.ok) throw new Error("Foto nota tidak dapat diunduh dari Telegram.");
  const contentLength = Number(imageResponse.headers.get("content-length") ?? 0);
  if (contentLength > MAX_TRANSACTION_RECEIPT_BYTES) throw new Error("Foto nota maksimal berukuran 4 MB.");
  const bytes = new Uint8Array(await imageResponse.arrayBuffer());
  return uploadTransactionReceipt(supabase, userId, transactionId, bytes);
}
