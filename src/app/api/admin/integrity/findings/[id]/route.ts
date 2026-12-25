import { NextResponse } from "next/server";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { writeAdminAudit } from "@/lib/admin/audit";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { admin, user } = await requireAdmin("admin");
    const { id } = await context.params;
    const body = await request.json() as { status?: "investigating" | "resolved" | "accepted_risk"; note?: string };
    if (!body.status || !["investigating", "resolved", "accepted_risk"].includes(body.status)) {
      return NextResponse.json({ error: "Status temuan tidak valid." }, { status: 400 });
    }
    if (body.note && body.note.length > 500) return NextResponse.json({ error: "Catatan terlalu panjang." }, { status: 400 });
    const update = body.status === "investigating"
      ? { status: body.status, resolved_at: null, resolved_by: null, metadata: { note: body.note?.slice(0, 500) } }
      : { status: body.status, resolved_at: new Date().toISOString(), resolved_by: user.id, metadata: { note: body.note?.slice(0, 500) } };
    const { error } = await admin.from("database_integrity_findings").update(update).eq("id", id);
    if (error) throw error;
    await writeAdminAudit(admin, user.id, "integrity_finding_status", "integrity", "success", { finding_id: id, status: body.status });
    return NextResponse.json({ updated: true });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Integrity finding update failed:", error);
    return NextResponse.json({ error: "Status temuan tidak dapat diperbarui." }, { status: 500 });
  }
}
