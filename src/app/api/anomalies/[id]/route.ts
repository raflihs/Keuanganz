import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const actionSchema = z.object({ action: z.enum(["ignore", "confirm"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Tindakan anomali tidak valid." }, { status: 400 });
  const { id } = await context.params;
  const { data, error } = await supabase.from("financial_anomalies")
    .update({ status: parsed.data.action === "ignore" ? "ignored" : "confirmed", resolved_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("status", "open")
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Anomali tidak ditemukan atau sudah ditinjau." }, { status: 404 });
  return NextResponse.json({ success: true });
}
