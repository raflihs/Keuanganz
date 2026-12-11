import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram";

const contributionSchema = z.object({
  amount: z.coerce.number().positive().max(999999999999),
  note: z.string().max(180).optional().nullable(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = contributionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data setoran tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { id } = await context.params;
  const { data: goalBefore, error: goalError } = await supabase.from("savings_goals").select("name,status,current_amount,target_amount").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (goalError) return NextResponse.json({ error: goalError.message }, { status: 500 });
  if (!goalBefore) return NextResponse.json({ error: "Target tabungan tidak ditemukan." }, { status: 404 });
  const { data, error } = await supabase.from("savings_contributions").insert({ ...parsed.data, goal_id: id, user_id: user.id }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (goalBefore.status !== "completed" && Number(goalBefore.current_amount) + parsed.data.amount >= Number(goalBefore.target_amount)) {
    const [{ data: preferences }, { data: connection }] = await Promise.all([
      supabase.from("notification_preferences").select("goal_reached").eq("user_id", user.id).maybeSingle(),
      supabase.from("telegram_connections").select("telegram_chat_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (preferences?.goal_reached && connection?.telegram_chat_id) {
      try { await sendTelegramMessage(connection.telegram_chat_id, `🎉 Target tabungan tercapai: ${goalBefore.name}!`); }
      catch (notificationError) { console.error("Setoran tabungan tersimpan, tetapi notifikasi Telegram gagal dikirim:", notificationError); }
    }
  }
  return NextResponse.json({ id: data.id }, { status: 201 });
}
