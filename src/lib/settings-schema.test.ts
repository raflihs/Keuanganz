import { describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/settings-schema";

describe("settings validation", () => {
  it("accepts persisted PostgreSQL time values and normalizes them for saving", () => {
    const result = settingsSchema.safeParse({
      full_name: null,
      currency: "IDR",
      timezone: "Asia/Jakarta",
      appearance: "dark",
      payday_day: 30,
      daily_wisdom_enabled: true,
      daily_wisdom_time: "07:00:00",
      daily_tip_enabled: true,
      daily_tip_time: "08:00:00",
      daily_checkin_enabled: true,
      daily_checkin_time: "20:00:00",
      weekly_reflection_enabled: true,
      weekly_reflection_time: "19:00:00",
      notification_timezone: "Asia/Jakarta",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.payday_day).toBe(30);
    expect(result.data.full_name).toBeNull();
    expect(result.data.daily_wisdom_time).toBe("07:00");
    expect(result.data.daily_tip_time).toBe("08:00");
    expect(result.data.daily_checkin_time).toBe("20:00");
    expect(result.data.weekly_reflection_time).toBe("19:00");
  });

  it("rejects payday days outside the supported calendar range", () => {
    expect(settingsSchema.safeParse({ payday_day: 32 }).success).toBe(false);
    expect(settingsSchema.safeParse({ payday_day: 0 }).success).toBe(false);
  });
});
