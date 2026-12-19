export const MAX_TRANSACTION_RECEIPT_BYTES = 4 * 1024 * 1024;

const imageFormats = [
  { contentType: "image/jpeg", extension: "jpg", matches: (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { contentType: "image/png", extension: "png", matches: (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 8)).toString("binary") === "\x89PNG\r\n\x1a\n" },
  { contentType: "image/webp", extension: "webp", matches: (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 4)).toString() === "RIFF" && Buffer.from(bytes.subarray(8, 12)).toString() === "WEBP" },
] as const;

export function getReceiptImageFormat(bytes: Uint8Array) {
  if (bytes.length > MAX_TRANSACTION_RECEIPT_BYTES) throw new Error("Foto nota maksimal berukuran 4 MB.");
  const format = imageFormats.find((item) => item.matches(bytes));
  if (!format) throw new Error("Format foto nota harus JPEG, PNG, atau WebP.");
  return format;
}
