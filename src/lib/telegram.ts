import { createHash, randomBytes } from "node:crypto";

export function hashLinkCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

export function generateLinkCode() {
  return randomBytes(18).toString("base64url");
}

export function getTelegramCommand(text: string) {
  const command = text.trim().split(/\s+/, 1)[0] ?? "";
  if (!command.startsWith("/")) return null;
  return command.split("@", 1)[0].toLowerCase();
}

export function isTelegramGroupCommandAllowed(command: string) {
  return ["/start", "/help", "/tutorial", "/hubungkan", "/wisdom", "/wisdomnext", "/tip", "/challenge"].includes(command);
}

export async function sendTelegramMessage(chatId: number | string, text: string, replyMarkup?: object) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram bot is not configured.");
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  });
  const result = await response.json().catch(() => null) as { ok?: boolean; description?: string } | null;
  if (!response.ok || result?.ok !== true) {
    throw new Error(result?.description ?? `Telegram API returned HTTP ${response.status}.`);
  }
}

export async function registerTelegramCommands() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  const commands = [
    { command: "start", description: "Mulai dan lihat sambutan Finora" },
    { command: "help", description: "Daftar perintah bot" },
    { command: "tutorial", description: "Panduan dan contoh penggunaan" },
    { command: "hubungkan", description: "Hubungkan akun Finora" },
    { command: "wisdom", description: "Kata bijak keuangan hari ini" },
    { command: "wisdomnext", description: "Tampilkan kata bijak berikutnya" },
    { command: "tip", description: "Tips keuangan hari ini" },
    { command: "challenge", description: "Tantangan menabung hari ini" },
    { command: "favoritewisdom", description: "Lihat kata bijak favorit" },
    { command: "saldo", description: "Lihat saldo rekening" },
    { command: "hariini", description: "Ringkasan keuangan hari ini" },
    { command: "aktivitas", description: "Aktivitas dan transaksi keuangan hari ini" },
    { command: "mingguini", description: "Ringkasan keuangan minggu ini" },
    { command: "bulanini", description: "Laporan keuangan bulan ini" },
    { command: "budget", description: "Lihat penggunaan anggaran" },
    { command: "target", description: "Lihat target tabungan" },
    { command: "transaksi", description: "Lihat transaksi terbaru" },
    { command: "cari", description: "Cari transaksi" },
    { command: "catat", description: "Catat transaksi" },
    { command: "batal", description: "Batalkan input transaksi" },
    { command: "pengaturan", description: "Lihat konfigurasi bot" },
    { command: "dana", description: "Lihat dana yang dikelola" },
    { command: "dana_baru", description: "Buat pengelolaan dana baru" },
    { command: "alokasi", description: "Lihat alokasi dan jadwal pembayaran dana" },
    { command: "jadwal_dana", description: "Lihat pembayaran dana mendatang" },
    { command: "riwayat_dana", description: "Lihat riwayat penggunaan dana" },
    { command: "sisa_dana", description: "Lihat saldo dana yang tersisa" },
  ];
  const groupCommands = commands.filter(({ command }) =>
    isTelegramGroupCommandAllowed(`/${command}`) && command !== "hubungkan",
  );
  for (const [scope, scopeCommands] of [
    [{ type: "all_private_chats" }, commands],
    [{ type: "all_group_chats" }, groupCommands],
  ] as const) {
    const response = await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands: scopeCommands, scope, language_code: "id" }),
    });
    const result = await response.json().catch(() => null) as { ok?: boolean; description?: string } | null;
    if (!response.ok || result?.ok !== true) {
      throw new Error(result?.description ?? `Telegram command registration returned HTTP ${response.status}.`);
    }
  }
  return true;
}

export function formatMissingTransactionChoices(
  kind: "account" | "category",
  names: string[],
  transactionType: "income" | "expense",
) {
  const label = kind === "account" ? "Rekening" : "Kategori";
  if (!names.length) {
    return kind === "account"
      ? "Rekening belum jelas dan belum ada rekening aktif. Tambahkan rekening di situs Finora terlebih dahulu."
      : `Kategori ${transactionType === "income" ? "pemasukan" : "pengeluaran"} belum jelas dan belum ada kategori yang tersedia. Tambahkan kategori di situs Finora terlebih dahulu.`;
  }
  const list = names.map((name) => `• ${name}`).join("\n");
  return `${label} belum jelas. ${label} yang tersedia saat ini:\n${list}\n\nPilih tombol ${label.toLowerCase()} yang sesuai di bawah.`;
}

export function parseNaturalTransaction(text: string, accounts: { id: string; name: string }[], categories: { id: string; name: string; type: string }[]) {
  const amountMatch = text.match(/(?:rp\s*)?(\d[\d.,]*)(?:\s*(rb|ribu|jt|juta))?/i);
  if (!amountMatch) return { error: "Saya belum menemukan nominalnya. Contoh: `makan siang 25000 cash`." } as const;
  const suffix = (amountMatch[2] ?? "").toLowerCase();
  const rawAmount = amountMatch[1];
  const amount = suffix
    ? Number(rawAmount.replace(",", ".")) * (suffix === "rb" || suffix === "ribu" ? 1_000 : 1_000_000)
    : Number(rawAmount.replace(/[.,]/g, ""));
  if (!Number.isSafeInteger(amount) || amount <= 0) return { error: "Nominal tidak valid." } as const;

  const lower = text.toLowerCase();
  const type = /pemasukan|income|gaji|freelance|bonus|dapat uang|terima/i.test(lower)
    ? "income"
    : /pengeluaran|expense|beli|bayar|makan|minum|kopi|bensin|belanja/i.test(lower)
      ? "expense"
      : null;
  if (!type) return { error: "Sebutkan jenis transaksi: pemasukan atau pengeluaran." } as const;

  const account = [...accounts]
    .sort((left, right) => right.name.length - left.name.length)
    .find((item) => lower.includes(item.name.toLowerCase()));

  const aliases: Record<string, string[]> = {
    makanan: ["makan", "kopi", "minum", "sarapan", "siang", "malam", "jajan"],
    transportasi: ["bensin", "parkir", "transport", "ojol", "grab", "gojek", "tol"],
    kost: ["kost", "kontrakan", "sewa"],
    tagihan: ["listrik", "internet", "air", "pulsa", "tagihan"],
    belanja: ["belanja", "beli baju", "supermarket"],
    kesehatan: ["obat", "dokter", "rumah sakit", "kesehatan"],
    hiburan: ["hiburan", "nonton", "bioskop", "game"],
    pendidikan: ["sekolah", "kuliah", "buku", "kursus"],
    keluarga: ["keluarga", "orang tua"],
    gaji: ["gaji", "salary"],
    freelance: ["freelance", "project", "proyek"],
    bisnis: ["bisnis", "jualan", "usaha"],
    bonus: ["bonus", "insentif"],
    investasi: ["investasi", "dividen"],
    hadiah: ["hadiah", "gift"],
  };
  const category = categories.find((item) => item.type === type && (
    lower.includes(item.name.toLowerCase()) ||
    (aliases[item.name.toLowerCase()] ?? []).some((alias) => lower.includes(alias))
  ));

  const occurredAt = new Date();
  if (/\bkemarin\b/i.test(lower)) occurredAt.setDate(occurredAt.getDate() - 1);
  let description = text
    .replace(amountMatch[0], "")
    .replace(/\/catat\b/gi, "")
    .replace(/\b(pengeluaran|pemasukan|expense|income|kemarin|tadi|hari ini|pakai|dengan)\b/gi, "");
  if (account) description = description.replace(new RegExp(`\\b${account.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), "");
  if (category) description = description.replace(new RegExp(`\\b${category.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), "");
  const cleanDescription = description.replace(/\s+/g, " ").trim();

  return {
    data: {
      type,
      amount,
      category_id: category?.id ?? null,
      account_id: account?.id ?? null,
      transfer_account_id: null,
      occurred_at: occurredAt.toISOString(),
      description: cleanDescription || category?.name || "",
      payment_method: null,
      notes: null,
    },
  } as const;
}
