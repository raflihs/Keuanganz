import { NextResponse } from "next/server";
import { requireAdmin, AdminAuthorizationError } from "@/lib/supabase/admin-auth";
import { listStorageFiles } from "@/lib/admin/storage";

export async function GET() {
  try {
    const { admin } = await requireAdmin("viewer");

    const [
      usersResult,
      profilesResult,
      transactionsResult,
      telegramResult,
      systemEventsResult,
      jobLogsResult,
      alertsResult,
      snapshotsResult,
      apiLogsResult,
      activityEventsResult,
      assistantHistoryResult,
      generationRunsResult,
      wrappedResult,
      wrappedRunsResult,
      assistantRateLimitsResult,
      contentRateLimitsResult,
      databaseRpc,
      tableRpc,
      bucketsResult,
    ] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("profiles").select("user_id,full_name,created_at"),
      admin.from("transactions").select("id,user_id,occurred_at,status", { count: "exact", head: true }),
      admin.from("telegram_connections").select("id,user_id,linked_at,updated_at", { count: "exact" }),
      admin.from("system_event_logs").select("id,status,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(100),
      admin.from("background_job_logs").select("id,job_name,status,started_at,completed_at,duration_ms,error_message", { count: "exact" }).order("started_at", { ascending: false }).limit(100),
      admin.from("admin_alerts").select("id,level,title,message,status,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(100),
      admin.from("system_metrics_snapshots").select("captured_at,database_bytes,storage_bytes,auth_users,active_users_today,active_users_7d,active_users_30d,transaction_count,total_records").order("captured_at", { ascending: false }).limit(90),
      admin.from("api_request_logs").select("id,status_code,duration_ms,created_at").order("created_at", { ascending: false }).limit(500),
      admin.from("user_activity_events").select("id,event_type,feature,status,source,created_at").order("created_at", { ascending: false }).limit(500),
      admin.from("ai_assistant_history").select("id,model,created_at").order("created_at", { ascending: false }).limit(5000),
      admin.from("financial_content_generation_runs").select("content_date,content_type,source_type,created_at").order("created_at", { ascending: false }).limit(5000),
      admin.from("monthly_financial_wrapped").select("motivation_source,generated_at").order("generated_at", { ascending: false }).limit(5000),
      admin.from("monthly_wrapped_ai_runs").select("claimed_at").order("claimed_at", { ascending: false }).limit(5000),
      admin.from("ai_assistant_rate_limits").select("window_started_at,request_count"),
      admin.from("financial_content_rate_limits").select("window_started_at,request_count"),
      admin.rpc("get_admin_database_overview"),
      admin.rpc("get_admin_table_stats"),
      admin.storage.listBuckets(),
    ]);

    const users = usersResult.data?.users ?? [];
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const activeToday = users.filter((user) => user.last_sign_in_at && now - new Date(user.last_sign_in_at).getTime() < day).length;
    const active7d = users.filter((user) => user.last_sign_in_at && now - new Date(user.last_sign_in_at).getTime() < 7 * day).length;
    const active30d = users.filter((user) => user.last_sign_in_at && now - new Date(user.last_sign_in_at).getTime() < 30 * day).length;
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const newThisMonth = users.filter((user) => new Date(user.created_at).getTime() >= monthStart.getTime()).length;

    const bucketRows = bucketsResult.data ?? [];
    const storageBuckets = await Promise.all(bucketRows.map(async (bucket) => {
      try {
        const files = await listStorageFiles(admin, bucket.name);
        return {
          id: bucket.id,
          name: bucket.name,
          public: bucket.public,
          fileCount: files.length,
          sizeBytes: files.reduce((total, file) => total + file.size, 0),
          fileSizeLimit: bucket.file_size_limit,
          allowedMimeTypes: bucket.allowed_mime_types,
          updatedAt: bucket.updated_at,
          files: files.slice(0, 200),
        };
      } catch {
        return {
          id: bucket.id,
          name: bucket.name,
          public: bucket.public,
          fileCount: 0,
          sizeBytes: 0,
          fileSizeLimit: bucket.file_size_limit,
          allowedMimeTypes: bucket.allowed_mime_types,
          updatedAt: bucket.updated_at,
          files: [],
        };
      }
    }));
    const storageBytes = storageBuckets.reduce((total, bucket) => total + bucket.sizeBytes, 0);
    const storageFileCount = storageBuckets.reduce((total, bucket) => total + bucket.fileCount, 0);

    const profileRows = profilesResult.data ?? [];
    const profileById = new Map(profileRows.map((profile) => [profile.user_id, profile]));
    const usersForTable = users.map((user) => ({
      id: user.id,
      email: user.email ?? null,
      name: profileById.get(user.id)?.full_name ?? null,
      createdAt: user.created_at,
      lastActiveAt: user.last_sign_in_at ?? null,
      status: user.banned_until && new Date(user.banned_until).getTime() > Date.now() ? "suspended" : "active",
    }));

    const database = databaseRpc.error
      ? { database_bytes: null, database_size: null, table_count: tableRpc.error ? null : (tableRpc.data?.length ?? null), schema_count: null, estimated_public_records: tableRpc.error ? null : (tableRpc.data?.reduce((sum: number, table: { estimated_rows: number }) => sum + Number(table.estimated_rows || 0), 0) ?? null), captured_at: new Date().toISOString(), unavailableReason: "Admin monitoring migration is not installed yet." }
      : databaseRpc.data;

    const apiLogs = apiLogsResult.data ?? [];
    const apiRequests = apiLogs.length;
    const apiFailures = apiLogs.filter((log) => log.status_code >= 400).length;

    const assistantHistory = assistantHistoryResult.data ?? [];
    const generationRuns = generationRunsResult.data ?? [];
    const wrappedRows = wrappedResult.data ?? [];
    const wrappedRuns = wrappedRunsResult.data ?? [];
    const assistantRateLimits = assistantRateLimitsResult.data ?? [];
    const contentRateLimits = contentRateLimitsResult.data ?? [];
    const modelUsage = new Map<string, number>();
    for (const item of assistantHistory) {
      modelUsage.set(item.model, (modelUsage.get(item.model) ?? 0) + 1);
    }
    const geminiUsage = {
      configured: Boolean(process.env.GEMINI_API_KEY),
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
      assistantResponses: assistantHistory.length,
      assistantModels: [...modelUsage.entries()].map(([model, count]) => ({ model, count })),
      assistantHistory,
      geminiContentRuns: generationRuns.filter((run) => run.source_type === "gemini").length,
      fallbackContentRuns: generationRuns.filter((run) => run.source_type === "fallback").length,
      contentRuns: generationRuns,
      geminiWrapped: wrappedRows.filter((row) => row.motivation_source === "gemini").length,
      wrappedRuns,
      assistantRateLimitRequests: assistantRateLimits.reduce((sum, row) => sum + Number(row.request_count || 0), 0),
      contentRateLimitRequests: contentRateLimits.reduce((sum, row) => sum + Number(row.request_count || 0), 0),
      providerUsageAvailable: false,
    };

    return NextResponse.json({
      updatedAt: new Date().toISOString(),
      periodLimitations: {
        providerCapacity: "Supabase plan capacity and billing limits are unavailable unless provider credentials or manual plan settings are configured.",
        uptime: "Not measured by the application yet.",
        networkEgress: "Not available without a provider Management API.",
        aiUsage: "Gemini usage is not currently exposed by a provider usage endpoint.",
      },
      summary: {
        registeredUsers: users.length,
        activeToday,
        active7d,
        active30d,
        newThisMonth,
        transactionCount: transactionsResult.count ?? 0,
        database,
        storageBytes,
        storageFileCount,
        bucketCount: bucketRows.length,
        telegramConnections: telegramResult.count ?? 0,
        apiRequests,
        apiFailures,
        systemErrors: (systemEventsResult.data ?? []).filter((event) => event.status === "failed").length,
      },
      users: usersForTable,
      tables: tableRpc.error ? [] : tableRpc.data ?? [],
      storageBuckets,
      snapshots: snapshotsResult.data ?? [],
      apiLogs,
      activityEvents: activityEventsResult.data ?? [],
      systemEvents: systemEventsResult.data ?? [],
      jobLogs: jobLogsResult.data ?? [],
      alerts: alertsResult.data ?? [],
      geminiUsage,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    }
    console.error("Admin overview failed:", error);
    return NextResponse.json({ error: "Ringkasan administrator tidak dapat dimuat." }, { status: 500 });
  }
}
