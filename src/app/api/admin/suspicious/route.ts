import { NextResponse } from "next/server";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { writeAdminAudit } from "@/lib/admin/audit";

export async function GET() {
  try {
    const { admin, user } = await requireAdmin("viewer");
    const { data: events } = await admin
      .from("suspicious_activity_events")
      .select("id,user_id,event_type,source,risk_level,indicator,status,detected_at,resolved_at")
      .order("detected_at", { ascending: false })
      .limit(100);
    await writeAdminAudit(admin, user.id, "suspicious_activity_view", "security", "success", {});
    return NextResponse.json({ events: events ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Suspicious activity history failed:", error);
    return NextResponse.json({ error: "Riwayat aktivitas mencurigakan tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST() {
  try {
    const { admin, user } = await requireAdmin("admin");
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [{ data: failedApi }, { data: blockedEvents }, { data: failedSystem }] = await Promise.all([
      admin.from("api_request_logs").select("id,status_code,created_at").gte("created_at", hourAgo).gte("status_code", 400).limit(500),
      admin.from("user_activity_events").select("id,status,created_at").eq("status", "blocked").gte("created_at", hourAgo).limit(500),
      admin.from("system_event_logs").select("id,status,created_at").eq("status", "failed").gte("created_at", hourAgo).limit(500),
    ]);

    const detections: { event_type: string; source: string; risk_level: "low" | "medium" | "high" | "critical"; indicator: Record<string, unknown> }[] = [];
    if ((failedApi ?? []).length >= 10) detections.push({
      event_type: "api_error_spike",
      source: "api_request_logs",
      risk_level: "high",
      indicator: { failure_count_60m: (failedApi ?? []).length, threshold: 10 },
    });
    if ((blockedEvents ?? []).length >= 5) detections.push({
      event_type: "repeated_blocked_access",
      source: "user_activity_events",
      risk_level: "high",
      indicator: { blocked_count_60m: (blockedEvents ?? []).length, threshold: 5 },
    });
    if ((failedSystem ?? []).length >= 5) detections.push({
      event_type: "system_error_spike",
      source: "system_event_logs",
      risk_level: "medium",
      indicator: { failed_count_60m: (failedSystem ?? []).length, threshold: 5 },
    });

    let created = 0;
    for (const detection of detections) {
      const { data: existing } = await admin
        .from("suspicious_activity_events")
        .select("id")
        .eq("event_type", detection.event_type)
        .eq("status", "open")
        .gte("detected_at", hourAgo)
        .limit(1);
      if (existing?.length) continue;
      const { error } = await admin.from("suspicious_activity_events").insert(detection);
      if (error) throw error;
      created++;
    }
    await writeAdminAudit(admin, user.id, "suspicious_activity_detect", "security", "success", { created, detections_evaluated: detections.length });
    return NextResponse.json({ created, detectionsEvaluated: detections.length });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Suspicious activity detection failed:", error);
    return NextResponse.json({ error: "Deteksi aktivitas mencurigakan gagal dijalankan." }, { status: 500 });
  }
}
