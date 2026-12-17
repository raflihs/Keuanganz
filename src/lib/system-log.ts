import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export async function logSystemError(admin: AdminClient, userId: string, eventType: string, error: unknown) {
  const message = error instanceof Error ? error.message : "Kesalahan sistem tidak diketahui.";
  console.error(`${eventType} gagal untuk user ${userId}:`, error);
  const { error: insertError } = await admin.from("system_event_logs").insert({
    user_id: userId,
    event_type: eventType,
    status: "failed",
    error_message: message.slice(0, 500),
  });
  if (insertError) console.error("System event log gagal disimpan:", insertError);
}
