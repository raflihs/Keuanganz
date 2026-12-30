import { z } from "zod";

const scheduledHour = z.string()
  .regex(/^(?:[01]\d|2[0-3]):00(?::00)?$/)
  .transform((value) => value.slice(0, 5));

export const settingsSchema = z.object({
  full_name: z.string().trim().max(120).nullable().optional(),
  currency: z.enum(["IDR", "USD", "SGD", "AUD", "EUR"]).optional(),
  timezone: z.string().max(80).optional(),
  appearance: z.enum(["dark", "light", "system"]).optional(),
  payday_day: z.coerce.number().int().min(1).max(31).optional(),
  transaction_recorded: z.boolean().optional(),
  budget_alerts: z.boolean().optional(),
  large_expense_alerts: z.boolean().optional(),
  large_expense_threshold: z.coerce.number().positive().max(999999999999).optional(),
  daily_reminder: z.boolean().optional(),
  nightly_summary: z.boolean().optional(),
  bill_reminders: z.boolean().optional(),
  fund_payment_reminders: z.boolean().optional(),
  goal_reached: z.boolean().optional(),
  anomaly_alerts: z.boolean().optional(),
  daily_wisdom_enabled: z.boolean().optional(),
  daily_wisdom_time: scheduledHour.optional(),
  daily_tip_enabled: z.boolean().optional(),
  daily_tip_time: scheduledHour.optional(),
  daily_checkin_enabled: z.boolean().optional(),
  daily_checkin_time: scheduledHour.optional(),
  weekly_reflection_enabled: z.boolean().optional(),
  weekly_reflection_time: scheduledHour.optional(),
  notification_timezone: z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "UTC"]).optional(),
});
