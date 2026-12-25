import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { getGeminiErrorMessage } from "@/lib/gemini-errors";
import { writeAdminAudit } from "@/lib/admin/audit";

const analystSchema = z.object({ question: z.string().trim().min(3).max(1000) });

export async function POST(request: Request) {
  try {
    const { admin, user } = await requireAdmin("admin");
    const parsed = analystSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Pertanyaan analisis tidak valid." }, { status: 400 });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GEMINI_API_KEY belum dikonfigurasi." }, { status: 503 });
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    const [{ data: users }, transactionsCount, { data: apiLogs }, { data: jobLogs }, { data: incidents }, { data: featureEvents }, { data: snapshot }] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("transactions").select("id", { count: "exact", head: true }),
      admin.from("api_request_logs").select("status_code,created_at").order("created_at", { ascending: false }).limit(500),
      admin.from("background_job_logs").select("status").order("started_at", { ascending: false }).limit(500),
      admin.from("system_incidents").select("severity,status").limit(500),
      admin.from("user_activity_events").select("feature,status").limit(5000),
      admin.from("system_metrics_snapshots").select("database_bytes,storage_bytes,auth_users,active_users_today,active_users_7d,active_users_30d,transaction_count,captured_at").order("captured_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const authUsers = users?.users ?? [];
    const now = Date.now();
    const day = 86_400_000;
    const active7d = authUsers.filter((item) => item.last_sign_in_at && now - new Date(item.last_sign_in_at).getTime() < 7 * day).length;
    const failedApi = (apiLogs ?? []).filter((item) => item.status_code >= 400).length;
    const failedJobs = (jobLogs ?? []).filter((item) => item.status === "failed").length;
    const openIncidents = (incidents ?? []).filter((item) => !["resolved", "closed"].includes(item.status)).length;
    const featureCounts = new Map<string, number>();
    for (const event of featureEvents ?? []) if (event.feature) featureCounts.set(event.feature, (featureCounts.get(event.feature) ?? 0) + 1);
    const context = {
      registered_users: authUsers.length,
      active_users_7d: active7d,
      transaction_count_aggregate: transactionsCount.count ?? 0,
      api_logs_sample_size: (apiLogs ?? []).length,
      api_errors_in_sample: failedApi,
      failed_jobs: failedJobs,
      open_incidents: openIncidents,
      top_features: [...featureCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([feature, count]) => ({ feature, count })),
      latest_snapshot: snapshot ?? null,
      unavailable: ["provider_capacity", "uptime", "billing", "personal_financial_details"],
    };
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "Anda adalah AI System Analyst Finora. Gunakan hanya context agregat yang diberikan. Jangan mengarang metrik. Jangan membaca atau menyarankan SQL berbahaya atau perubahan otomatis. Jawab format: Ringkasan, Data pendukung, Temuan, Tingkat risiko, Rekomendasi tindakan." }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify({ question: parsed.data.question, context }) }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 1400 },
      }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      return NextResponse.json({ error: getGeminiErrorMessage(response.status, payload, model, apiKey) }, { status: 502 });
    }
    const result = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const answer = result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
    await writeAdminAudit(admin, user.id, "ai_system_analyst_query", "ai_admin", "success", { question_length: parsed.data.question.length, model });
    return NextResponse.json({ answer, context, model });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) return NextResponse.json({ error: "Akses administrator diperlukan." }, { status: 403 });
    console.error("AI system analyst failed:", error);
    return NextResponse.json({ error: "Analisis sistem tidak dapat dibuat." }, { status: 500 });
  }
}
