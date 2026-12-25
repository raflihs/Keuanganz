import { NextResponse } from "next/server";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { writeAdminAudit } from "@/lib/admin/audit";
import { runDatabaseIntegrityScan } from "@/lib/admin/integrity";

export async function GET(request: Request) {
  try {
    const { admin, user } = await requireAdmin("viewer");
    const url = new URL(request.url);
    const scanId = url.searchParams.get("scanId");
    const format = url.searchParams.get("format");

    if (scanId) {
      const [{ data: scan }, { data: findings }] = await Promise.all([
        admin.from("database_integrity_scans").select("id,status,started_at,completed_at,findings_count,critical_count,warning_count,information_count,summary").eq("id", scanId).maybeSingle(),
        admin.from("database_integrity_findings").select("id,severity,code,title,description,recommendation,entity_type,entity_id,status,metadata,created_at,resolved_at").eq("scan_id", scanId).order("severity").order("created_at", { ascending: false }),
      ]);
      if (!scan) return NextResponse.json({ error: "Hasil pemeriksaan tidak ditemukan." }, { status: 404 });

      if (format === "csv") {
        const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
        const header = ["severity", "code", "title", "description", "recommendation", "entity_type", "entity_id", "status"];
        const rows = (findings ?? []).map((finding) => [finding.severity, finding.code, finding.title, finding.description, finding.recommendation, finding.entity_type, finding.entity_id, finding.status].map(escape).join(","));
        await writeAdminAudit(admin, user.id, "integrity_scan_export", "integrity", "success", { scan_id: scanId, format: "csv" });
        return new NextResponse([header.join(","), ...rows].join("\n"), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="finora-integrity-${scanId}.csv"`,
            "Cache-Control": "private, no-store",
          },
        });
      }
      await writeAdminAudit(admin, user.id, "integrity_scan_view", "integrity", "success", { scan_id: scanId });
      return NextResponse.json({ scan, findings: findings ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const { data: scans } = await admin
      .from("database_integrity_scans")
      .select("id,status,started_at,completed_at,findings_count,critical_count,warning_count,information_count,summary")
      .order("started_at", { ascending: false })
      .limit(30);
    await writeAdminAudit(admin, user.id, "integrity_history_view", "integrity", "success", {});
    return NextResponse.json({ scans: scans ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Integrity history failed:", error);
    return NextResponse.json({ error: "Riwayat integrity tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST() {
  try {
    const { admin, user } = await requireAdmin("admin");
    const { data: scan, error: scanError } = await admin
      .from("database_integrity_scans")
      .insert({ initiated_by: user.id, status: "running" })
      .select("id")
      .single();
    if (scanError) throw scanError;

    try {
      const findings = await runDatabaseIntegrityScan(admin);
      const counts = {
        critical: findings.filter((finding) => finding.severity === "critical").length,
        warning: findings.filter((finding) => finding.severity === "warning").length,
        information: findings.filter((finding) => finding.severity === "information").length,
      };
      if (findings.length) {
        const { error: findingsError } = await admin.from("database_integrity_findings").insert(
          findings.map((finding) => ({
            scan_id: scan.id,
            severity: finding.severity,
            code: finding.code,
            title: finding.title,
            description: finding.description,
            recommendation: finding.recommendation,
            entity_type: finding.entityType ?? null,
            entity_id: finding.entityId ?? null,
            metadata: finding.metadata ?? {},
          })),
        );
        if (findingsError) throw findingsError;
      }
      await admin.from("database_integrity_scans").update({
        status: "completed",
        completed_at: new Date().toISOString(),
        findings_count: findings.length,
        critical_count: counts.critical,
        warning_count: counts.warning,
        information_count: counts.information,
        summary: { checks: ["duplicate_transactions", "orphan_user_relations", "invalid_accounts", "invalid_categories", "fund_payment_records", "allocation_totals"], clean: counts.critical === 0 && counts.warning === 0 },
      }).eq("id", scan.id);
      await writeAdminAudit(admin, user.id, "integrity_scan_run", "integrity", "success", { scan_id: scan.id, findings_count: findings.length, ...counts });
      return NextResponse.json({ scanId: scan.id, findingsCount: findings.length, ...counts });
    } catch (error) {
      await admin.from("database_integrity_scans").update({
        status: "failed",
        completed_at: new Date().toISOString(),
        summary: { error: error instanceof Error ? error.message.slice(0, 500) : "Integrity scan failed" },
      }).eq("id", scan.id);
      await writeAdminAudit(admin, user.id, "integrity_scan_run", "integrity", "failed", { scan_id: scan.id });
      throw error;
    }
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Integrity scan failed:", error);
    return NextResponse.json({ error: "Pemeriksaan integritas gagal dijalankan." }, { status: 500 });
  }
}
