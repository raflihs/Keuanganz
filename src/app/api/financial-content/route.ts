import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureFinancialContent, ensureFinancialRotationPool } from "@/lib/financial-content-service";
import { getFinancialContentFingerprint, getJakartaDate, isFinancialContentType } from "@/lib/financial-content";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const favoriteSchema = z.object({
  action: z.literal("favorite"),
  contentId: z.string().uuid(),
  favorite: z.boolean(),
});

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { data: allowed, error: rateLimitError } = await supabase.rpc("consume_financial_content_rate_limit", { p_limit: 60, p_window_seconds: 60 });
  if (rateLimitError) return NextResponse.json({ error: rateLimitError.message }, { status: 500 });
  if (!allowed) return NextResponse.json({ error: "Batas permintaan konten tercapai. Coba lagi sebentar." }, { status: 429 });

  const params = new URL(request.url).searchParams;
  if (params.get("favorites") === "1") {
    const { data: favorites, error } = await supabase.from("user_favorite_contents")
      .select("content_id,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const ids = (favorites ?? []).map((item) => item.content_id);
    if (!ids.length) return NextResponse.json({ contents: [] }, { headers: { "Cache-Control": "private, no-store" } });
    const { data: contents, error: contentError } = await supabase.from("financial_contents")
      .select("id,content_type,title,content,category,source_type,generated_by,content_date,created_at")
      .in("id", ids);
    if (contentError) return NextResponse.json({ error: contentError.message }, { status: 500 });
    const byId = new Map((contents ?? []).map((content) => [content.id, content]));
    return NextResponse.json(
      { contents: (favorites ?? []).map((favorite) => byId.get(favorite.content_id)).filter(Boolean) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const contentType = params.get("type") ?? "daily_wisdom";
  if (!isFinancialContentType(contentType)) {
    return NextResponse.json({ error: "Jenis konten tidak valid." }, { status: 400 });
  }
  const type = contentType;
  const contentDate = getJakartaDate();
  let content;

  if (params.get("next") === "1") {
    const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [{ data: history, error: historyError }, { data: candidates, error: candidatesError }] = await Promise.all([
      supabase.from("user_content_history").select("content_id,content:financial_contents(title,content)").eq("user_id", user.id).gte("viewed_at", cutoff).order("viewed_at", { ascending: false }).limit(1000),
      supabase.from("financial_contents")
        .select("id,content_type,title,content,category,source_type,generated_by,content_date,created_at")
        .eq("content_type", type)
        .order("content_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (historyError || candidatesError) return NextResponse.json({ error: historyError?.message ?? candidatesError?.message }, { status: 500 });
    const viewedIds = new Set((history ?? []).map((item) => item.content_id));
    const viewedFingerprints = new Set((history ?? []).map((item) => {
      const previous = Array.isArray(item.content) ? item.content[0] : item.content;
      return previous ? getFinancialContentFingerprint(previous.title, previous.content) : "";
    }));
    content = (candidates ?? []).find((item) =>
      !viewedIds.has(item.id) && !viewedFingerprints.has(getFinancialContentFingerprint(item.title, item.content))
    );
    if (!content) {
      try {
        await ensureFinancialRotationPool(createAdminClient(), type, contentDate);
      } catch (error) {
        console.error("Financial content rotation pool could not be prepared:", error);
        return NextResponse.json({ error: "Konten berikutnya belum dapat disiapkan." }, { status: 500 });
      }
      const { data: refreshed, error: refreshError } = await supabase.from("financial_contents")
        .select("id,content_type,title,content,category,source_type,generated_by,content_date,created_at")
        .eq("content_type", type)
        .order("content_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100);
      if (refreshError) return NextResponse.json({ error: refreshError.message }, { status: 500 });
      content = (refreshed ?? []).find((item) =>
        !viewedIds.has(item.id) && !viewedFingerprints.has(getFinancialContentFingerprint(item.title, item.content))
      );
    }
    if (!content && candidates?.length) content = candidates[0];
  } else {
    const { data: current, error } = await supabase.from("financial_contents")
      .select("id,content_type,title,content,category,source_type,generated_by,content_date,created_at")
      .eq("content_type", type)
      .eq("content_date", contentDate)
      .order("source_type", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    content = current;
  }

  if (!content) {
    try {
      content = await ensureFinancialContent(createAdminClient(), type, contentDate);
    } catch (error) {
      console.error("Daily financial content could not be prepared:", error);
      return NextResponse.json({ error: "Konten keuangan hari ini belum dapat dimuat." }, { status: 500 });
    }
  }

  const [{ data: favorite, error: favoriteError }, { error: viewError }] = await Promise.all([
    supabase.from("user_favorite_contents").select("id").eq("user_id", user.id).eq("content_id", content.id).maybeSingle(),
    supabase.from("user_content_history").insert({ user_id: user.id, content_id: content.id }),
  ]);
  if (favoriteError || viewError) return NextResponse.json({ error: favoriteError?.message ?? viewError?.message }, { status: 500 });
  return NextResponse.json({ content, favorite: Boolean(favorite) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid. Silakan masuk kembali." }, { status: 401 });
  const { data: allowed, error: rateLimitError } = await supabase.rpc("consume_financial_content_rate_limit", { p_limit: 60, p_window_seconds: 60 });
  if (rateLimitError) return NextResponse.json({ error: rateLimitError.message }, { status: 500 });
  if (!allowed) return NextResponse.json({ error: "Batas permintaan konten tercapai. Coba lagi sebentar." }, { status: 429 });
  const parsed = favoriteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan favorit tidak valid." }, { status: 400 });

  if (parsed.data.favorite) {
    const { error } = await supabase.from("user_favorite_contents").upsert(
      { user_id: user.id, content_id: parsed.data.contentId },
      { onConflict: "user_id,content_id", ignoreDuplicates: true },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { error } = await supabase.from("user_favorite_contents")
      .delete()
      .eq("user_id", user.id)
      .eq("content_id", parsed.data.contentId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ success: true, favorite: parsed.data.favorite });
}
