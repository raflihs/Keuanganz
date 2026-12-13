import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  getFallbackFinancialContent,
  getFallbackFinancialContentPool,
  getFinancialContentFingerprint,
  getFinancialContentPrompt,
  getJakartaDate,
  validateGeneratedFinancialContents,
  financialContentCategories,
  type FinancialContentType,
} from "@/lib/financial-content";

type AdminClient = ReturnType<typeof createAdminClient>;
type StoredContent = {
  content_type: FinancialContentType;
  title: string;
  content: string;
  category: typeof financialContentCategories[number];
  source_type: "gemini" | "fallback";
  generated_by: string;
};
const dailyContentTypes: FinancialContentType[] = [
  "daily_wisdom",
  "daily_tip",
  "saving_challenge",
  "financial_motivation",
  "financial_education",
];

function extractGeneratedJson(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const response = value as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
  if (!text) return null;
  try { return JSON.parse(text) as unknown; }
  catch { return null; }
}

async function saveContent(
  admin: AdminClient,
  content: StoredContent,
  contentDate: string,
) {
  const { error } = await admin.from("financial_contents").insert({
    ...content,
    content_date: contentDate,
  });
  if (error?.code === "23505") return false;
  if (error) throw new Error(`Financial content could not be stored: ${error.message}`);
  return true;
}

export async function ensureFinancialContent(
  admin: AdminClient,
  contentType: FinancialContentType,
  contentDate = getJakartaDate(),
) {
  const { data: existing, error } = await admin.from("financial_contents")
    .select("id,content_type,title,content,category,source_type,generated_by,content_date,created_at")
    .eq("content_type", contentType)
    .eq("content_date", contentDate)
    .order("source_type", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Daily financial content lookup failed: ${error.message}`);
  if (existing?.length) return existing[0];
  await saveContent(admin, getFallbackFinancialContent(contentType, contentDate), contentDate);
  const { data: fallback, error: fallbackError } = await admin.from("financial_contents")
    .select("id,content_type,title,content,category,source_type,generated_by,content_date,created_at")
    .eq("content_type", contentType)
    .eq("content_date", contentDate)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (fallbackError) throw new Error(`Daily financial fallback lookup failed: ${fallbackError.message}`);
  if (!fallback) throw new Error("Daily financial fallback was not available after insert.");
  return fallback;
}

export async function ensureFinancialRotationPool(
  admin: AdminClient,
  contentType: FinancialContentType,
  contentDate = getJakartaDate(),
) {
  const { data: existing, error: lookupError } = await admin.from("financial_contents")
    .select("title")
    .eq("content_type", contentType)
    .eq("content_date", contentDate);
  if (lookupError) throw new Error(`Financial fallback rotation lookup failed: ${lookupError.message}`);
  const existingTitles = new Set((existing ?? []).map((item) => item.title));
  const missing = getFallbackFinancialContentPool(contentType, contentDate)
    .filter((item) => !existingTitles.has(item.title))
    .map((item) => ({ ...item, content_date: contentDate }));
  if (!missing.length) return 0;
  const { error } = await admin.from("financial_contents").insert(missing);
  if (error?.code === "23505") return 0;
  if (error) throw new Error(`Financial fallback rotation pool could not be stored: ${error.message}`);
  return missing.length;
}

export async function generateFinancialContents(
  admin: AdminClient,
  contentDate = getJakartaDate(),
  contentTypes: readonly FinancialContentType[] = dailyContentTypes,
) {
  const claimedTypes: FinancialContentType[] = [];
  for (const contentType of contentTypes) {
    const { data: existing, error: lookupError } = await admin.from("financial_content_generation_runs")
      .select("content_type")
      .eq("content_date", contentDate)
      .eq("content_type", contentType)
      .maybeSingle();
    if (lookupError) throw new Error(`Financial content generation status lookup failed: ${lookupError.message}`);
    if (existing) continue;

    const { error: claimError } = await admin.from("financial_content_generation_runs").insert({
      content_date: contentDate,
      content_type: contentType,
      source_type: "fallback",
    });
    if (claimError?.code === "23505") continue;
    if (claimError) throw new Error(`Financial content generation could not be rate limited: ${claimError.message}`);
    claimedTypes.push(contentType);
  }

  if (!claimedTypes.length) return { generated: 0, fallback: 0, skipped: contentTypes.length };

  let generated = 0;
  let fallback = 0;
  let generatedContents: ReturnType<typeof validateGeneratedFinancialContents> = null;
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (apiKey) {
    try {
      if (!/^[a-zA-Z0-9._-]{1,80}$/.test(model)) throw new Error("GEMINI_MODEL configuration is invalid.");
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: getFinancialContentPrompt(claimedTypes, contentDate) }] }],
            generationConfig: { temperature: 0.6, maxOutputTokens: 2200, responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(35_000),
          cache: "no-store",
        },
      );
      if (!response.ok) throw new Error(`Gemini returned HTTP ${response.status}.`);
      generatedContents = validateGeneratedFinancialContents(extractGeneratedJson(await response.json()), claimedTypes);
      if (!generatedContents) throw new Error("Gemini content did not pass the response validation.");

      const { data: recent, error: recentError } = await admin.from("financial_contents")
        .select("content_type,title,content")
        .in("content_type", claimedTypes)
        .gte("content_date", new Date(new Date(`${contentDate}T12:00:00Z`).getTime() - 30 * 86_400_000).toISOString().slice(0, 10))
        .lt("content_date", contentDate);
      if (recentError) throw new Error(`Financial content duplicate check failed: ${recentError.message}`);
      if (generatedContents.some((item) => (recent ?? []).some((old) =>
        old.content_type === item.content_type &&
        (
          getFinancialContentFingerprint(old.title, "") === getFinancialContentFingerprint(item.title, "") ||
          getFinancialContentFingerprint("", old.content) === getFinancialContentFingerprint("", item.content)
        )
      ))) throw new Error("Gemini generated content already used within the last 30 days.");
    } catch (error) {
      console.error("Daily financial content generation failed; using original fallback content:", error);
      generatedContents = null;
    }
  }

  for (const contentType of claimedTypes) {
    const generatedItem = generatedContents?.find((item) => item.content_type === contentType);
    const content = generatedItem
      ? { ...generatedItem, source_type: "gemini" as const, generated_by: model }
      : getFallbackFinancialContent(contentType, contentDate);
    await saveContent(admin, content, contentDate);
    const sourceType = generatedItem ? "gemini" : "fallback";
    const { error } = await admin.from("financial_content_generation_runs")
      .update({ source_type: sourceType })
      .eq("content_date", contentDate)
      .eq("content_type", contentType);
    if (error) throw new Error(`Financial content generation status could not be updated: ${error.message}`);
    if (generatedItem) generated++;
    else fallback++;
  }

  return { generated, fallback, skipped: contentTypes.length - claimedTypes.length };
}
