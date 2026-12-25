import { NextResponse } from "next/server";
import { requireAdmin, AdminAuthorizationError } from "@/lib/supabase/admin-auth";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { admin, user } = await requireAdmin("admin");
    const { id } = await context.params;
    const body = await request.json() as { status?: "acknowledged" | "resolved" };
    if (!body.status || !["acknowledged", "resolved"].includes(body.status)) {
      return NextResponse.json({ error: "Status alert tidak valid." }, { status: 400 });
    }
    const update = body.status === "resolved"
      ? { status: body.status, resolved_at: new Date().toISOString() }
      : { status: body.status, acknowledged_at: new Date().toISOString() };
    const { error } = await admin.from("admin_alerts").update(update).eq("id", id);
    if (error) throw error;
    await admin.from("user_activity_events").insert({
      user_id: user.id,
      event_type: `admin.alert_${body.status}`,
      feature: "alerts",
      action: body.status,
      status: "success",
      source: "admin",
      metadata: { alert_id: Number(id) },
    });
    return NextResponse.json({ updated: true });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Admin alert update failed:", error);
    return NextResponse.json({ error: "Status alert tidak dapat diperbarui." }, { status: 500 });
  }
}
