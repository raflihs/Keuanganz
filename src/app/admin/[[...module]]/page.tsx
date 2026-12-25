import { AdminDashboard } from "@/components/admin/admin-dashboard";

export default async function AdminPage({ params }: { params: Promise<{ module?: string[] }> }) {
  const resolved = await params;
  const selectedModule = resolved.module?.[0] ?? "overview";
  return <AdminDashboard module={selectedModule}/>;
}
