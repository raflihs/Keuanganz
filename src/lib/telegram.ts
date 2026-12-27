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
    { command: "saran", description: "Saran keuangan dari transaksi 7 hari" },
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
