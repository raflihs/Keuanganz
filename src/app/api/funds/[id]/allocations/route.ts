import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fundAllocationSchema, generateFundScheduleDates } from "@/lib/fund-schema";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = fundAllocationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data alokasi tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  let dates: string[];
  try { dates = generateFundScheduleDates(parsed.data); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Jadwal alokasi tidak valid." }, { status: 400 }); }
  const { id: fundId } = await context.params;
  const allocationId = crypto.randomUUID();
  const { error } = await supabase.rpc("create_fund_allocation", {
    p_allocation_id: allocationId,
    p_fund_id: fundId,
    p_name: parsed.data.name,
    p_recipient: parsed.data.recipient ?? null,
    p_installment_amount: parsed.data.installment_amount,
    p_frequency: parsed.data.frequency,
    p_custom_interval_days: parsed.data.frequency === "custom" ? parsed.data.custom_interval_days : null,
    p_dates: dates,
    p_category_id: parsed.data.category_id ?? null,
    p_priority: parsed.data.priority,
    p_notes: parsed.data.notes ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: allocationId, dates }, { status: 201 });
}
