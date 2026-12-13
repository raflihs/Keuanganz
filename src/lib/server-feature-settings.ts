import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { parseFeaturePreferences, type FeatureKey } from "@/lib/feature-preferences";

type SupabaseClient = NonNullable<Awaited<ReturnType<typeof createClient>>>;

export async function getFeaturePreferences(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from("profiles")
    .select("feature_preferences")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Preferensi fitur tidak dapat dimuat: ${error.message}`);
  return parseFeaturePreferences(data?.feature_preferences);
}

export async function isFeatureEnabled(client: SupabaseClient, userId: string, key: FeatureKey) {
  return (await getFeaturePreferences(client, userId))[key];
}
