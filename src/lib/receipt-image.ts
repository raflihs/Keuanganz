import sharp from "sharp";

export const MAX_TRANSACTION_RECEIPT_BYTES = 4 * 1024 * 1024;
export const MAX_COMPRESSED_RECEIPT_BYTES = 1024 * 1024;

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

export async function compressReceiptImage(bytes: Uint8Array) {
  const originalFormat = getReceiptImageFormat(bytes);
  if (bytes.length <= MAX_COMPRESSED_RECEIPT_BYTES) return { bytes, format: originalFormat };

  const attempts = [
    { width: 1920, quality: 82 },
    { width: 1920, quality: 72 },
    { width: 1600, quality: 68 },
    { width: 1280, quality: 60 },
  ];
  let smallest: Buffer | null = null;
  for (const attempt of attempts) {
    const compressed = await sharp(bytes, { failOn: "error", limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width: attempt.width, height: attempt.width, fit: "inside", withoutEnlargement: true })
      .webp({ quality: attempt.quality, effort: 4 })
      .toBuffer();
    if (!smallest || compressed.length < smallest.length) smallest = compressed;
    if (compressed.length <= MAX_COMPRESSED_RECEIPT_BYTES) {
      return {
        bytes: new Uint8Array(compressed),
        format: { contentType: "image/webp", extension: "webp" },
      };
    }
  }

  if (smallest && smallest.length < bytes.length) {
    return {
      bytes: new Uint8Array(smallest),
      format: { contentType: "image/webp", extension: "webp" },
    };
  }
  return { bytes, format: originalFormat };
}
