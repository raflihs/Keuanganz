import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AdminAuthorizationError, requireAdmin } from "@/lib/supabase/admin-auth";
import { AdminShell } from "@/components/admin/admin-shell";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  let role: "super_admin" | "admin" | "viewer";
  try {
    const result = await requireAdmin("viewer");
    role = result.role;
  } catch (error) {
    if (error instanceof AdminAuthorizationError) redirect("/");
    throw error;
  }
  return <AdminShell role={role}>{children}</AdminShell>;
}
