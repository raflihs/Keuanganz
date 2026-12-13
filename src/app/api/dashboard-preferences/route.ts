import { NextResponse } from "next/server";
import { z } from "zod";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { createClient } from "@/lib/supabase/server";

const widgetIds = ["spending_heatmap", "sankey_cash_flow", "financial_timeline", "budget_comparison", "expense_leaderboard"] as const;
const preferencesSchema = z.object({
  widget_order: z.array(z.enum(widgetIds)).length(widgetIds.length),
}).strict().refine((value) => new Set(value.widget_order).size === value.widget_order.length);

function validWidgetOrder(value: unknown) {
  const selected = Array.isArray(value) ? value.filter((item): item is typeof widgetIds[number] =>
    typeof item === "string" && widgetIds.some((id) => id === item),
  ) : [];
  return [...new Set(selected), ...widgetIds.filter((id) => !selected.includes(id))];
}

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { data, error } = await supabase.from("dashboard_preferences")
    .select("widget_order").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ widget_order: validWidgetOrder(data?.widget_order) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "custom_dashboard")) {
      return NextResponse.json({ error: "Pengaturan dashboard dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Preferensi fitur tidak dapat dimuat." }, { status: 500 });
  }
  const parsed = preferencesSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Urutan widget tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { data, error } = await supabase.from("dashboard_preferences").upsert({
    user_id: user.id,
    widget_order: parsed.data.widget_order,
  }, { onConflict: "user_id" }).select("widget_order").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ widget_order: data.widget_order }, { headers: { "Cache-Control": "private, no-store" } });
}
