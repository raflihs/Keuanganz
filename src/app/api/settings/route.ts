import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const settingsSchema = z.object({
  full_name: z.string().trim().max(120).optional(),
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
  daily_wisdom_time: z.string().regex(/^(?:[01]\d|2[0-3]):00$/).optional(),
  daily_tip_enabled: z.boolean().optional(),
  daily_tip_time: z.string().regex(/^(?:[01]\d|2[0-3]):00$/).optional(),
  daily_checkin_enabled: z.boolean().optional(),
  daily_checkin_time: z.string().regex(/^(?:[01]\d|2[0-3]):00$/).optional(),
  weekly_reflection_enabled: z.boolean().optional(),
  weekly_reflection_time: z.string().regex(/^(?:[01]\d|2[0-3]):00$/).optional(),
  notification_timezone: z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "UTC"]).optional(),
});

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const [{ data: profile, error: profileError }, { data: notifications, error: notificationsError }, { data: telegram, error: telegramError }] = await Promise.all([
    supabase.from("profiles").select("full_name,currency,timezone,appearance,payday_day").eq("user_id", user.id).maybeSingle(),
    supabase.from("notification_preferences").select("transaction_recorded,budget_alerts,large_expense_alerts,large_expense_threshold,daily_reminder,nightly_summary,bill_reminders,fund_payment_reminders,goal_reached,anomaly_alerts,daily_wisdom_enabled,daily_wisdom_time,daily_tip_enabled,daily_tip_time,daily_checkin_enabled,daily_checkin_time,weekly_reflection_enabled,weekly_reflection_time,timezone").eq("user_id", user.id).maybeSingle(),
    supabase.from("telegram_connections").select("telegram_user_id,linked_at").eq("user_id", user.id).maybeSingle(),
  ]);
  if (profileError || notificationsError || telegramError) return NextResponse.json({ error: profileError?.message ?? notificationsError?.message ?? telegramError?.message }, { status: 500 });
  return NextResponse.json({ profile, notifications, telegram: { linked: Boolean(telegram?.telegram_user_id), linkedAt: telegram?.linked_at ?? null } });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data pengaturan tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const profile: Record<string, unknown> = {};
  const notifications: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (["full_name", "currency", "timezone", "appearance", "payday_day"].includes(key)) profile[key] = value;
    else if (key === "notification_timezone") notifications.timezone = value;
    else notifications[key] = value;
  }
  const writes = [];
  if (Object.keys(profile).length) writes.push(supabase.from("profiles").update(profile).eq("user_id", user.id));
  if (Object.keys(notifications).length) {
    const preferenceWrite = async () => {
      const { data: existing, error: lookupError } = await supabase.from("notification_preferences")
        .select("user_id").eq("user_id", user.id).maybeSingle();
      if (lookupError) return { error: lookupError };
      if (existing) {
        const { data, error } = await supabase.from("notification_preferences").update(notifications)
          .eq("user_id", user.id).select("user_id").maybeSingle();
        if (error || data) return { error };
      }
      const { error: insertError } = await supabase.from("notification_preferences")
        .insert({ user_id: user.id, ...notifications });
      if (insertError?.code === "23505") {
        const { error } = await supabase.from("notification_preferences").update(notifications).eq("user_id", user.id);
        return { error };
      }
      return { error: insertError };
    };
    writes.push(preferenceWrite());
  }
  const results = await Promise.all(writes);
  const failure = results.find((result) => result.error);
  if (failure?.error) return NextResponse.json({ error: failure.error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
