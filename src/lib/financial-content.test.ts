import { describe, expect, it } from "vitest";
import {
  getFallbackFinancialContent,
  getFallbackFinancialContentPool,
  getFinancialContentFingerprint,
  getFinancialContentPrompt,
  validateGeneratedFinancialContents,
  type FinancialContentType,
} from "@/lib/financial-content";

const dailyTypes: FinancialContentType[] = ["daily_wisdom", "daily_tip", "saving_challenge", "financial_motivation", "financial_education"];

describe("daily financial content", () => {
  it("uses a deterministic, Indonesian fallback for every content type", () => {
    for (const contentType of [...dailyTypes, "weekly_reflection"] as const) {
      const first = getFallbackFinancialContent(contentType, "2026-12-14");
      expect(first).toEqual(getFallbackFinancialContent(contentType, "2026-12-14"));
      expect(first.content_type).toBe(contentType);
      expect(first.content.length).toBeGreaterThan(20);
      expect(first.source_type).toBe("fallback");
    }
  });

  it("provides 30 distinct fallback items for manual rotation when Gemini is unavailable", () => {
    for (const contentType of [...dailyTypes, "weekly_reflection"] as const) {
      const pool = getFallbackFinancialContentPool(contentType, "2026-12-14");
      expect(pool).toHaveLength(30);
      expect(new Set(pool.map((item) => getFinancialContentFingerprint(item.title, item.content))).size).toBe(pool.length);
      expect(pool.some((item) => item.content_type !== contentType)).toBe(false);
    }
  });

  it("does not repeat the daily fallback content over a 30-day cycle", () => {
    for (const contentType of [...dailyTypes, "weekly_reflection"] as const) {
      const start = new Date("2026-01-01T12:00:00Z");
      const fingerprints = Array.from({ length: 30 }, (_, offset) => {
        const date = new Date(start);
        date.setUTCDate(date.getUTCDate() + offset);
        return getFallbackFinancialContent(contentType, date.toISOString().slice(0, 10));
      }).map((item) => getFinancialContentFingerprint(item.title, item.content));
      expect(new Set(fingerprints).size).toBe(30);
    }
  });

  it("requests only the requested content types without invented attribution", () => {
    const prompt = getFinancialContentPrompt(["daily_wisdom"], "2026-12-14");
    expect(prompt).toContain("daily_wisdom");
    expect(prompt).toContain("Jangan mengarang kutipan/atribusi tokoh");
  });

  it("accepts a complete safe batch and rejects missing types or misleading promises", () => {
    const batch = dailyTypes.map((content_type) => ({
      content_type,
      title: `Judul ${content_type}`,
      content: "Langkah sederhana ini membantu Anda meninjau keuangan dan membuat pilihan sesuai kebutuhan.",
      category: "Money Management",
    }));
    expect(validateGeneratedFinancialContents(batch, dailyTypes)).toHaveLength(dailyTypes.length);
    expect(validateGeneratedFinancialContents(batch.slice(1), dailyTypes)).toBeNull();
    expect(validateGeneratedFinancialContents(
      batch.map((item) => item.content_type === "daily_wisdom" ? { ...item, content: "Keuntungan pasti tanpa risiko, ini jaminan keuntungan untuk Anda." } : item),
      dailyTypes,
    )).toBeNull();
    expect(validateGeneratedFinancialContents(
      batch.map((item) => item.content_type === "daily_wisdom" ? { ...item, content: "Uang yang direncanakan dengan baik membantu tujuan. — Warren Buffett" } : item),
      dailyTypes,
    )).toBeNull();
  });
});
