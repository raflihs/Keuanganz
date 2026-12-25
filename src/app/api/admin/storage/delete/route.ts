import { NextResponse } from "next/server";
import { requireAdmin, AdminAuthorizationError } from "@/lib/supabase/admin-auth";

export async function POST(request: Request) {
  try {
    const { admin, user, role } = await requireAdmin("admin");
    if (role === "viewer") return NextResponse.json({ error: "Izin tidak mencukupi." }, { status: 403 });
    const body = await request.json() as { bucket?: string; path?: string; reason?: string };
    if (!body.bucket || !body.path || !body.reason || body.reason.trim().length < 5) {
      return NextResponse.json({ error: "Bucket, path, dan alasan penghapusan wajib diisi." }, { status: 400 });
    }
    const { error } = await admin.storage.from(body.bucket).remove([body.path]);
    if (error) throw error;

    await admin.from("user_activity_events").insert({
      user_id: user.id,
      event_type: "admin.storage_file_deleted",
      feature: "storage",
      action: "delete",
      status: "success",
      source: "admin",
      metadata: { bucket: body.bucket, file_name: body.path, reason: body.reason.trim().slice(0, 300) },
    });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Admin storage delete failed:", error);
    return NextResponse.json({ error: "File tidak dapat dihapus." }, { status: 500 });
  }
}
