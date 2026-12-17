import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  const [{ data: reminders, error: reminderError }, { data: events, error: eventError }] = await Promise.all([
    supabase.from("daily_transaction_reminder_logs")
      .select("id,reminder_date,status,transaction_count,income_total,expense_total,transfer_count,error_message,delivered_at,created_at")
      .eq("user_id", user.id)
      .order("reminder_date", { ascending: false })
      .limit(30),
    supabase.from("system_event_logs")
      .select("id,event_type,status,command,channel,error_message,created_at,completed_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const error = reminderError ?? eventError;
  if (error) {
    console.error("Log sistem tidak dapat dimuat:", error);
    return NextResponse.json({ error: "Log sistem tidak dapat dimuat. Pastikan seluruh migration log sudah diterapkan." }, { status: 500 });
  }
  return NextResponse.json({ reminders: reminders ?? [], events: events ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
