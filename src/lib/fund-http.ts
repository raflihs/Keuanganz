export async function readFundActionRequest(request: Request, keys: string[]) {
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    return { body: await request.json().catch(() => null) as unknown, receipt: null as File | null };
  }
  const formData = await request.formData();
  const body: Record<string, FormDataEntryValue | null> = {};
  for (const key of keys) {
    if (formData.has(key)) body[key] = formData.get(key);
  }
  const receiptEntry = formData.get("receipt");
  return { body, receipt: receiptEntry instanceof File && receiptEntry.size > 0 ? receiptEntry : null };
}
