import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type AdminRole = "super_admin" | "admin" | "viewer";

export class AdminAuthorizationError extends Error {
  constructor() {
    super("Administrator authorization required.");
    this.name = "AdminAuthorizationError";
  }
}

export async function requireAdmin(requiredRole: AdminRole = "viewer") {
  const supabase = await createClient();
  if (!supabase) throw new AdminAuthorizationError();

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new AdminAuthorizationError();

  const admin = createAdminClient();
  const { data: roleRow, error: roleError } = await admin
    .from("admin_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const allowlist = (process.env.FINORA_ADMIN_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  let role: AdminRole | null =
    roleError ? null : (roleRow?.role as AdminRole | undefined) ?? null;

  if (!role && allowlist.includes(user.id)) role = "super_admin";
  if (!role) throw new AdminAuthorizationError();

  const rank: Record<AdminRole, number> = { viewer: 1, admin: 2, super_admin: 3 };
  if (rank[role] < rank[requiredRole]) throw new AdminAuthorizationError();

  return { user, admin, role };
}
