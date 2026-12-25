import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export async function writeAdminAudit(
  admin: AdminClient,
  adminId: string,
  action: string,
  module: string,
  status: "success" | "failed" | "blocked",
  metadata: Record<string, unknown> = {},
) {
  await admin.from("admin_audit_logs").insert({
    admin_id: adminId,
    action: action.slice(0, 100),
    module: module.slice(0, 100),
    status,
    metadata,
  });
}
