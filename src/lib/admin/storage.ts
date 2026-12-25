import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export type AdminStorageFile = {
  bucket: string;
  name: string;
  size: number;
  mimeType: string | null;
  createdAt: string | null;
  ownerId: string | null;
};

export async function listStorageFiles(admin: AdminClient, bucketName: string, prefix = "") {
  const files: AdminStorageFile[] = [];
  const { data, error } = await admin.storage.from(bucketName).list(prefix, {
    limit: 1000,
    offset: 0,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw error;

  for (const item of data ?? []) {
    const fullName = prefix ? `${prefix}/${item.name}` : item.name;
    if (!item.id) {
      const nested = await listStorageFiles(admin, bucketName, fullName);
      files.push(...nested);
      continue;
    }
    const metadata = item.metadata as Record<string, unknown> | null;
    files.push({
      bucket: bucketName,
      name: fullName,
      size: typeof metadata?.size === "number" ? metadata.size : 0,
      mimeType: typeof metadata?.mimetype === "string" ? metadata.mimetype : null,
      createdAt: item.created_at ?? null,
      ownerId: item.owner ?? null,
    });
  }
  return files;
}
