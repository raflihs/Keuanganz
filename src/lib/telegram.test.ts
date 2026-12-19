import { describe, expect, it } from "vitest";
import { getTelegramCommand, isTelegramGroupCommandAllowed } from "@/lib/telegram";

describe("Telegram group command handling", () => {
  it("parses commands addressed to the bot", () => {
    expect(getTelegramCommand("/wisdom@FinoraBot")).toBe("/wisdom");
    expect(getTelegramCommand("Pengeluaran 10000 makan")).toBeNull();
  });

  it("allows only non-personal commands in groups", () => {
    expect(isTelegramGroupCommandAllowed("/wisdom")).toBe(true);
    expect(isTelegramGroupCommandAllowed("/help")).toBe(true);
    expect(isTelegramGroupCommandAllowed("/saldo")).toBe(false);
    expect(isTelegramGroupCommandAllowed("/catat")).toBe(false);
    expect(isTelegramGroupCommandAllowed("/aktivitas")).toBe(false);
    expect(isTelegramGroupCommandAllowed("/favoritewisdom")).toBe(false);
  });
});
