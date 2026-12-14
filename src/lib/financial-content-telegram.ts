import "server-only";
import { ensureFinancialContent, ensureFinancialRotationPool } from "@/lib/financial-content-service";
import type { FinancialContentType } from "@/lib/financial-content";
import { getFinancialContentFingerprint, getJakartaDate } from "@/lib/financial-content";
import type { createAdminClient } from "@/lib/supabase/admin";
import { sendTelegramMessage } from "@/lib/telegram";

type AdminClient = ReturnType<typeof createAdminClient>;
type ContentRow = {
  id: string;
  content_type: FinancialContentType;
  title: string;
  content: string;
  category: string;
  content_date: string;
};

function contentKeyboard(content: ContentRow, favorite: boolean) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://t.me/";
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(appUrl)}&text=${encodeURIComponent(`Finora — ${content.title}\n\n${content.content}`)}`;
  return {
    inline_keyboard: [
      [
        { text: favorite ? "💔 Hapus favorit" : "❤️ Favorite", callback_data: `wfav:${content.id}` },
        { text: "🔄 Kutipan Berikutnya", callback_data: "wnext" },
      ],
      [
        { text: "💡 Tips Keuangan", callback_data: "wtip" },
        { text: "📤 Share", url: shareUrl },
      ],
    ],
  };
}

export async function sendFinancialContent(
  admin: AdminClient,
  userId: string,
  chatId: number,
  contentType: FinancialContentType = "daily_wisdom",
  next = false,
  options: { interactive?: boolean } = {},
) {
  let content: ContentRow | undefined;
  if (next) {
    const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [{ data: history, error: historyError }, { data: candidates, error: candidatesError }] = await Promise.all([
      admin.from("user_content_history").select("content_id,content:financial_contents(title,content)").eq("user_id", userId).gte("viewed_at", cutoff).order("viewed_at", { ascending: false }).limit(1000),
      admin.from("financial_contents").select("id,content_type,title,content,category,content_date").eq("content_type", contentType).order("content_date", { ascending: false }).order("created_at", { ascending: false }).limit(100),
    ]);
    if (historyError || candidatesError) throw new Error(`Financial content rotation failed: ${historyError?.message ?? candidatesError?.message}`);
    const viewedIds = new Set((history ?? []).map((item) => item.content_id));
    const viewedFingerprints = new Set((history ?? []).map((item) => {
      const previous = Array.isArray(item.content) ? item.content[0] : item.content;
      return previous ? getFinancialContentFingerprint(previous.title, previous.content) : "";
    }));
    content = (candidates ?? []).find((item) =>
      !viewedIds.has(item.id) && !viewedFingerprints.has(getFinancialContentFingerprint(item.title, item.content))
    ) as ContentRow | undefined;
    if (!content) {
      await ensureFinancialRotationPool(admin, contentType, getJakartaDate());
      const { data: refreshed, error: refreshError } = await admin.from("financial_contents")
        .select("id,content_type,title,content,category,content_date")
        .eq("content_type", contentType)
        .order("content_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100);
      if (refreshError) throw new Error(`Financial content rotation refresh failed: ${refreshError.message}`);
      content = (refreshed ?? []).find((item) =>
        !viewedIds.has(item.id) && !viewedFingerprints.has(getFinancialContentFingerprint(item.title, item.content))
      ) as ContentRow | undefined;
    }
    if (!content && candidates?.length) content = candidates[0] as ContentRow;
  } else {
    content = await ensureFinancialContent(admin, contentType) as ContentRow;
  }
  if (!content) throw new Error(`No content is available for ${contentType}.`);

  const [{ data: favorite, error: favoriteError }, { error: historyError }] = await Promise.all([
    admin.from("user_favorite_contents").select("id").eq("user_id", userId).eq("content_id", content.id).maybeSingle(),
    admin.from("user_content_history").insert({ user_id: userId, content_id: content.id }),
  ]);
  if (favoriteError || historyError) throw new Error(`Financial content preferences could not be loaded: ${favoriteError?.message ?? historyError?.message}`);
  const heading = contentType === "daily_wisdom" ? "✨ DAILY FINANCIAL WISDOM"
    : contentType === "daily_tip" ? "💡 TIPS KEUANGAN HARI INI"
      : contentType === "saving_challenge" ? "🎯 TANTANGAN MENABUNG HARI INI"
        : contentType === "weekly_reflection" ? "🪞 REFLEKSI KEUANGAN MINGGUAN"
          : content.title.toUpperCase();
  const message = `${heading}\n${content.title}\n${content.content}\n\n${content.category} · ${content.content_date}`;
  await sendTelegramMessage(chatId, message, options.interactive === false ? undefined : contentKeyboard(content, Boolean(favorite)));
}

export async function toggleTelegramContentFavorite(admin: AdminClient, userId: string, contentId: string) {
  const { data: existing, error: lookupError } = await admin.from("user_favorite_contents")
    .select("id")
    .eq("user_id", userId)
    .eq("content_id", contentId)
    .maybeSingle();
  if (lookupError) throw new Error(`Favorite lookup failed: ${lookupError.message}`);
  if (existing) {
    const { error } = await admin.from("user_favorite_contents").delete().eq("id", existing.id).eq("user_id", userId);
    if (error) throw new Error(`Favorite could not be removed: ${error.message}`);
    return false;
  }
  const { error } = await admin.from("user_favorite_contents").insert({ user_id: userId, content_id: contentId });
  if (error) throw new Error(`Favorite could not be saved: ${error.message}`);
  return true;
}

export async function sendTelegramFavoriteContents(admin: AdminClient, userId: string, chatId: number) {
  const { data: favorites, error } = await admin.from("user_favorite_contents")
    .select("content_id,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw new Error(`Favorite content lookup failed: ${error.message}`);
  const ids = (favorites ?? []).map((favorite) => favorite.content_id);
  if (!ids.length) {
    await sendTelegramMessage(chatId, "Anda belum memiliki kata bijak favorit. Tekan ❤️ Favorite pada konten untuk menyimpannya.");
    return;
  }
  const { data: contents, error: contentError } = await admin.from("financial_contents")
    .select("id,content_type,title,content,category,content_date")
    .in("id", ids);
  if (contentError) throw new Error(`Favorite content lookup failed: ${contentError.message}`);
  const byId = new Map((contents ?? []).map((content) => [content.id, content]));
  const messages = (favorites ?? []).map(({ content_id }) => {
    const content = byId.get(content_id);
    return content?.content_type === "daily_wisdom"
      ? `✨ ${content.title}\n${content.content}\n${content.category} · ${content.content_date}`
      : null;
  }).filter(Boolean);
  await sendTelegramMessage(chatId, `❤️ KATA BIJAK FAVORIT\n\n${messages.join("\n\n") || "Belum ada konten favorit."}`);
}

export function isFinancialContentId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
