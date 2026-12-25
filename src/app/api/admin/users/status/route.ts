import { NextResponse } from "next/server";
import { requireAdmin, AdminAuthorizationError } from "@/lib/supabase/admin-auth";

export async function POST(request: Request) {
  try {
    const { admin, user, role } = await requireAdmin("super_admin");
    if (role !== "super_admin") return NextResponse.json({ error: "Hanya super admin yang dapat mengubah status akun." }, { status: 403 });
    const body = await request.json() as { userId?: string; status?: "active" | "suspended"; reason?: string };
    if (!body.userId || !body.status || !body.reason || body.reason.trim().length < 5) {
      return NextResponse.json({ error: "User, status, dan alasan wajib diisi." }, { status: 400 });
    }
    if (body.userId === user.id) {
      return NextResponse.json({ error: "Akun administrator aktif tidak dapat dinonaktifkan sendiri." }, { status: 400 });
    }
    const bannedUntil = body.status === "suspended"
      ? "2099-12-31T23:59:59Z"
      : null;
    const { error } = await admin.auth.admin.updateUserById(body.userId, { ban_duration: bannedUntil ?? "none" });
    if (error) throw error;

    await admin.from("user_activity_events").insert({
      user_id: user.id,
      event_type: `admin.user_${body.status}`,
      feature: "users",
      action: body.status,
      status: "success",
      source: "admin",
      metadata: { target_user_id: body.userId, reason: body.reason.trim().slice(0, 300) },
    });
    return NextResponse.json({ updated: true });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses super administrator diperlukan." }, { status: 403 });
    console.error("Admin user status update failed:", error);
    return NextResponse.json({ error: "Status akun tidak dapat diperbarui." }, { status: 500 });
  }
}
