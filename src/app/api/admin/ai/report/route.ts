import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { writeAdminAudit } from "@/lib/admin/audit";

const reportSchema = z.object({
  reportType: z.enum(["daily","weekly","monthly","manual"]),
});

export async function GET() {
  try {
    const { admin } = await requireAdmin("viewer");
    const { data: reports } = await admin.from("system_reports").select("id,report_type,title,content,created_at").order("created_at", { ascending: false }).limit(100);
    return NextResponse.json({ reports: reports ?? [] });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    return NextResponse.json({ error: "Riwayat laporan tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { admin, user } = await requireAdmin("admin");
    const parsed = reportSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Jenis laporan tidak valid." }, { status: 400 });
    const [{ data: users }, transactionsCount, { data: aiHistory }, { data: jobLogs }, { data: incidents }, { data: snapshots }] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("transactions").select("id", { count: "exact", head: true }),
      admin.from("ai_assistant_history").select("id,created_at").limit(5000),
      admin.from("background_job_logs").select("id,status").order("started_at", { ascending: false }).limit(500),
      admin.from("system_incidents").select("id,status,severity").limit(500),
      admin.from("system_metrics_snapshots").select("database_bytes,storage_bytes,auth_users,captured_at").order("captured_at", { ascending: false }).limit(1),
    ]);
    const authUsers = users?.users ?? [];
    const now = Date.now();
    const day = 86_400_000;
    const active7d = authUsers.filter((item) => item.last_sign_in_at && now - new Date(item.last_sign_in_at).getTime() < 7 * day).length;
    const failedJobs = (jobLogs ?? []).filter((job) => job.status === "failed").length;
    const openIncidents = (incidents ?? []).filter((incident) => !["resolved", "closed"].includes(incident.status)).length;
    const content = {
      summary: "Laporan sistem Finora dibuat dari metrik aplikasi yang tersedia.",
      registered_users: authUsers.length,
      active_users_7d: active7d,
      transactions_aggregate: transactionsCount.count ?? 0,
      ai_assistant_records: (aiHistory ?? []).length,
      failed_background_jobs: failedJobs,
      open_incidents: openIncidents,
      snapshot: snapshots?.[0] ?? null,
      generated_at: new Date().toISOString(),
      personal_financial_details_excluded: true,
    };
    const title = `Finora ${parsed.data.reportType} system report`;
    const { data: report, error } = await admin.from("system_reports").insert({ report_type: parsed.data.reportType, title, content, generated_by: user.id }).select("id,title,content,created_at").single();
    if (error) throw error;
    await writeAdminAudit(admin, user.id, "ai_daily_report_generate", "ai_reports", "success", { report_id: report.id, report_type: parsed.data.reportType });
    return NextResponse.json({ report });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Admin report generation failed:", error);
    return NextResponse.json({ error: "Laporan sistem tidak dapat dibuat." }, { status: 500 });
  }
}
