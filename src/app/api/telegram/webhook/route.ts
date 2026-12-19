import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMissingTransactionChoices, getTelegramCommand, hashLinkCode, isTelegramGroupCommandAllowed, parseNaturalTransaction, sendTelegramMessage } from "@/lib/telegram";
import { calculateAccountBalance, getPeriodRange } from "@/lib/finance";
import { formatDailyReportTransactions, type DailyReportTransaction } from "@/lib/telegram-report";
import { transactionSchema } from "@/lib/schemas";
import { sendTransactionNotifications } from "@/lib/transaction-notifications";
import { findPotentialDuplicate, inspectNewTransaction } from "@/lib/transaction-anomaly-service";
import { logSystemError } from "@/lib/system-log";
import { removeTransactionReceipt, uploadTelegramReceipt } from "@/lib/transaction-receipt";
import {
  isFinancialContentId,
  sendFinancialContent,
  sendTelegramFavoriteContents,
  toggleTelegramContentFavorite,
} from "@/lib/financial-content-telegram";

type TelegramUser = { id: number };
type Message = { message_id: number; chat: { id: number; type: string }; from?: TelegramUser; text?: string; caption?: string; photo?: { file_id: string; file_size?: number }[] };
type CallbackQuery = { id: string; from: TelegramUser; data?: string; message?: Message };
type TelegramUpdate = { update_id: number; message?: Message; callback_query?: CallbackQuery };
type PendingTransactionData = {
  type: "income" | "expense";
  amount: number;
  category_id: string | null;
  account_id: string | null;
  transfer_account_id: null;
  occurred_at: string;
  description: string;
  payment_method: null;
  notes: null;
  _category_options?: string[];
  _account_options?: string[];
  _category_name?: string;
  _account_name?: string;
};

async function reply(chatId: number, text: string, inlineKeyboard?: object[][]) {
  return sendTelegramMessage(chatId, text, inlineKeyboard ? { inline_keyboard: inlineKeyboard } : undefined);
}

function compactUuid(value: string) {
  return Buffer.from(value.replaceAll("-", ""), "hex").toString("base64url");
}

function expandUuid(value: string) {
  const hex = Buffer.from(value, "base64url").toString("hex");
  if (!/^[0-9a-f]{32}$/i.test(hex)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parsePendingTransaction(value: unknown): PendingTransactionData | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if ((data.type !== "income" && data.type !== "expense") ||
    typeof data.amount !== "number" ||
    typeof data.occurred_at !== "string" ||
    typeof data.description !== "string") return null;
  return {
    type: data.type,
    amount: data.amount,
    category_id: typeof data.category_id === "string" ? data.category_id : null,
    account_id: typeof data.account_id === "string" ? data.account_id : null,
    transfer_account_id: null,
    occurred_at: data.occurred_at,
    description: data.description,
    payment_method: null,
    notes: null,
    ...(Array.isArray(data._category_options) ? { _category_options: data._category_options.filter((item): item is string => typeof item === "string") } : {}),
    ...(Array.isArray(data._account_options) ? { _account_options: data._account_options.filter((item): item is string => typeof item === "string") } : {}),
    ...(typeof data._category_name === "string" ? { _category_name: data._category_name } : {}),
    ...(typeof data._account_name === "string" ? { _account_name: data._account_name } : {}),
  };
}

async function promptForTransactionDetails(
  admin: ReturnType<typeof createAdminClient>,
  chatId: number,
  userId: string,
  pendingId: string,
  data: PendingTransactionData,
) {
  const shortId = compactUuid(pendingId);
  if (!data.category_id) {
    const optionIds = data._category_options ?? [];
    if (!optionIds.length) {
      await reply(chatId, "Belum ada kategori yang sesuai untuk transaksi ini. Tambahkan kategori pemasukan atau pengeluaran di situs Finora terlebih dahulu.");
      return;
    }
    const { data: categories, error } = await admin.from("categories").select("id,name").eq("user_id", userId).eq("type", data.type).in("id", optionIds).eq("is_active", true);
    if (error) throw new Error(`Transaction category choices lookup failed: ${error.message}`);
    const byId = new Map((categories ?? []).map((category) => [category.id, category.name]));
    const choices = optionIds.map((id, index) => ({ id, index })).filter(({ id }) => byId.has(id));
    if (!choices.length) {
      await reply(chatId, formatMissingTransactionChoices("category", [], data.type));
      return;
    }
    const rows = choices.map(({ id, index }) => [{ text: byId.get(id)!, callback_data: `cat:${shortId}:${index}` }]);
    await reply(chatId, formatMissingTransactionChoices("category", choices.map(({ id }) => byId.get(id)!), data.type), rows);
    return;
  }
  if (!data.account_id) {
    const optionIds = data._account_options ?? [];
    if (!optionIds.length) {
      await reply(chatId, "Belum ada rekening aktif. Tambahkan rekening di situs Finora terlebih dahulu.");
      return;
    }
    const { data: accounts, error } = await admin.from("accounts").select("id,name").eq("user_id", userId).in("id", optionIds).eq("is_active", true);
    if (error) throw new Error(`Transaction account choices lookup failed: ${error.message}`);
    const byId = new Map((accounts ?? []).map((account) => [account.id, account.name]));
    const choices = optionIds.map((id, index) => ({ id, index })).filter(({ id }) => byId.has(id));
    if (!choices.length) {
      await reply(chatId, formatMissingTransactionChoices("account", [], data.type));
      return;
    }
    const rows = choices.map(({ id, index }) => [{ text: byId.get(id)!, callback_data: `acc:${shortId}:${index}` }]);
    await reply(chatId, formatMissingTransactionChoices("account", choices.map(({ id }) => byId.get(id)!), data.type), rows);
    return;
  }
  await reply(chatId, `Konfirmasi transaksi:\n${data.type === "income" ? "Pemasukan" : "Pengeluaran"} Rp${data.amount.toLocaleString("id-ID")}\nKategori: ${data._category_name ?? "—"}\nRekening: ${data._account_name ?? "—"}\n${data.description}\n\nSimpan transaksi ini?`, [[
    { text: "✅ Simpan transaksi", callback_data: `save:${pendingId}` },
    { text: "❌ Batalkan", callback_data: `cancel:${pendingId}` },
  ], [{ text: "📎 Tambah nota (opsional)", callback_data: `receipt:${pendingId}` }],
  [{ text: "✏️ Edit", callback_data: `edit:${pendingId}` }]]);
}

async function handleMessage(admin: ReturnType<typeof createAdminClient>, message: Message) {
  const chatId = message.chat.id;
  const telegramUserId = message.from?.id;
  const text = (message.text ?? message.caption ?? "").trim();
  const receiptFileId = message.photo?.[message.photo.length - 1]?.file_id;
  if (!telegramUserId || (!text && !receiptFileId)) return;
  const isGroup = message.chat.type === "group" || message.chat.type === "supergroup";
  const command = getTelegramCommand(text) ?? "";
  if (isGroup && !command) return;

  if (/^\/start\b/i.test(text)) {
    await reply(chatId, isGroup
      ? "Finora aktif di grup ini. Untuk konten umum gunakan /wisdom, /tip, atau /challenge. Data saldo dan transaksi hanya tersedia di chat pribadi."
      : "Selamat datang di Finora! Hubungkan akun lewat website dengan /hubungkan KODE, lalu gunakan /help untuk daftar perintah.");
    return;
  }
  if (/^\/help\b/i.test(text)) {
    await reply(chatId, isGroup
      ? "Perintah umum di grup:\n/wisdom — kata bijak\n/wisdomnext — kata bijak berikutnya\n/tip — tips keuangan\n/challenge — tantangan menabung\n/tutorial — panduan\n\nPerintah saldo, anggaran, target, transaksi, favorit, dan pengaturan hanya tersedia di chat pribadi untuk menjaga privasi."
      : "Perintah Finora:\n/tutorial — panduan dan contoh penggunaan\n/wisdom — kata bijak keuangan hari ini\n/wisdomnext — kata bijak berikutnya\n/tip — tips keuangan hari ini\n/challenge — tantangan menabung hari ini\n/favoritewisdom — daftar kata bijak favorit\n/saldo — saldo rekening\n/hariini — ringkasan hari ini\n/aktivitas — aktivitas keuangan dan transaksi hari ini\n/mingguini — ringkasan minggu ini\n/bulanini — laporan bulanan\n/budget — penggunaan anggaran\n/target — target tabungan\n/transaksi — transaksi terbaru\n/cari kata kunci — cari transaksi\n/catat — panduan mencatat transaksi\n/batal — batalkan input\n/hubungkan KODE — tautkan akun\n/pengaturan — konfigurasi bot");
    return;
  }
  if (/^\/tutorial\b/i.test(text)) {
    if (isGroup) {
      await reply(chatId, "Di grup, Finora hanya membagikan konten umum: /wisdom, /wisdomnext, /tip, dan /challenge. Hubungkan akun melalui chat pribadi bot untuk memakai perintah pribadi seperti /saldo atau /catat.");
      return;
    }
    await reply(chatId, [
      "TUTORIAL BOT FINORA",
      "",
      "1. HUBUNGKAN AKUN",
      "Di situs Finora, buka Pengaturan → Telegram, buat kode penghubung, lalu kirim /hubungkan KODE di chat pribadi ini. Kode berlaku 10 menit.",
      "",
      "2. CATAT TRANSAKSI",
      "Kirim jenis transaksi dan nominal. Kategori atau rekening boleh tidak disebutkan; bot akan menampilkan pilihan yang tersedia di akun Anda.",
      "Pengeluaran 25000",
      "Pemasukan 500000",
      "Pengeluaran 25000 Makanan",
      "Pemasukan 500000 Gaji BCA",
      "",
      "Jika kategori atau rekening belum disebutkan, pilih dari tombol yang muncul. Contoh lengkap: Pengeluaran 25000 Makanan Tunai makan siang.",
      "Nominal juga dapat ditulis seperti 25rb atau 1,5 juta. Tanggal otomatis hari ini; tambahkan kata kemarin untuk tanggal sebelumnya.",
      "Periksa ringkasan transaksi lalu tekan Simpan transaksi, Edit, atau Batalkan. Gunakan /batal untuk membatalkan input yang menunggu.",
      "Nota foto opsional: kirim foto dengan caption berisi transaksi, atau kirim foto setelah transaksi menunggu konfirmasi.",
      "",
      "3. PERINTAH LAIN",
      "/wisdom — kata bijak keuangan hari ini",
      "/wisdomnext — tampilkan kata bijak lain",
      "/tip — tips keuangan hari ini",
      "/challenge — tantangan menabung hari ini",
      "/favoritewisdom — lihat kata bijak favorit",
      "/saldo — saldo rekening",
      "/hariini, /mingguini, /bulanini — ringkasan keuangan",
      "/aktivitas — aktivitas keuangan dan daftar transaksi hari ini",
      "/budget — penggunaan anggaran",
      "/target — target tabungan",
      "/transaksi — transaksi terbaru",
      "/cari kata kunci — cari transaksi",
      "/pengaturan — preferensi bot",
      "/help — daftar perintah",
      "",
      "Untuk menerima ringkasan pemasukan dan pengeluaran harian pukul 20.00 WIB, aktifkan preferensinya di situs: Pengaturan → Notifikasi. Transfer antar rekening dicatat melalui situs Finora.",
    ].join("\n"));
    return;
  }
  if (/^\/hubungkan\b/i.test(text)) {
    if (isGroup) {
      await reply(chatId, "Demi keamanan, tautkan akun hanya di chat pribadi dengan bot: buka Pengaturan → Telegram di situs Finora, lalu kirim /hubungkan KODE di chat pribadi.");
      return;
    }
    const code = text.split(/\s+/)[1];
    if (!code) { await reply(chatId, "Gunakan format /hubungkan KODE. Buat kode sekali pakai dari Pengaturan → Telegram di situs."); return; }
    const { data: connection, error } = await admin.from("telegram_connections").select("id,user_id").eq("link_code_hash", hashLinkCode(code)).gt("link_code_expires_at", new Date().toISOString()).is("telegram_user_id", null).maybeSingle();
    if (error) throw new Error(`Telegram link lookup failed: ${error.message}`);
    if (!connection) { await reply(chatId, "Kode tidak valid atau sudah kedaluwarsa. Buat kode baru dari website."); return; }
    const { data: linked, error: updateError } = await admin.from("telegram_connections").update({
      telegram_user_id: telegramUserId, telegram_chat_id: chatId, linked_at: new Date().toISOString(), link_code_hash: null, link_code_expires_at: null,
    }).eq("id", connection.id).is("telegram_user_id", null).select("id").maybeSingle();
    if (updateError) throw new Error(`Telegram link update failed: ${updateError.message}`);
    await reply(chatId, linked ? "Akun Telegram berhasil dihubungkan. Data keuangan Anda kini dapat diakses melalui bot." : "Kode sudah digunakan. Buat kode baru dari website.");
    return;
  }

  if (isGroup && !isTelegramGroupCommandAllowed(command)) {
    await reply(chatId, "Perintah keuangan pribadi hanya bisa digunakan di chat pribadi dengan Finora. Di grup, gunakan /help untuk perintah yang aman.");
    return;
  }

  const { data: connection, error: connectionError } = await admin.from("telegram_connections").select("user_id").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (connectionError) throw new Error(`Telegram connection lookup failed: ${connectionError.message}`);
  if (!connection) {
    await reply(chatId, isGroup
      ? "Hubungkan akun Finora melalui chat pribadi dengan bot terlebih dahulu. Setelah itu, perintah konten umum dapat digunakan di grup."
      : "Akun Telegram ini belum terhubung. Hubungkan terlebih dahulu melalui Pengaturan → Telegram di situs.");
    return;
  }
  const userId = connection.user_id;

  if (receiptFileId) {
    const { data: pending, error: pendingError } = await admin.from("telegram_pending_transactions")
      .select("id")
      .eq("user_id", userId)
      .eq("telegram_user_id", telegramUserId)
      .eq("awaiting_receipt", true)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pendingError) throw new Error(`Pending transaction lookup for receipt failed: ${pendingError.message}`);
    let targetPending = pending;
    if (!targetPending && !text) {
      const { data: latestPending, error: latestPendingError } = await admin.from("telegram_pending_transactions")
        .select("id")
        .eq("user_id", userId)
        .eq("telegram_user_id", telegramUserId)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestPendingError) throw new Error(`Pending transaction lookup for receipt failed: ${latestPendingError.message}`);
      targetPending = latestPending;
    }
    if (targetPending) {
      const { error: receiptError } = await admin.from("telegram_pending_transactions")
        .update({ receipt_file_id: receiptFileId, awaiting_receipt: false })
        .eq("id", targetPending.id)
        .eq("user_id", userId)
        .eq("telegram_user_id", telegramUserId);
      if (receiptError) throw new Error(`Pending transaction receipt attachment failed: ${receiptError.message}`);
      await reply(chatId, "📎 Foto nota ditambahkan. Tekan Simpan transaksi untuk menyimpannya bersama transaksi.");
      return;
    }
    if (!text) {
      await reply(chatId, "Belum ada transaksi yang menunggu konfirmasi. Kirim detail transaksi sebagai caption foto, atau catat transaksi terlebih dahulu lalu kirim fotonya.");
      return;
    }
  }

  if (command === "/wisdom" || command === "/wisdomnext") {
    await sendFinancialContent(admin, userId, chatId, "daily_wisdom", command === "/wisdomnext", { interactive: !isGroup });
    return;
  }
  if (command === "/tip") {
    await sendFinancialContent(admin, userId, chatId, "daily_tip", false, { interactive: !isGroup });
    return;
  }
  if (command === "/challenge") {
    await sendFinancialContent(admin, userId, chatId, "saving_challenge", false, { interactive: !isGroup });
    return;
  }
  if (command === "/favoritewisdom") {
    await sendTelegramFavoriteContents(admin, userId, chatId);
    return;
  }

  if (command === "/pengaturan") {
    const [{ data: profile, error: profileError }, { data: preferences, error: preferenceError }] = await Promise.all([
      admin.from("profiles").select("currency,timezone").eq("user_id", userId).maybeSingle(),
      admin.from("notification_preferences").select("transaction_recorded,budget_alerts,daily_reminder,nightly_summary").eq("user_id", userId).maybeSingle(),
    ]);
    if (profileError || preferenceError) throw new Error(`Settings lookup failed: ${profileError?.message ?? preferenceError?.message}`);
    await reply(chatId, `PENGATURAN FINORA\nMata uang: ${profile?.currency ?? "IDR"}\nZona waktu: ${profile?.timezone ?? "Asia/Jakarta"}\nNotifikasi transaksi: ${preferences?.transaction_recorded ? "aktif" : "nonaktif"}\nNotifikasi anggaran: ${preferences?.budget_alerts ? "aktif" : "nonaktif"}\nPengingat harian: ${preferences?.daily_reminder ? "aktif" : "nonaktif"}\nRingkasan malam: ${preferences?.nightly_summary ? "aktif" : "nonaktif"}\n\nUbah preferensi di situs → Pengaturan.`);
    return;
  }

  if (command === "/batal") {
    const { error } = await admin.from("telegram_pending_transactions").delete().eq("user_id", userId).eq("telegram_user_id", telegramUserId);
    if (error) throw new Error(`Pending transaction cancellation failed: ${error.message}`);
    await reply(chatId, "Input transaksi yang menunggu konfirmasi telah dibatalkan.");
    return;
  }
  if (command === "/catat" && text.split(/\s+/).length === 1) {
    await reply(chatId, "Kirim transaksi seperti: `Pengeluaran 25000 Makanan Tunai` atau `Pemasukan 500000 Gaji BCA`.");
    return;
  }
  if (["/hariini", "/aktivitas", "/mingguini", "/bulanini"].includes(command)) {
    const now = new Date();
    const period = command === "/hariini" || command === "/aktivitas" ? "today" : command === "/mingguini" ? "week" : "month";
    const { start, end } = getPeriodRange(period, now);
    const [{ data: rows, error }, { data: accountRows, error: accountError }] = await Promise.all([
      admin.from("transactions").select("type,amount,description,occurred_at,category_id,account_id,transfer_account_id").eq("user_id", userId).eq("status", "active").gte("occurred_at", start).lte("occurred_at", end).order("occurred_at", { ascending: false }),
      admin.from("accounts").select("initial_balance").eq("user_id", userId).eq("is_active", true),
    ]);
    if (error || accountError) throw new Error(`Report query failed: ${error?.message ?? accountError?.message}`);
    const categoryIds = [...new Set((rows ?? []).map((row) => row.category_id).filter((id): id is string => Boolean(id)))];
    const { data: categories, error: categoriesError } = categoryIds.length
      ? await admin.from("categories").select("id,name").eq("user_id", userId).in("id", categoryIds)
      : { data: [], error: null };
    if (categoriesError) throw new Error(`Report category lookup failed: ${categoriesError.message}`);
    const categoryNames = new Map((categories ?? []).map((category) => [category.id, category.name]));
    const income = (rows ?? []).filter((row) => row.type === "income").reduce((sum, row) => sum + Number(row.amount), 0);
    const expense = (rows ?? []).filter((row) => row.type === "expense").reduce((sum, row) => sum + Number(row.amount), 0);
    let balance = (accountRows ?? []).reduce((sum, account) => sum + Number(account.initial_balance), 0);
    const { data: allTransactions, error: allError } = await admin.from("transactions").select("type,amount").eq("user_id", userId).eq("status", "active");
    if (allError) throw new Error(`Balance query failed: ${allError.message}`);
    for (const row of allTransactions ?? []) {
      if (row.type === "income") balance += Number(row.amount);
      if (row.type === "expense") balance -= Number(row.amount);
    }
    const breakdown = new Map<string, number>();
    for (const row of rows ?? []) {
      if (row.type !== "expense") continue;
      const name = (row.category_id && categoryNames.get(row.category_id)) || "Lainnya";
      breakdown.set(name, (breakdown.get(name) ?? 0) + Number(row.amount));
    }
    const title = command === "/aktivitas" ? "📝 AKTIVITAS KEUANGAN HARI INI" : command === "/hariini" ? "HARI INI" : command === "/mingguini" ? "MINGGU INI" : "BULAN INI";
    let response = `${command === "/aktivitas" ? title : `LAPORAN KEUANGAN ${title}`}\n\nTotal Pemasukan: Rp${income.toLocaleString("id-ID")}\nTotal Pengeluaran: Rp${expense.toLocaleString("id-ID")}\nArus Kas Bersih: Rp${(income - expense).toLocaleString("id-ID")}\nTotal Saldo: Rp${balance.toLocaleString("id-ID")}`;
    let dailyDetails: DailyReportTransaction[] = [];
    if (command === "/hariini" || command === "/aktivitas") {
      const accountIds = [...new Set((rows ?? []).flatMap((row) => [row.account_id, row.transfer_account_id].filter((id): id is string => Boolean(id))))];
      const { data: reportAccounts, error: reportAccountsError } = accountIds.length
        ? await admin.from("accounts").select("id,name").eq("user_id", userId).in("id", accountIds)
        : { data: [], error: null };
      if (reportAccountsError) throw new Error(`Report account lookup failed: ${reportAccountsError.message}`);
      const accountNames = new Map((reportAccounts ?? []).map((account) => [account.id, account.name]));
      dailyDetails = (rows ?? []).map((row) => ({
        type: row.type,
        amount: row.amount,
        description: row.description,
        occurred_at: row.occurred_at,
        category_name: row.category_id ? categoryNames.get(row.category_id) ?? null : null,
        account_name: accountNames.get(row.account_id) ?? null,
        transfer_account_name: row.transfer_account_id ? accountNames.get(row.transfer_account_id) ?? null : null,
      })) as DailyReportTransaction[];
    }
    if (command === "/bulanini") {
      response += "\n\nPENGELUARAN PER KATEGORI";
      for (const [name, amount] of [...breakdown.entries()].sort((a, b) => b[1] - a[1])) response += `\n- ${name}: Rp${amount.toLocaleString("id-ID")}`;
      const biggest = [...breakdown.entries()].sort((a, b) => b[1] - a[1])[0];
      if (biggest && expense > 0) response += `\n\nTerbesar: ${biggest[0]} — ${(biggest[1] / expense * 100).toFixed(1)}%`;
      await reply(chatId, response, [[
        { text: "Lihat transaksi", callback_data: "report:transactions" },
        { text: "Bandingkan bulan lalu", callback_data: "report:previous" },
      ], [{ text: "Buka dasbor", url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/` }]]);
    } else {
      await reply(chatId, response);
      if (command === "/hariini" || command === "/aktivitas") {
        await reply(chatId, formatDailyReportTransactions(dailyDetails, command === "/aktivitas" ? "📋 TRANSAKSI HARI INI" : undefined));
      }
    }
    return;
  }
  if (command === "/saldo") {
    const [{ data: accounts, error }, { data: transactions, error: txError }] = await Promise.all([
      admin.from("accounts").select("id,name,type,initial_balance").eq("user_id", userId).eq("is_active", true),
      admin.from("transactions").select("type,amount,account_id,transfer_account_id").eq("user_id", userId).eq("status", "active"),
    ]);
    if (error || txError) throw new Error(`Account balance lookup failed: ${error?.message ?? txError?.message}`);
    const balances = (accounts ?? []).map((account) => ({
      name: account.name,
      balance: calculateAccountBalance(account.initial_balance, account.id, transactions ?? []),
    }));
    await reply(chatId, `SALDO REKENING\n${balances.map((account) => `${account.name}: Rp${account.balance.toLocaleString("id-ID")}`).join("\n") || "Belum ada rekening."}\n\nTotal: Rp${balances.reduce((total, account) => total + account.balance, 0).toLocaleString("id-ID")}`);
    return;
  }
  if (command === "/transaksi") {
    const { data, error } = await admin.from("transactions").select("type,amount,description,occurred_at").eq("user_id", userId).eq("status", "active").order("occurred_at", { ascending: false }).limit(8);
    if (error) throw new Error(`Recent transaction lookup failed: ${error.message}`);
    await reply(chatId, (data ?? []).map((row) => `${row.type === "income" ? "+" : "−"} Rp${Number(row.amount).toLocaleString("id-ID")} — ${row.description}`).join("\n") || "Belum ada transaksi.");
    return;
  }
  if (command === "/cari") {
    const term = text.split(/\s+/).slice(1).join(" ").trim().replace(/[%_]/g, "");
    if (!term) { await reply(chatId, "Gunakan /cari kata kunci."); return; }
    const { data, error } = await admin.from("transactions").select("type,amount,description,occurred_at").eq("user_id", userId).eq("status", "active").ilike("description", `%${term}%`).order("occurred_at", { ascending: false }).limit(8);
    if (error) throw new Error(`Transaction search failed: ${error.message}`);
    await reply(chatId, (data ?? []).map((row) => `${row.type === "income" ? "Pemasukan" : row.type === "expense" ? "Pengeluaran" : "Transfer"} Rp${Number(row.amount).toLocaleString("id-ID")} — ${row.description}`).join("\n") || "Tidak ada transaksi yang cocok.");
    return;
  }
  if (command === "/budget") {
    const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10); const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const { data, error } = await admin.from("budgets").select("id,name,amount,category_id,category:categories(name)").eq("user_id", userId).lte("period_start", end).gte("period_end", start);
    if (error) throw new Error(`Budget lookup failed: ${error.message}`);
    const lines = [];
    for (const budget of data ?? []) {
      let query = admin.from("transactions").select("amount").eq("user_id", userId).eq("status", "active").eq("type", "expense").gte("occurred_at", `${start}T00:00:00+07:00`).lte("occurred_at", `${end}T23:59:59+07:00`);
      if (budget.category_id) query = query.eq("category_id", budget.category_id);
      const { data: expenses, error: expenseError } = await query;
      if (expenseError) throw new Error(`Budget usage lookup failed: ${expenseError.message}`);
      const spent = (expenses ?? []).reduce((sum, item) => sum + Number(item.amount), 0);
      lines.push(`${budget.name}: Rp${spent.toLocaleString("id-ID")} / Rp${Number(budget.amount).toLocaleString("id-ID")} (${Math.round(spent / Number(budget.amount) * 100)}%)`);
    }
    await reply(chatId, lines.join("\n") || "Belum ada anggaran untuk bulan ini.");
    return;
  }
  if (command === "/target") {
    const { data, error } = await admin.from("savings_goals").select("name,current_amount,target_amount,status").eq("user_id", userId).eq("status", "active");
    if (error) throw new Error(`Savings goal lookup failed: ${error.message}`);
    await reply(chatId, (data ?? []).map((goal) => `${goal.name}: Rp${Number(goal.current_amount).toLocaleString("id-ID")} / Rp${Number(goal.target_amount).toLocaleString("id-ID")} (${Math.round(Number(goal.current_amount) / Number(goal.target_amount) * 100)}%)`).join("\n") || "Belum ada target tabungan aktif.");
    return;
  }

  if (command) {
    await reply(chatId, "Perintah tidak dikenali. Ketik /help untuk melihat perintah Finora.");
    return;
  }

  const [{ data: accounts, error: accountError }, { data: categories, error: categoryError }] = await Promise.all([
    admin.from("accounts").select("id,name").eq("user_id", userId).eq("is_active", true),
    admin.from("categories").select("id,name,type").eq("user_id", userId).eq("is_active", true),
  ]);
  if (accountError || categoryError) throw new Error(`Transaction options lookup failed: ${accountError?.message ?? categoryError?.message}`);
  const parsed = parseNaturalTransaction(text, accounts ?? [], categories ?? []);
  if ("error" in parsed) { await reply(chatId, typeof parsed.error === "string" ? parsed.error : "Transaksi belum cukup jelas. Mohon lengkapi nominal, kategori, dan rekening."); return; }
  const selectedCategory = parsed.data.category_id ? categories?.find((category) => category.id === parsed.data.category_id) : undefined;
  const selectedAccount = parsed.data.account_id ? accounts?.find((account) => account.id === parsed.data.account_id) : undefined;
  const parsedData: PendingTransactionData = {
    ...parsed.data,
    _category_options: parsed.data.category_id ? [] : (categories ?? []).filter((category) => category.type === parsed.data.type).map((category) => category.id),
    _account_options: parsed.data.account_id ? [] : (accounts ?? []).map((account) => account.id),
    ...(selectedCategory ? { _category_name: selectedCategory.name } : {}),
    ...(selectedAccount ? { _account_name: selectedAccount.name } : {}),
  };
  const { data: awaitingEdit, error: awaitingError } = await admin.from("telegram_pending_transactions").select("id").eq("user_id", userId).eq("telegram_user_id", telegramUserId).eq("awaiting_edit", true).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (awaitingError) throw new Error(`Pending edit lookup failed: ${awaitingError.message}`);
  if (awaitingEdit) {
    const { error: editError } = await admin.from("telegram_pending_transactions")
      .update({ transaction_data: parsedData, awaiting_edit: false, ...(receiptFileId ? { receipt_file_id: receiptFileId } : {}) })
      .eq("id", awaitingEdit.id);
    if (editError) throw new Error(`Pending transaction edit failed: ${editError.message}`);
    await reply(chatId, "Detail transaksi diperbarui.");
    await promptForTransactionDetails(admin, chatId, userId, awaitingEdit.id, parsedData);
    return;
  }
  const { data: pending, error: pendingError } = await admin.from("telegram_pending_transactions").insert({
    user_id: userId, telegram_user_id: telegramUserId, transaction_data: parsedData,
    ...(receiptFileId ? { receipt_file_id: receiptFileId } : {}),
  }).select("id").single();
  if (pendingError) throw new Error(`Pending transaction creation failed: ${pendingError.message}`);
  await promptForTransactionDetails(admin, chatId, userId, pending.id, parsedData);
}

async function handleCallback(admin: ReturnType<typeof createAdminClient>, callback: CallbackQuery, updateId: number) {
  const chatId = callback.message?.chat.id;
  const telegramUserId = callback.from.id;
  const data = callback.data ?? "";
  if (!chatId) return;
  if (callback.message?.chat.type !== "private") return;
  const { data: connection, error } = await admin.from("telegram_connections").select("user_id").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (error) throw new Error(`Telegram callback authorization failed: ${error.message}`);
  if (!connection) { await reply(chatId, "Akun Telegram belum terhubung."); return; }

  const [action, id, subjectId] = data.split(":");
  if (action === "receipt" && id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    const { data: pending, error: receiptError } = await admin.from("telegram_pending_transactions")
      .update({ awaiting_receipt: true })
      .eq("id", id)
      .eq("user_id", connection.user_id)
      .eq("telegram_user_id", telegramUserId)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();
    if (receiptError) throw new Error(`Pending receipt request failed: ${receiptError.message}`);
    await reply(chatId, pending
      ? "Kirim foto nota sekarang sebagai pesan berikutnya. Lampiran ini opsional—jika tidak ingin menambahkannya, tekan Simpan transaksi pada konfirmasi."
      : "Transaksi tidak ditemukan atau konfirmasinya kedaluwarsa.");
    return;
  }
  if (action === "wnext" || action === "wtip") {
    await sendFinancialContent(admin, connection.user_id, chatId, action === "wtip" ? "daily_tip" : "daily_wisdom", action === "wnext");
    return;
  }
  if (action === "wfav" && id && isFinancialContentId(id)) {
    const { data: content, error: contentError } = await admin.from("financial_contents").select("id").eq("id", id).maybeSingle();
    if (contentError) throw new Error(`Favorite financial content validation failed: ${contentError.message}`);
    if (!content) { await reply(chatId, "Konten ini sudah tidak tersedia."); return; }
    const favorite = await toggleTelegramContentFavorite(admin, connection.user_id, id);
    await reply(chatId, favorite ? "❤️ Disimpan ke kata bijak favorit." : "Kata bijak dihapus dari favorit.");
    return;
  }
  if (action === "anom" && id && subjectId && (id === "ignore" || id === "confirm")) {
    const { data: updated, error: anomalyError } = await admin.from("financial_anomalies")
      .update({ status: id === "ignore" ? "ignored" : "confirmed", resolved_at: new Date().toISOString() })
      .eq("id", subjectId)
      .eq("user_id", connection.user_id)
      .eq("status", "open")
      .select("id")
      .maybeSingle();
    if (anomalyError) throw new Error(`Telegram anomaly review failed: ${anomalyError.message}`);
    await reply(chatId, updated ? "Status anomali diperbarui." : "Anomali tidak ditemukan atau sudah ditinjau.");
    return;
  }
  if (action === "undo" && id) {
    const { data: transaction, error: undoError } = await admin.from("transactions")
      .update({ status: "void" })
      .eq("id", id)
      .eq("user_id", connection.user_id)
      .eq("status", "active")
      .select("id")
      .maybeSingle();
    if (undoError) throw new Error(`Telegram transaction undo failed: ${undoError.message}`);
    const { error: contributionError } = await admin.from("savings_contributions")
      .delete()
      .eq("user_id", connection.user_id)
      .eq("source_transaction_id", id);
    if (contributionError) throw new Error(`Telegram automation reversal failed: ${contributionError.message}`);
    await reply(chatId, transaction ? "Transaksi diurungkan dan dikeluarkan dari laporan." : "Transaksi tidak ditemukan atau sudah tidak aktif.");
    return;
  }
  if ((action === "cat" || action === "acc") && id) {
    const pendingId = expandUuid(id);
    const index = Number(data.split(":")[2]);
    if (!pendingId || !Number.isInteger(index) || index < 0) {
      await reply(chatId, "Pilihan tidak valid. Kirim ulang detail transaksi.");
      return;
    }
    const { data: pending, error: pendingError } = await admin.from("telegram_pending_transactions")
      .select("transaction_data")
      .eq("id", pendingId)
      .eq("user_id", connection.user_id)
      .eq("telegram_user_id", telegramUserId)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (pendingError) throw new Error(`Pending transaction lookup failed: ${pendingError.message}`);
    const transactionData = parsePendingTransaction(pending?.transaction_data);
    if (!transactionData) {
      await reply(chatId, "Transaksi tidak ditemukan atau konfirmasinya kedaluwarsa. Kirim ulang transaksi untuk memulai lagi.");
      return;
    }

    let updatedData: PendingTransactionData;
    if (action === "cat") {
      const selectedCategoryId = transactionData._category_options?.[index];
      if (!selectedCategoryId) {
        await reply(chatId, "Pilihan kategori tidak valid atau sudah kedaluwarsa. Kirim ulang transaksi untuk memulai lagi.");
        return;
      }
      const { data: category, error: categoryError } = await admin.from("categories")
        .select("id,name")
        .eq("id", selectedCategoryId)
        .eq("user_id", connection.user_id)
        .eq("type", transactionData.type)
        .eq("is_active", true)
        .maybeSingle();
      if (categoryError) throw new Error(`Selected transaction category lookup failed: ${categoryError.message}`);
      if (!category) {
        await reply(chatId, "Kategori tersebut sudah tidak tersedia. Kirim ulang transaksi dan pilih kategori lain.");
        return;
      }
      const remainingData = { ...transactionData };
      delete remainingData._category_options;
      updatedData = {
        ...remainingData,
        category_id: category.id,
        _category_name: category.name,
        description: transactionData.description || category.name,
      };
    } else {
      const selectedAccountId = transactionData._account_options?.[index];
      if (!selectedAccountId) {
        await reply(chatId, "Pilihan rekening tidak valid atau sudah kedaluwarsa. Kirim ulang transaksi untuk memulai lagi.");
        return;
      }
      const { data: account, error: accountError } = await admin.from("accounts")
        .select("id,name")
        .eq("id", selectedAccountId)
        .eq("user_id", connection.user_id)
        .eq("is_active", true)
        .maybeSingle();
      if (accountError) throw new Error(`Selected transaction account lookup failed: ${accountError.message}`);
      if (!account) {
        await reply(chatId, "Rekening tersebut sudah tidak tersedia. Kirim ulang transaksi dan pilih rekening lain.");
        return;
      }
      const remainingData = { ...transactionData };
      delete remainingData._account_options;
      updatedData = { ...remainingData, account_id: account.id, _account_name: account.name };
    }

    const { error: updateError } = await admin.from("telegram_pending_transactions")
      .update({ transaction_data: updatedData })
      .eq("id", pendingId)
      .eq("user_id", connection.user_id)
      .eq("telegram_user_id", telegramUserId);
    if (updateError) throw new Error(`Pending transaction update failed: ${updateError.message}`);
    await promptForTransactionDetails(admin, chatId, connection.user_id, pendingId, updatedData);
    return;
  }

  if ((action === "save" || action === "force") && id) {
    const { data: pending, error: pendingError } = await admin.from("telegram_pending_transactions").select("transaction_data,receipt_file_id").eq("id", id).eq("user_id", connection.user_id).eq("telegram_user_id", telegramUserId).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (pendingError) throw new Error(`Pending transaction lookup failed: ${pendingError.message}`);
    if (!pending) { await reply(chatId, "Transaksi tidak ditemukan atau konfirmasinya kedaluwarsa."); return; }
    const parsedTransaction = transactionSchema.safeParse(pending.transaction_data);
    if (!parsedTransaction.success) throw new Error("Pending Telegram transaction failed validation.");
    if (action === "save") {
      const duplicate = await findPotentialDuplicate(admin, connection.user_id, {
        type: parsedTransaction.data.type,
        amount: parsedTransaction.data.amount,
        account_id: parsedTransaction.data.account_id,
        transfer_account_id: parsedTransaction.data.transfer_account_id ?? null,
        category_id: parsedTransaction.data.category_id ?? null,
        occurred_at: parsedTransaction.data.occurred_at,
      });
      if (duplicate) {
        await reply(chatId, `⚠️ Transaksi ini mirip dengan transaksi aktif sebelumnya:\n${duplicate.description} · Rp${Number(duplicate.amount).toLocaleString("id-ID")}\n\nTetap simpan?`, [[
          { text: "Tetap simpan", callback_data: `force:${id}` },
          { text: "Batalkan", callback_data: `cancel:${id}` },
        ]]);
        return;
      }
    }
    const transactionId = crypto.randomUUID();
    let receiptPath: string | null = null;
    if (pending.receipt_file_id) {
      try {
        receiptPath = await uploadTelegramReceipt(admin, connection.user_id, transactionId, pending.receipt_file_id);
      } catch (receiptError) {
        await reply(chatId, receiptError instanceof Error ? `Foto nota tidak dapat disimpan: ${receiptError.message}` : "Foto nota tidak dapat disimpan. Coba kirim ulang fotonya.");
        throw receiptError;
      }
    }
    const { data: inserted, error: insertError } = await admin.from("transactions").insert({
      ...parsedTransaction.data, id: transactionId, receipt_path: receiptPath, user_id: connection.user_id, source: "telegram", idempotency_key: `telegram:${updateId}`,
    }).select("id").maybeSingle();
    if (insertError && receiptPath) {
      try { await removeTransactionReceipt(admin, receiptPath); }
      catch (cleanupError) { console.error("Telegram transaction insert failed and receipt cleanup failed:", cleanupError); }
    }
    if (insertError && insertError.code !== "23505") throw new Error(`Telegram transaction insert failed: ${insertError.message}`);
    if (!insertError && inserted) {
      try {
        await inspectNewTransaction(admin, connection.user_id, inserted.id);
      } catch (anomalyError) {
        console.error("Transaksi Telegram tersimpan, tetapi deteksi anomali gagal:", anomalyError);
      }
      await sendTransactionNotifications(admin, connection.user_id, parsedTransaction.data, false);
    }
    const { error: deleteError } = await admin.from("telegram_pending_transactions").delete().eq("id", id);
    if (deleteError) throw new Error(`Pending transaction cleanup failed: ${deleteError.message}`);
    if (inserted) {
      await reply(chatId, "✅ Transaksi berhasil dicatat.", [[{ text: "↩️ Urungkan transaksi", callback_data: `undo:${inserted.id}` }]]);
    } else {
      await reply(chatId, "Transaksi ini sudah pernah dicatat.");
    }
  } else if (action === "cancel" && id) {
    const { error: deleteError } = await admin.from("telegram_pending_transactions").delete().eq("id", id).eq("user_id", connection.user_id).eq("telegram_user_id", telegramUserId);
    if (deleteError) throw new Error(`Pending transaction cancellation failed: ${deleteError.message}`);
    await reply(chatId, "Transaksi dibatalkan.");
  } else if (action === "edit" && id) {
    const { data: pending, error: pendingError } = await admin.from("telegram_pending_transactions").update({ awaiting_edit: true }).eq("id", id).eq("user_id", connection.user_id).eq("telegram_user_id", telegramUserId).gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
    if (pendingError) throw new Error(`Pending transaction edit request failed: ${pendingError.message}`);
    await reply(chatId, pending ? "Kirim ulang transaksi dengan detail yang benar, misalnya: Pengeluaran 25000 Makanan Tunai." : "Transaksi tidak ditemukan atau konfirmasinya kedaluwarsa.");
  } else if (data === "report:transactions") {
    await handleMessage(admin, { message_id: 0, chat: { id: chatId, type: "private" }, from: { id: telegramUserId }, text: "/transaksi" });
  } else if (data === "report:previous") {
    const { start, end } = getPeriodRange("last_month");
    const { data: rows, error: reportError } = await admin.from("transactions").select("type,amount").eq("user_id", connection.user_id).eq("status", "active").gte("occurred_at", start).lte("occurred_at", end);
    if (reportError) throw new Error(`Previous month report failed: ${reportError.message}`);
    const income = (rows ?? []).filter((row) => row.type === "income").reduce((sum, row) => sum + Number(row.amount), 0);
    const expense = (rows ?? []).filter((row) => row.type === "expense").reduce((sum, row) => sum + Number(row.amount), 0);
    await reply(chatId, `PERBANDINGAN BULAN LALU\nPemasukan: Rp${income.toLocaleString("id-ID")}\nPengeluaran: Rp${expense.toLocaleString("id-ID")}\nArus kas bersih: Rp${(income - expense).toLocaleString("id-ID")}`);
  }
}

async function handleLoggedCommand(
  admin: ReturnType<typeof createAdminClient>,
  message: Message,
  updateId: number,
) {
  const command = getTelegramCommand(message.text ?? message.caption ?? "");
  const telegramUserId = message.from?.id;
  if (!command || !telegramUserId) {
    await handleMessage(admin, message);
    return;
  }

  const { data: connection, error: connectionError } = await admin.from("telegram_connections")
    .select("user_id")
    .eq("telegram_user_id", telegramUserId)
    .maybeSingle();
  if (connectionError) throw new Error(`Telegram command log authorization lookup failed: ${connectionError.message}`);
  const userId = connection?.user_id;
  let logId: number | null = null;
  if (userId) {
    const { data: log, error } = await admin.from("system_event_logs").upsert({
      user_id: userId,
      event_type: "telegram_command",
      status: "processing",
      command,
      channel: message.chat.type,
      source_id: String(updateId),
      error_message: null,
      completed_at: null,
    }, { onConflict: "user_id,event_type,source_id" }).select("id").single();
    if (error) {
      await logSystemError(admin, userId, "telegram_command_log_write", error);
    } else {
      logId = log.id;
    }
  }

  try {
    await handleMessage(admin, message);
  } catch (error) {
    if (logId !== null && userId) {
      const { error: updateError } = await admin.from("system_event_logs")
        .update({
          status: "failed",
          error_message: (error instanceof Error ? error.message : "Command gagal diproses.").slice(0, 500),
          completed_at: new Date().toISOString(),
        })
        .eq("id", logId)
        .eq("user_id", userId);
      if (updateError) await logSystemError(admin, userId, "telegram_command_log_update", updateError);
    }
    throw error;
  }

  if (logId !== null && userId) {
    const { error } = await admin.from("system_event_logs")
      .update({ status: "processed", completed_at: new Date().toISOString() })
      .eq("id", logId)
      .eq("user_id", userId);
    if (error) await logSystemError(admin, userId, "telegram_command_log_update", error);
  }
}

export async function POST(request: Request) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const suppliedSecret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!expectedSecret || !suppliedSecret) return NextResponse.json({ error: "Permintaan tidak terautentikasi." }, { status: 401 });
  const expected = Buffer.from(expectedSecret);
  const supplied = Buffer.from(suppliedSecret);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return NextResponse.json({ error: "Permintaan tidak terautentikasi." }, { status: 401 });

  let update: TelegramUpdate;
  try { update = await request.json() as TelegramUpdate; }
  catch { return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 }); }
  if (!Number.isSafeInteger(update.update_id)) return NextResponse.json({ error: "ID pembaruan tidak ditemukan." }, { status: 400 });
  const senderId = update.message?.from?.id ?? update.callback_query?.from.id;
  if (!senderId) return NextResponse.json({ ok: true });

  let admin: ReturnType<typeof createAdminClient> | null = null;
  try {
    admin = createAdminClient();
    const { data: allowed, error: limitError } = await admin.rpc("consume_telegram_rate_limit", { p_key: String(senderId), p_limit: 30, p_window_seconds: 60 });
    if (limitError) throw new Error(`Telegram rate-limit check failed: ${limitError.message}`);
    if (!allowed) return NextResponse.json({ error: "Batas permintaan telah tercapai." }, { status: 429 });
    const { error: updateError } = await admin.from("telegram_updates").insert({ update_id: update.update_id });
    if (updateError?.code === "23505") return NextResponse.json({ ok: true });
    if (updateError) throw new Error(`Telegram idempotency check failed: ${updateError.message}`);
    if (update.callback_query) await handleCallback(admin, update.callback_query, update.update_id);
    else if (update.message) await handleLoggedCommand(admin, update.message, update.update_id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (admin) {
      const { error: cleanupError } = await admin.from("telegram_updates").delete().eq("update_id", update.update_id);
      if (cleanupError) console.error("Pembaruan Telegram yang gagal tidak dapat dibuka kembali untuk dicoba ulang:", cleanupError);
    }
    console.error("Webhook Telegram gagal diproses:", error);
    return NextResponse.json({ error: "Webhook gagal diproses." }, { status: 500 });
  }
}
