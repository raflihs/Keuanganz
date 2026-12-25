import { NextResponse } from "next/server";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";

export async function GET() {
  try {
    const { admin } = await requireAdmin("viewer");
    const { data: logs } = await admin
      .from("admin_audit_logs")
      .select("id,admin_id,action,module,status,metadata,created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    return NextResponse.json({ logs: logs ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Admin audit history failed:", error);
    return NextResponse.json({ error: "Audit administrator tidak dapat dimuat." }, { status: 500 });
  }
}
