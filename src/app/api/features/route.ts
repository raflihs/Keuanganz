import { NextResponse } from "next/server";
import { z } from "zod";
import { parseFeaturePreferences } from "@/lib/feature-preferences";
import { createClient } from "@/lib/supabase/server";

const featurePatchSchema = z.object({
  features: z.object({
    purchase_decision: z.boolean().optional(),
    automatic_categorization: z.boolean().optional(),
    spending_heatmap: z.boolean().optional(),
    sankey_cash_flow: z.boolean().optional(),
    financial_timeline: z.boolean().optional(),
    budget_comparison: z.boolean().optional(),
    expense_leaderboard: z.boolean().optional(),
    monthly_wrapped: z.boolean().optional(),
    custom_dashboard: z.boolean().optional(),
  }).strict().refine((value) => Object.keys(value).length > 0),
}).strict();

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { data: profile, error } = await supabase.from("profiles")
    .select("feature_preferences").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const preferences = parseFeaturePreferences(profile?.feature_preferences);
  const { data: globalFlags } = await supabase
    .from("feature_flags")
    .select("key,enabled,beta,starts_at,ends_at");
  for (const flag of globalFlags ?? []) {
    const key = flag.key as keyof typeof preferences;
    if (key in preferences) {
      const scheduledEnabled = (flag.starts_at ? new Date(flag.starts_at).getTime() <= Date.now() : true)
        && (flag.ends_at ? new Date(flag.ends_at).getTime() >= Date.now() : true);
      preferences[key] = Boolean(flag.enabled && !flag.beta && scheduledEnabled);
    }
  }
  return NextResponse.json({
    features: preferences,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = featurePatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Preferensi fitur tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("feature_preferences").eq("user_id", user.id).maybeSingle();
  if (profileError) return NextResponse.json({ error: profileError.message }, { status: 500 });
  const features = { ...parseFeaturePreferences(profile?.feature_preferences), ...parsed.data.features };
  const { data: updated, error } = await supabase.from("profiles").update({ feature_preferences: features })
    .eq("user_id", user.id).select("user_id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Profil pengguna tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ features }, { headers: { "Cache-Control": "private, no-store" } });
}
