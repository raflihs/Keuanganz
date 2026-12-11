import type { SupabaseClient } from "@supabase/supabase-js";

export async function saveTransactionTags(client: SupabaseClient, userId: string, transactionId: string, values: string[]) {
  const names = [...new Set(values.map((value) => value.trim()).filter(Boolean))].slice(0, 10);
  if (!names.length) return null;

  const { error: upsertError } = await client.from("tags").upsert(
    names.map((name) => ({ user_id: userId, name })),
    { onConflict: "user_id,name", ignoreDuplicates: true },
  );
  if (upsertError) return upsertError.message;

  const { data: tags, error: selectError } = await client.from("tags").select("id").eq("user_id", userId).in("name", names);
  if (selectError) return selectError.message;
  const { error: deleteError } = await client.from("transaction_tags").delete().eq("user_id", userId).eq("transaction_id", transactionId);
  if (deleteError) return deleteError.message;
  const { error: insertError } = await client.from("transaction_tags").insert(
    (tags ?? []).map((tag) => ({ user_id: userId, transaction_id: transactionId, tag_id: tag.id })),
  );
  return insertError?.message ?? null;
}
