import { NextResponse } from "next/server";
import { getGeminiErrorMessage } from "@/lib/gemini-errors";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { ensureMonthlyWrapped } from "@/lib/monthly-wrapped-service";
import { jakartaDate } from "@/lib/monthly-wrapped";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

function previousCompletedMonth(today: string) {
  const date = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getRequestedMonth(request: Request, today: string) {
  const month = new URL(request.url).searchParams.get("month") ?? previousCompletedMonth(today);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month >= today.slice(0, 7)) return null;
  return month;
}

async function generateMotivation(summary: unknown) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(model)) throw new Error("Konfigurasi GEMINI_MODEL tidak valid.");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: "Tulis pesan motivasi keuangan personal dalam bahasa Indonesia, 2 kalimat, maksimal 55 kata. Gunakan hanya angka pada ringkasan. Jangan mengarang, menghakimi, menjamin hasil, atau memberi nasihat investasi." }] },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(summary) }] }],
      generationConfig: { temperature: 0.35, maxOutputTokens: 120 },
    }),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) {
    const errorPayload: unknown = await response.json().catch(() => null);
    throw new Error(getGeminiErrorMessage(response.status, errorPayload, model, apiKey));
  }
  const result = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const message = result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
  return message.length >= 10 && message.length <= 500 ? message : null;
}

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "monthly_wrapped")) {
      return NextResponse.json({ error: "Monthly Financial Wrapped dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    const today = jakartaDate(new Date());
    const month = getRequestedMonth(request, today);
    if (!month) {
      return NextResponse.json({ error: "Pilih bulan yang sudah selesai dengan format YYYY-MM." }, { status: 400 });
    }
    const wrapped = await ensureMonthlyWrapped(supabase, user.id, month);
    return NextResponse.json({ wrapped, ai_available: Boolean(process.env.GEMINI_API_KEY) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Monthly Financial Wrapped gagal dimuat:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Ringkasan bulanan tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "monthly_wrapped")) {
      return NextResponse.json({ error: "Monthly Financial Wrapped dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    if (!process.env.GEMINI_API_KEY) return NextResponse.json({ error: "GEMINI_API_KEY belum dikonfigurasi." }, { status: 503 });
    const today = jakartaDate(new Date());
    const month = getRequestedMonth(request, today);
    if (!month) return NextResponse.json({ error: "Pilih bulan yang sudah selesai dengan format YYYY-MM." }, { status: 400 });
    let wrapped = await ensureMonthlyWrapped(supabase, user.id, month);
    if (wrapped.motivation_source === "gemini") return NextResponse.json({ wrapped }, { headers: { "Cache-Control": "private, no-store" } });

    const { data: allowed, error: rateLimitError } = await supabase.rpc("consume_ai_assistant_rate_limit");
    if (rateLimitError) throw new Error(`Pembatasan penggunaan Gemini gagal: ${rateLimitError.message}`);
    if (!allowed) return NextResponse.json({ error: "Batas penggunaan AI per jam tercapai." }, { status: 429 });

    const { error: claimError } = await supabase.from("monthly_wrapped_ai_runs")
      .insert({ user_id: user.id, month: wrapped.month });
    if (claimError?.code === "23505") {
      return NextResponse.json({ wrapped, warning: "Pesan Gemini untuk bulan ini sudah pernah diminta; ringkasan dan pesan fallback tetap tersedia." }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (claimError) throw new Error(claimError.message);
    try {
      const snapshot = wrapped.snapshot as {
        month: string;
        income: number;
        expense: number;
        net: number;
        saving_rate: number | null;
        transaction_count: number;
        savings_goal_progress: { active_goals: unknown[]; contributions_this_month: number };
      };
      const motivation = await generateMotivation({
        month: snapshot.month,
        income: snapshot.income,
        expense: snapshot.expense,
        net: snapshot.net,
        saving_rate: snapshot.saving_rate,
        transaction_count: snapshot.transaction_count,
        active_goal_count: snapshot.savings_goal_progress.active_goals.length,
        goal_contributions: snapshot.savings_goal_progress.contributions_this_month,
      });
      if (!motivation) return NextResponse.json({ wrapped, warning: "Gemini tidak menghasilkan pesan yang valid; pesan fallback tetap digunakan." }, { headers: { "Cache-Control": "private, no-store" } });
      const { data, error } = await supabase.from("monthly_financial_wrapped")
        .update({ motivation, motivation_source: "gemini" })
        .eq("user_id", user.id).eq("month", wrapped.month)
        .select("user_id,month,snapshot,motivation,motivation_source,generated_at").single();
      if (error) throw new Error(error.message);
      wrapped = data;
    } catch (error) {
      console.error("Motivasi Gemini untuk Monthly Wrapped gagal; menggunakan pesan fallback:", error);
      return NextResponse.json({ wrapped, warning: error instanceof Error ? error.message : "Gemini gagal membuat pesan; pesan fallback tetap digunakan." }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ wrapped }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Motivasi Gemini untuk Monthly Wrapped gagal:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Pesan Gemini tidak dapat dibuat." }, { status: 500 });
  }
}
