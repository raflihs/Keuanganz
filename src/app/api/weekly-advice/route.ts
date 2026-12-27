import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { formatWeeklyFinancialAdvice, loadWeeklyFinancialAdvice } from "@/lib/weekly-financial-advice";
import { sendTelegramMessage } from "@/lib/telegram";

const requestSchema = z.object({ send_to_telegram: z.boolean().default(false) });

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan saran mingguan tidak valid." }, { status: 400 });

  try {
    const advice = await loadWeeklyFinancialAdvice(supabase, user.id);
    let sent = false;
    if (parsed.data.send_to_telegram) {
      const { data: connection, error } = await supabase.from("telegram_connections")
        .select("telegram_chat_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!connection?.telegram_chat_id) {
        return NextResponse.json({ error: "Hubungkan Telegram melalui Pengaturan terlebih dahulu." }, { status: 400 });
      }
      await sendTelegramMessage(connection.telegram_chat_id, formatWeeklyFinancialAdvice(advice));
      sent = true;
    }

    return NextResponse.json({ advice, sent });
  } catch (error) {
    console.error("Saran keuangan mingguan gagal dibuat:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Saran keuangan mingguan tidak dapat dibuat.",
    }, { status: 500 });
  }
}
