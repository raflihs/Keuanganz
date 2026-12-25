import { NextResponse } from "next/server";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { writeAdminAudit } from "@/lib/admin/audit";

export async function GET() {
  try {
    const { admin, user } = await requireAdmin("viewer");
    const [
      flags,
      assignments,
      flagHistory,
      maintenance,
      incidents,
      incidentHistory,
      backups,
      recoveryTests,
      healthSnapshots,
      reports,
      retentionPolicies,
      deletionRequests,
      tickets,
      adoptionEvents,
    ] = await Promise.all([
      admin.from("feature_flags").select("key,label,description,enabled,beta,starts_at,ends_at,note,updated_at").order("key"),
      admin.from("feature_flag_assignments").select("id,flag_key,user_id,group_key,enabled,note,created_at").order("created_at", { ascending: false }).limit(500),
      admin.from("feature_flag_history").select("id,flag_key,changed_by,old_value,new_value,note,created_at").order("created_at", { ascending: false }).limit(200),
      admin.from("maintenance_settings").select("id,enabled,message,estimated_end_at,updated_at").eq("id", 1).maybeSingle(),
      admin.from("system_incidents").select("id,title,category,severity,description,impact,status,started_at,resolved_at,owner_id,resolution,created_at").order("created_at", { ascending: false }).limit(200),
      admin.from("system_incident_history").select("id,incident_id,actor_id,action,metadata,created_at").order("created_at", { ascending: false }).limit(500),
      admin.from("backup_logs").select("id,provider,status,started_at,completed_at,size_bytes,location,retention_days,integrity_verified,error_message,created_at").order("created_at", { ascending: false }).limit(200),
      admin.from("recovery_test_logs").select("id,backup_id,status,environment,started_at,completed_at,error_message,created_at").order("created_at", { ascending: false }).limit(200),
      admin.from("system_health_snapshots").select("id,captured_at,database_connected,storage_connected,auth_connected,telegram_configured,ai_configured,cron_configured,metadata").order("captured_at", { ascending: false }).limit(90),
      admin.from("system_reports").select("id,report_type,title,content,generated_by,created_at").order("created_at", { ascending: false }).limit(100),
      admin.from("data_retention_policies").select("id,label,table_name,retention_days,soft_delete,notes,updated_at").order("id"),
      admin.from("data_deletion_requests").select("id,user_id,reason,status,requested_at,completed_at,reviewed_by,metadata").order("requested_at", { ascending: false }).limit(200),
      admin.from("support_tickets").select("id,ticket_number,user_id,category,subject,description,priority,status,assigned_admin_id,first_response_at,resolved_at,closed_at,created_at").order("created_at", { ascending: false }).limit(500),
      admin.from("user_activity_events").select("feature,status,created_at").order("created_at", { ascending: false }).limit(5000),
    ]);

    const adoption = new Map<string, number>();
    for (const event of adoptionEvents.data ?? []) {
      if (!event.feature) continue;
      adoption.set(event.feature, (adoption.get(event.feature) ?? 0) + 1);
    }

    await writeAdminAudit(admin, user.id, "advanced_platform_view", "platform", "success", {});
    return NextResponse.json({
      flags: flags.data ?? [],
      assignments: assignments.data ?? [],
      flagHistory: flagHistory.data ?? [],
      maintenance: maintenance.data,
      incidents: incidents.data ?? [],
      incidentHistory: incidentHistory.data ?? [],
      backups: backups.data ?? [],
      recoveryTests: recoveryTests.data ?? [],
      healthSnapshots: healthSnapshots.data ?? [],
      reports: reports.data ?? [],
      retentionPolicies: retentionPolicies.data ?? [],
      deletionRequests: deletionRequests.data ?? [],
      tickets: tickets.data ?? [],
      featureAdoption: [...adoption.entries()].map(([feature, count]) => ({ feature, count })).sort((a, b) => b.count - a.count),
      environment: {
        database: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
        storage: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
        auth: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
        telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET),
        ai: Boolean(process.env.GEMINI_API_KEY),
        cron: Boolean(process.env.CRON_SECRET),
        secretsExposed: false,
      },
      migrations: [],
      scheduledTasks: [
        { name: "Admin monitoring snapshot", path: "/api/cron/admin-monitoring", schedule: "0 18 * * *" },
        { name: "Recurring transactions", path: "/api/cron/recurring", schedule: "0 1 * * *" },
        { name: "Notifications", path: "/api/cron/notifications", schedule: "0 13 * * *" },
        { name: "Financial content", path: "/api/cron/financial-content", schedule: "0 17 * * *" },
        { name: "Monthly wrapped", path: "/api/cron/monthly-wrapped", schedule: "0 18 * * *" },
        { name: "Hourly notification checks", path: "/api/cron/financial-content-notifications", schedule: "0 * * * *" },
      ],
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Advanced platform overview failed:", error);
    return NextResponse.json({ error: "Modul platform lanjutan tidak dapat dimuat." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin, user, role } = await requireAdmin("admin");
    const body = await request.json() as {
      section?: "feature_flag" | "maintenance" | "incident" | "ticket" | "deletion" | "backup";
      action?: "update" | "create";
      key?: string;
      enabled?: boolean;
      beta?: boolean;
      note?: string;
      message?: string;
      estimatedEndAt?: string | null;
      incident?: { title?: string; category?: string; severity?: "critical" | "high" | "medium" | "low"; description?: string; impact?: string; status?: "open" | "investigating" | "monitoring" | "resolved" | "closed"; resolution?: string };
      incidentId?: string;
      ticketId?: string;
      ticketStatus?: "open" | "in_progress" | "waiting_for_user" | "resolved" | "closed";
      priority?: "low" | "normal" | "high" | "critical";
      deletionId?: string;
      deletionStatus?: "open" | "review" | "approved" | "processing" | "completed" | "rejected" | "cancelled";
    };
    if (!body.section) return NextResponse.json({ error: "Section tidak valid." }, { status: 400 });

    if (body.section === "feature_flag") {
      if (!body.key) return NextResponse.json({ error: "Feature key diperlukan." }, { status: 400 });
      const { data: old } = await admin.from("feature_flags").select("key,label,enabled,beta,note,starts_at,ends_at").eq("key", body.key).maybeSingle();
      const update = { enabled: Boolean(body.enabled), beta: Boolean(body.beta), note: body.note ?? null, updated_by: user.id, updated_at: new Date().toISOString() };
      const { error } = await admin.from("feature_flags").update(update).eq("key", body.key);
      if (error) throw error;
      await admin.from("feature_flag_history").insert({ flag_key: body.key, changed_by: user.id, old_value: old ?? {}, new_value: update, note: body.note ?? null });
      await writeAdminAudit(admin, user.id, "feature_flag_update", "feature_flags", "success", { key: body.key, enabled: update.enabled, beta: update.beta });
    } else if (body.section === "maintenance") {
      if (role !== "super_admin" && role !== "admin") return NextResponse.json({ error: "Perlu role admin." }, { status: 403 });
      const update = { enabled: Boolean(body.enabled), message: (body.message ?? "Finora sedang dalam pemeliharaan.").slice(0, 500), estimated_end_at: body.estimatedEndAt ?? null, updated_by: user.id, updated_at: new Date().toISOString() };
      const { error } = await admin.from("maintenance_settings").update(update).eq("id", 1);
      if (error) throw error;
      await writeAdminAudit(admin, user.id, "maintenance_mode_update", "maintenance", "success", { enabled: update.enabled });
    } else if (body.section === "incident") {
      if (body.action === "create") {
        const incident = body.incident;
        if (!incident?.title || !incident.category || !incident.severity || !incident.description) return NextResponse.json({ error: "Data incident tidak lengkap." }, { status: 400 });
        const { data, error } = await admin.from("system_incidents").insert({ title: incident.title, category: incident.category, severity: incident.severity, description: incident.description, impact: incident.impact ?? null, status: incident.status ?? "open", resolution: incident.resolution ?? null, created_by: user.id }).select("id").single();
        if (error) throw error;
        await admin.from("system_incident_history").insert({ incident_id: data.id, actor_id: user.id, action: "created", metadata: {} });
        await writeAdminAudit(admin, user.id, "incident_create", "incidents", "success", { incident_id: data.id, severity: incident.severity });
      } else if (body.incidentId && body.incident) {
        const update: Record<string, unknown> = {};
        for (const key of ["status", "impact", "resolution"] as const) if (body.incident[key] !== undefined) update[key] = body.incident[key];
        if (body.incident.status === "resolved" || body.incident.status === "closed") update.resolved_at = new Date().toISOString();
        const { error } = await admin.from("system_incidents").update(update).eq("id", body.incidentId);
        if (error) throw error;
        await admin.from("system_incident_history").insert({ incident_id: body.incidentId, actor_id: user.id, action: "updated", metadata: update });
        await writeAdminAudit(admin, user.id, "incident_update", "incidents", "success", { incident_id: body.incidentId });
      }
    } else if (body.section === "ticket" && body.ticketId) {
      const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.ticketStatus) update.status = body.ticketStatus;
      if (body.priority) update.priority = body.priority;
      if (body.ticketStatus === "resolved") update.resolved_at = new Date().toISOString();
      if (body.ticketStatus === "closed") update.closed_at = new Date().toISOString();
      const { error } = await admin.from("support_tickets").update(update).eq("id", body.ticketId);
      if (error) throw error;
      await writeAdminAudit(admin, user.id, "support_ticket_update", "support", "success", { ticket_id: body.ticketId, status: body.ticketStatus ?? null, priority: body.priority ?? null });
    } else if (body.section === "deletion" && body.deletionId) {
      if (!body.deletionStatus) return NextResponse.json({ error: "Status permintaan diperlukan." }, { status: 400 });
      const update: Record<string, unknown> = { status: body.deletionStatus, reviewed_by: user.id };
      if (body.deletionStatus === "completed") update.completed_at = new Date().toISOString();
      const { error } = await admin.from("data_deletion_requests").update(update).eq("id", body.deletionId);
      if (error) throw error;
      await writeAdminAudit(admin, user.id, "deletion_request_review", "privacy", "success", { request_id: body.deletionId, status: body.deletionStatus });
    } else {
      return NextResponse.json({ error: "Aksi platform tidak valid." }, { status: 400 });
    }
    return NextResponse.json({ updated: true });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("Advanced platform update failed:", error);
    return NextResponse.json({ error: "Perubahan platform tidak dapat disimpan." }, { status: 500 });
  }
}
