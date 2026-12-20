import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const scheduleStatusSchema = z.object({ status: z.enum(["unpaid", "scheduled", "awaiting_confirmation", "cancelled"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = scheduleStatusSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Status pembayaran tidak valid." }, { status: 400 });
  const { id } = await context.params;
  const { data, error } = await supabase.rpc("update_fund_payment_schedule_status", {
    p_schedule_id: id,
    p_status: parsed.data.status,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: data, success: true });
}
