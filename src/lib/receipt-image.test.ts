import { describe, expect, it } from "vitest";
import { getReceiptImageFormat, MAX_TRANSACTION_RECEIPT_BYTES } from "./receipt-image";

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
});
