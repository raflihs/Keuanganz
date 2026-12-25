import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { listStorageFiles } from "@/lib/admin/storage";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: "CRON_SECRET belum dikonfigurasi." }, { status: 503 });
  const authorization = request.headers.get("authorization");
  if (authorization !== `Bearer ${cronSecret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const admin = createAdminClient();
    const startedAt = Date.now();
    const [{ data: users }, transactionCount, databaseRpc, bucketsResult] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("transactions").select("id", { count: "exact", head: true }),
      admin.rpc("get_admin_database_overview"),
      admin.storage.listBuckets(),
    ]);
    const bucketRows = bucketsResult.data ?? [];
    let storageBytes = 0;
    for (const bucket of bucketRows) {
      const files = await listStorageFiles(admin, bucket.name);
      storageBytes += files.reduce((sum, file) => sum + file.size, 0);
    }
    const authUsers = users?.users ?? [];
    const now = Date.now();
    const day = 86_400_000;
    const activeToday = authUsers.filter((user) => user.last_sign_in_at && now - new Date(user.last_sign_in_at).getTime() < day).length;
    const active7d = authUsers.filter((user) => user.last_sign_in_at && now - new Date(user.last_sign_in_at).getTime() < 7 * day).length;
    const active30d = authUsers.filter((user) => user.last_sign_in_at && now - new Date(user.last_sign_in_at).getTime() < 30 * day).length;

    const databaseBytes = typeof databaseRpc.data?.database_bytes === "number" ? databaseRpc.data.database_bytes : 0;
    const { count: totalRecords } = await admin.from("transactions").select("id", { count: "exact", head: true });
    await admin.from("system_metrics_snapshots").insert({
      database_bytes: databaseBytes,
      storage_bytes: storageBytes,
      auth_users: authUsers.length,
      active_users_today: activeToday,
      active_users_7d: active7d,
      active_users_30d: active30d,
      transaction_count: transactionCount.count ?? 0,
      total_records: totalRecords ?? 0,
      metadata: { bucket_count: bucketRows.length, duration_ms: Date.now() - startedAt },
    });
    await admin.from("background_job_logs").insert({
      job_name: "admin-monitoring-snapshot",
      status: "success",
      started_at: new Date(startedAt).toISOString(),
      completed_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      success_count: 1,
      metadata: { database_bytes: databaseBytes, storage_bytes: storageBytes },
    });
    return NextResponse.json({ captured: true, databaseBytes, storageBytes });
  } catch (error) {
    console.error("Admin monitoring snapshot failed:", error);
    try {
      const admin = createAdminClient();
      await admin.from("background_job_logs").insert({
        job_name: "admin-monitoring-snapshot",
        status: "failed",
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        failure_count: 1,
        error_message: error instanceof Error ? error.message.slice(0, 500) : "Unknown snapshot error",
      });
    } catch {
      // The primary error remains the response status.
    }
    return NextResponse.json({ error: "Snapshot monitoring gagal." }, { status: 500 });
  }
}
