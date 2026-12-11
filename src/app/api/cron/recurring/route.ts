import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

function nextDate(current: Date, frequency: string) {
  const result = new Date(current);
  if (frequency === "weekly") result.setDate(result.getDate() + 7);
  else if (frequency === "yearly") result.setFullYear(result.getFullYear() + 1);
  else {
    const originalDay = result.getDate();
    result.setDate(1);
    result.setMonth(result.getMonth() + 1);
    const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
    result.setDate(Math.min(originalDay, lastDay));
  }
  return result;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const admin = createAdminClient();
  const todayJakarta = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const { data: schedules, error } = await admin.from("recurring_transactions").select("id,user_id,type,amount,category_id,account_id,description,frequency,next_occurrence").eq("is_active", true).lte("next_occurrence", todayJakarta).limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let created = 0;
  for (const schedule of schedules ?? []) {
    let occurrence = new Date(`${schedule.next_occurrence}T00:00:00Z`);
    while (occurrence.toISOString().slice(0, 10) <= todayJakarta) {
      const occurrenceDate = occurrence.toISOString().slice(0, 10);
      const { error: insertError } = await admin.from("transactions").insert({
        user_id: schedule.user_id, type: schedule.type, amount: schedule.amount, category_id: schedule.category_id,
        account_id: schedule.account_id, description: schedule.description, occurred_at: `${occurrenceDate}T12:00:00+07:00`,
        source: "web", idempotency_key: `recurring:${schedule.id}:${occurrenceDate}`,
      });
      if (insertError && insertError.code !== "23505") return NextResponse.json({ error: insertError.message }, { status: 500 });
      if (!insertError) created++;
      occurrence = nextDate(occurrence, schedule.frequency);
    }
    const { error: updateError } = await admin.from("recurring_transactions").update({ next_occurrence: occurrence.toISOString().slice(0, 10) }).eq("id", schedule.id);
    if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  return NextResponse.json({ processed: schedules?.length ?? 0, created });
}
