import { describe, expect, it } from "vitest";
import { getGeminiErrorMessage } from "@/lib/gemini-errors";

describe("getGeminiErrorMessage", () => {
  it("explains rejected API credentials without exposing the key", () => {
    const key = "test-api-secret";
    const message = getGeminiErrorMessage(403, { error: { message: `Rejected ${key}` } }, "gemini-3.8-flash", key);

    expect(message).toContain("Google menolak API key");
    expect(message).not.toContain(key);
  });

  it("identifies a model that is not available", () => {
    expect(getGeminiErrorMessage(404, null, "missing-model", "test-key"))
      .toContain("GEMINI_MODEL");
  });

  it("explains quota errors", () => {
    expect(getGeminiErrorMessage(429, null, "gemini-3.8-flash", "test-key"))
      .toContain("Kuota atau batas permintaan");
  });

  it("includes safe provider details for a rejected request", () => {
    expect(getGeminiErrorMessage(400, { error: { message: "Invalid generation config." } }, "gemini-3.8-flash", "test-key"))
      .toContain("Invalid generation config.");
  });
});
