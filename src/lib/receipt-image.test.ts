import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { compressReceiptImage, getReceiptImageFormat, MAX_COMPRESSED_RECEIPT_BYTES, MAX_TRANSACTION_RECEIPT_BYTES } from "./receipt-image";

describe("transaction receipt image validation", () => {
  it("accepts supported image signatures", () => {
    expect(getReceiptImageFormat(Uint8Array.from([0xff, 0xd8, 0xff])).contentType).toBe("image/jpeg");
    expect(getReceiptImageFormat(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).contentType).toBe("image/png");
    const webp = new Uint8Array(12);
    webp.set(new TextEncoder().encode("RIFF"), 0);
    webp.set(new TextEncoder().encode("WEBP"), 8);
    expect(getReceiptImageFormat(webp).contentType).toBe("image/webp");
  });

  it("rejects unknown formats and files above the upload limit", () => {
    expect(() => getReceiptImageFormat(new TextEncoder().encode("not an image"))).toThrow("JPEG, PNG, atau WebP");
    expect(() => getReceiptImageFormat(new Uint8Array(MAX_TRANSACTION_RECEIPT_BYTES + 1))).toThrow("maksimal berukuran 4 MB");
  });

  it("compresses large images to WebP and keeps the result within the storage target", async () => {
    const width = 1400;
    const height = 1000;
    const pixels = Buffer.alloc(width * height * 3);
    let seed = 12_345;
    for (let index = 0; index < pixels.length; index++) {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      pixels[index] = seed >>> 24;
    }
    const original = await sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    expect(original.length).toBeGreaterThan(MAX_COMPRESSED_RECEIPT_BYTES);
    expect(original.length).toBeLessThan(MAX_TRANSACTION_RECEIPT_BYTES);

    const compressed = await compressReceiptImage(new Uint8Array(original));
    const metadata = await sharp(compressed.bytes).metadata();
    expect(compressed.format).toEqual({ contentType: "image/webp", extension: "webp" });
    expect(compressed.bytes.length).toBeLessThan(original.length);
    expect(compressed.bytes.length).toBeLessThanOrEqual(MAX_COMPRESSED_RECEIPT_BYTES);
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBeLessThanOrEqual(1920);
  });
});
