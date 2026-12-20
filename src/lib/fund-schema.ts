import { addDays, addMonths, addWeeks, addYears, format, parseISO } from "date-fns";
import { z } from "zod";

export const fundTypes = [
  "family_trust",
  "work_operations",
  "event",
  "travel",
  "monthly_budget",
  "bill_payment",
  "project_business",
  "assistance",
  "donation",
  "personal",
  "other",
] as const;

export const fundTypeLabels: Record<(typeof fundTypes)[number], string> = {
  family_trust: "Titipan keluarga",
  work_operations: "Operasional pekerjaan",
  event: "Dana kegiatan/acara",
  travel: "Dana perjalanan",
  monthly_budget: "Dana belanja bulanan",
  bill_payment: "Dana pembayaran tagihan",
  project_business: "Dana proyek/bisnis",
  assistance: "Dana bantuan",
  donation: "Dana donasi",
  personal: "Dana pribadi terpisah",
  other: "Lainnya",
};

export const fundFrequencyLabels = {
  once: "Sekali bayar",
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
  yearly: "Tahunan",
  custom: "Custom",
} as const;

export const fundCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  source: z.string().trim().min(1).max(100),
  amount_received: z.coerce.number().positive().max(999999999999),
  received_at: z.string().date(),
  account_id: z.string().uuid(),
  fund_type: z.enum(fundTypes),
  purpose: z.string().trim().min(1).max(1000),
  notes: z.string().max(2000).optional().nullable(),
  counts_as_income: z.boolean().default(false),
  income_category_id: z.string().uuid().optional().nullable(),
});

export const fundAllocationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  recipient: z.string().trim().max(100).optional().nullable(),
  installment_amount: z.coerce.number().positive().max(999999999999),
  frequency: z.enum(Object.keys(fundFrequencyLabels) as [keyof typeof fundFrequencyLabels, ...(keyof typeof fundFrequencyLabels)[]]),
  installment_count: z.coerce.number().int().min(1).max(365),
  start_date: z.string().date(),
  end_date: z.string().date().optional().nullable(),
  custom_interval_days: z.coerce.number().int().min(1).max(3650).optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  notes: z.string().max(2000).optional().nullable(),
}).superRefine((value, context) => {
  if (value.frequency === "once" && value.installment_count !== 1) {
    context.addIssue({ code: "custom", path: ["installment_count"], message: "Alokasi sekali bayar harus memiliki satu pembayaran." });
  }
  if (value.frequency === "custom" && !value.custom_interval_days) {
    context.addIssue({ code: "custom", path: ["custom_interval_days"], message: "Masukkan jarak hari untuk jadwal custom." });
  }
  if (value.frequency !== "custom" && value.custom_interval_days) {
    context.addIssue({ code: "custom", path: ["custom_interval_days"], message: "Jarak hari hanya digunakan untuk frekuensi custom." });
  }
  if (value.end_date && value.end_date < value.start_date) {
    context.addIssue({ code: "custom", path: ["end_date"], message: "Tanggal selesai tidak boleh sebelum tanggal mulai." });
  }
});

export const fundPaymentSchema = z.object({
  amount: z.coerce.number().positive().max(999999999999),
  account_id: z.string().uuid(),
  paid_at: z.string().datetime(),
  payment_method: z.string().trim().max(60).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const fundReturnSchema = z.object({
  amount: z.coerce.number().positive().max(999999999999),
  account_id: z.string().uuid(),
  returned_at: z.string().datetime(),
  notes: z.string().max(2000).optional().nullable(),
});

export type FundCreateInput = z.infer<typeof fundCreateSchema>;
export type FundAllocationInput = z.infer<typeof fundAllocationSchema>;
export type FundPaymentInput = z.infer<typeof fundPaymentSchema>;
export type FundReturnInput = z.infer<typeof fundReturnSchema>;

export function generateFundScheduleDates(input: FundAllocationInput) {
  const start = parseISO(input.start_date);
  const dates: string[] = [];
  for (let index = 0; index < input.installment_count; index += 1) {
    let date = start;
    if (input.frequency === "daily") date = addDays(start, index);
    if (input.frequency === "weekly") date = addWeeks(start, index);
    if (input.frequency === "monthly") date = addMonths(start, index);
    if (input.frequency === "yearly") date = addYears(start, index);
    if (input.frequency === "custom") date = addDays(start, index * (input.custom_interval_days ?? 1));
    const formatted = format(date, "yyyy-MM-dd");
    if (input.end_date && formatted > input.end_date) {
      throw new Error("Tanggal selesai terlalu awal untuk jumlah pembayaran yang dipilih.");
    }
    dates.push(formatted);
  }
  return dates;
}

function parseIdrAmount(raw: string, unit: string | undefined, hasCurrencyPrefix: boolean) {
  const normalized = raw.replace(/[.,]+$/, "");
  const multiplier = unit?.toLowerCase().startsWith("j") ? 1_000_000
    : unit?.toLowerCase().startsWith("r") || unit?.toLowerCase() === "k" ? 1_000
      : 1;
  const digits = normalized.replace(/[.,]/g, "");
  if (!unit && !hasCurrencyPrefix && digits.length < 4) return null;
  const amount = Number(digits) * multiplier;
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export type ParsedNaturalFund = {
  name: string;
  source: string;
  amount_received: number;
  received_at: string;
  account_id: string;
  fund_type: (typeof fundTypes)[number];
  purpose: string;
  counts_as_income: false;
  allocations: {
    name: string;
    recipient: string | null;
    installment_amount: number;
    frequency: keyof typeof fundFrequencyLabels;
    installment_count: number;
    custom_interval_days: number | null;
    start_date: string;
    dates: string[];
  }[];
};

export function parseNaturalFund(text: string, accountId: string, receivedAt: string): ParsedNaturalFund | { error: string } {
  const amountPattern = /(?:(rp)\s*)?(\d[\d.,]*)(?:\s*(juta|jt|ribu|rb|k)\b)?(?!\d|\s*(?:minggu|bulan|tahun|hari|kali)\b)/gi;
  const amounts = [...text.matchAll(amountPattern)].flatMap((match) => {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const value = parseIdrAmount(match[2], match[3], Boolean(match[1]));
    return value ? [{ start, end, value }] : [];
  });
  if (amounts.length < 2) {
    return { error: "Sertakan nominal dana yang diterima dan minimal satu alokasi, misalnya: Saya menerima 1.400.000 dari Ibu, transfer adik 300 ribu setiap minggu selama 4 minggu." };
  }

  const sourceMatch = text.match(/\bdari\s+(.+?)\s+(?:sebesar|senilai|sejumlah|sebanyak)\b/i)
    ?? text.match(/\bdari\s+([^,.;]+?)(?=\s+\d|[,.;]|$)/i);
  const source = sourceMatch?.[1]?.trim().replace(/[,.]+$/, "") || "Tidak disebutkan";
  const amountReceived = amounts[0].value;
  const allocations: ParsedNaturalFund["allocations"] = [];

  for (let index = 1; index < amounts.length; index += 1) {
    const previousEnd = amounts[index - 1].end;
    const current = amounts[index];
    const nextStart = amounts[index + 1]?.start ?? text.length;
    const beforeAmount = text.slice(previousEnd, current.start);
    const allocationName = beforeAmount.split(/[,;]/).pop()
      ?.replace(/^\s*(?:dan|serta)\s+/i, "")
      .replace(/\b(rincian|alokasi|tolong|buatkan|pengelolaan|dana|sebesar|senilai|sejumlah|untuk|dengan)\b/gi, "")
      .trim().replace(/[,:-]+$/, "");
    const afterAmount = text.slice(current.end, nextStart).split(/[,;]|\bdan\b/i, 1)[0] ?? "";
    const frequencyMatch = afterAmount.match(/\b(harian|setiap hari|mingguan|setiap minggu|bulanan|setiap bulan|tahunan|setiap tahun|sekali bayar)\b/i);
    const frequencyText = frequencyMatch?.[1]?.toLowerCase() ?? "";
    const frequency: keyof typeof fundFrequencyLabels = frequencyText.includes("hari") ? "daily"
      : frequencyText.includes("minggu") ? "weekly"
        : frequencyText.includes("bulan") ? "monthly"
          : frequencyText.includes("tahun") ? "yearly"
            : "once";
    const countMatch = afterAmount.match(/\b(?:selama|sebanyak|untuk)\s+(\d+)\s*(?:kali|x|hari|minggu|bulan|tahun)?\b/i);
    const requestedCount = frequency === "once" ? 1 : Number(countMatch?.[1] ?? 1);
    if (!Number.isSafeInteger(requestedCount) || requestedCount < 1 || requestedCount > 365) {
      return { error: "Jumlah pembayaran berulang harus antara 1 dan 365." };
    }
    const installmentCount = requestedCount;
    const customIntervalDays: number | null = null;
    const allocationInput: FundAllocationInput = {
      name: allocationName || `Alokasi ${index}`,
      recipient: null,
      installment_amount: current.value,
      frequency,
      installment_count: installmentCount,
      start_date: receivedAt,
      end_date: null,
      custom_interval_days: customIntervalDays,
      category_id: null,
      priority: "normal",
      notes: null,
    };
    let dates: string[];
    try { dates = generateFundScheduleDates(allocationInput); }
    catch { return { error: "Jadwal alokasi tidak valid. Periksa tanggal mulai, frekuensi, dan jumlah pembayaran." }; }
    allocations.push({
      ...allocationInput,
      recipient: allocationInput.recipient ?? null,
      custom_interval_days: allocationInput.custom_interval_days ?? null,
      dates,
    });
  }

  const totalAllocated = allocations.reduce((sum, allocation) => sum + allocation.installment_amount * allocation.installment_count, 0);
  if (totalAllocated > amountReceived) {
    return { error: `Total alokasi ${totalAllocated.toLocaleString("id-ID")} melebihi dana diterima ${amountReceived.toLocaleString("id-ID")}. Periksa nominal sebelum mencoba lagi.` };
  }
  const type: ParsedNaturalFund["fund_type"] = /\b(titip|keluarga|ibu|ayah|orang tua)\b/i.test(text) ? "family_trust"
    : /\b(operasional|pekerjaan|kantor)\b/i.test(text) ? "work_operations"
      : /\b(perjalanan|travel|liburan)\b/i.test(text) ? "travel"
        : /\b(acara|kegiatan)\b/i.test(text) ? "event"
          : "other";
  const name = source === "Tidak disebutkan" ? `Dana ${receivedAt}` : `Dana ${source} ${receivedAt}`;
  return {
    name,
    source,
    amount_received: amountReceived,
    received_at: receivedAt,
    account_id: accountId,
    fund_type: type,
    purpose: allocations.map((allocation) => allocation.name).join(", "),
    counts_as_income: false,
    allocations,
  };
}

export function getJakartaDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}
