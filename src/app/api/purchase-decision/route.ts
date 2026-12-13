import { NextResponse } from "next/server";
import { z } from "zod";
import { calculatePurchaseDecision, type PurchaseGoal } from "@/lib/purchase-decision";
import { isFeatureEnabled } from "@/lib/server-feature-settings";
import { getGeminiErrorMessage } from "@/lib/gemini-errors";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 30;

const requestSchema = z.object({
  item_name: z.string().trim().min(1).max(120),
  price: z.number().positive().max(999_999_999_999),
  current_balance: z.number().min(0).max(999_999_999_999),
  intent: z.enum(["need", "want"]),
  goal_id: z.string().uuid().nullable(),
  include_ai: z.boolean().default(false),
}).strict();

async function loadPurchaseContext(supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>, userId: string) {
  const now = new Date();
  const start = new Date(now.getTime() - 90 * 86_400_000);
  const [{ data: totals, error: totalsError }, { data: goals, error: goalsError }] = await Promise.all([
    supabase.rpc("get_financial_totals", { p_start: start.toISOString(), p_end: now.toISOString() }),
    supabase.from("savings_goals").select("id,name,target_amount,current_amount,status").eq("user_id", userId).eq("status", "active").order("name"),
  ]);
  const error = totalsError ?? goalsError;
  if (error) throw new Error(error.message);
  const historySummary = totals?.[0];
  if (!historySummary) throw new Error("Ringkasan arus kas historis tidak tersedia.");
  const contributions: { goal_id: string; amount: number | string }[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data: batch, error: contributionError } = await supabase.from("savings_contributions")
      .select("goal_id,amount").eq("user_id", userId)
      .gte("contributed_at", start.toISOString()).lte("contributed_at", now.toISOString())
      .order("contributed_at", { ascending: true }).range(offset, offset + 999);
    if (contributionError) throw new Error(contributionError.message);
    contributions.push(...((batch ?? []) as typeof contributions));
    if ((batch?.length ?? 0) < 1000) break;
    if (offset === 9000) throw new Error("Riwayat kontribusi melebihi 10.000 baris.");
  }
  const goalContributions = new Map<string, number>();
  for (const contribution of contributions ?? []) {
    goalContributions.set(contribution.goal_id, (goalContributions.get(contribution.goal_id) ?? 0) + Number(contribution.amount));
  }
  const activeGoals = (goals ?? []).map((goal) => ({
    ...goal,
    monthly_contribution_average: (goalContributions.get(goal.id) ?? 0) / 3,
  })) as PurchaseGoal[];
  return {
    balance: Number(historySummary.total_balance ?? 0),
    average_daily_net: (Number(historySummary.total_income ?? 0) - Number(historySummary.total_expense ?? 0)) / 90,
    goals: activeGoals,
  };
}

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "purchase_decision")) {
      return NextResponse.json({ error: "Purchase Decision Assistant dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    return NextResponse.json({ ...(await loadPurchaseContext(supabase, user.id)), ai_available: Boolean(process.env.GEMINI_API_KEY) }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Konteks Purchase Decision Assistant gagal dimuat:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Data simulasi tidak dapat dimuat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Detail pembelian tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  try {
    if (!await isFeatureEnabled(supabase, user.id, "purchase_decision")) {
      return NextResponse.json({ error: "Purchase Decision Assistant dinonaktifkan di Pengaturan → Fitur." }, { status: 403 });
    }
    const context = await loadPurchaseContext(supabase, user.id);
    const goal = parsed.data.goal_id ? context.goals.find((item) => item.id === parsed.data.goal_id) : null;
    if (parsed.data.goal_id && !goal) return NextResponse.json({ error: "Target tabungan aktif tidak ditemukan." }, { status: 400 });
    const decision = calculatePurchaseDecision({ ...parsed.data, goal: goal ?? null, average_daily_net: context.average_daily_net });
    let aiAnalysis: string | null = null;
    let aiWarning: string | null = null;

    if (parsed.data.include_ai) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        aiWarning = "Analisis Gemini tidak tersedia karena GEMINI_API_KEY belum dikonfigurasi.";
      } else {
        const { data: allowed, error: rateLimitError } = await supabase.rpc("consume_ai_assistant_rate_limit");
        if (rateLimitError) throw new Error(`Pembatasan penggunaan Gemini gagal: ${rateLimitError.message}`);
        if (!allowed) {
          aiWarning = "Batas penggunaan AI per jam tercapai. Simulasi angka tetap tersedia.";
        } else {
          const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
          if (!/^[a-zA-Z0-9._-]{1,80}$/.test(model)) throw new Error("Konfigurasi GEMINI_MODEL tidak valid.");
          const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: "Jawab dalam bahasa Indonesia, singkat (maksimal 120 kata), netral, dan tidak menghakimi. Gunakan hanya angka yang diberikan. Bedakan kebutuhan dan keinginan. Jangan mengarang biaya hidup, memberi jaminan, atau menyarankan utang. Ingatkan bahwa simulasi bukan nasihat finansial profesional." }] },
              contents: [{ role: "user", parts: [{ text: JSON.stringify({
                barang: parsed.data.item_name,
                harga_idr: parsed.data.price,
                maksud: parsed.data.intent === "need" ? "kebutuhan" : "keinginan",
                saldo_setelah_pembelian: decision.balance_after_purchase,
                saldo_setelah_menunggu_30_hari_dan_membeli: decision.balance_after_waiting_30_days,
                perkiraan_pemulihan_hari: decision.estimated_recovery_days,
                dampak_target: decision.goal ? {
                  saldo_saat_ini: decision.goal.current_amount,
                  target: decision.goal.target_amount,
                  sisa_target: decision.goal.remaining_amount,
                  estimasi_penundaan_hari: decision.goal.estimated_delay_days_if_purchase_amount_would_otherwise_be_saved,
                } : null,
              }) }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
            }),
            signal: AbortSignal.timeout(15_000),
            cache: "no-store",
          });
          if (!response.ok) {
            const errorPayload: unknown = await response.json().catch(() => null);
            aiWarning = getGeminiErrorMessage(response.status, errorPayload, model, apiKey);
          } else {
            const result = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
            const answer = result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
            if (answer.length > 1200) aiWarning = "Jawaban Gemini terlalu panjang dan tidak ditampilkan.";
            else if (!answer) aiWarning = "Gemini tidak menghasilkan analisis. Simulasi angka tetap tersedia.";
            else aiAnalysis = answer;
          }
        }
      }
    }
    return NextResponse.json({ decision, ai_analysis: aiAnalysis, ai_warning: aiWarning }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Purchase Decision Assistant gagal dihitung:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Simulasi pembelian tidak dapat dihitung." }, { status: 500 });
  }
}
