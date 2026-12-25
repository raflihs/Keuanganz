import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const allowedFeatures = new Set([
  "dashboard", "transactions", "accounts", "categories", "budgets",
  "goals", "funds", "reports", "calendar", "insights", "telegram",
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });

  const body = await request.json() as { feature?: string; action?: string };
  if (!body.feature || !allowedFeatures.has(body.feature)) {
    return NextResponse.json({ error: "Fitur event tidak valid." }, { status: 400 });
  }
  const action = (body.action ?? "view").replace(/[^a-z0-9_.-]/gi, "").slice(0, 80);

  try {
    const admin = createAdminClient();
    await admin.from("user_activity_events").insert({
      user_id: user.id,
      event_type: "feature_used",
      feature: body.feature,
      action,
      status: "success",
      source: "web",
      metadata: {},
    });
    return NextResponse.json({ recorded: true });
  } catch (error) {
    console.error("User activity event failed:", error);
    return NextResponse.json({ error: "Event aktivitas tidak dapat disimpan." }, { status: 500 });
  }
}
