import { z } from "zod";

export const financialContentTypes = [
  "daily_wisdom",
  "daily_tip",
  "saving_challenge",
  "financial_motivation",
  "financial_education",
  "weekly_reflection",
] as const;

export type FinancialContentType = (typeof financialContentTypes)[number];

export function isFinancialContentType(value: string): value is FinancialContentType {
  return financialContentTypes.some((contentType) => contentType === value);
}

export const financialContentCategories = [
  "Financial Discipline",
  "Saving Mindset",
  "Budgeting",
  "Financial Freedom",
  "Investment Mindset",
  "Frugal Living",
  "Money Management",
  "Financial Motivation",
] as const;

export const generatedFinancialContentSchema = z.object({
  content_type: z.enum(financialContentTypes),
  title: z.string().trim().min(3).max(120),
  content: z.string().trim().min(20).max(1000),
  category: z.enum(financialContentCategories),
});

export const generatedFinancialContentBatchSchema = z.array(generatedFinancialContentSchema).min(1).max(6);

const fallbackContents: Record<FinancialContentType, { title: string; content: string; category: typeof financialContentCategories[number] }[]> = {
  daily_wisdom: [
    { title: "Konsistensi kecil", content: "Kebiasaan sederhana yang dilakukan konsisten sering lebih membantu daripada perubahan besar yang sulit dipertahankan.", category: "Financial Discipline" },
    { title: "Sisihkan lebih dulu", content: "Menentukan porsi tabungan di awal membantu memberi tujuan pada uang sebelum pengeluaran lain mengambil alih.", category: "Saving Mindset" },
    { title: "Anggaran memberi arah", content: "Anggaran bukan sekadar batas; ia membantu Anda memilih pengeluaran yang paling sesuai dengan prioritas.", category: "Budgeting" },
    { title: "Kemajuan punya ritme", content: "Kemandirian finansial dibangun melalui keputusan yang realistis dan berulang, bukan jalan pintas.", category: "Financial Freedom" },
    { title: "Pahami sebelum berinvestasi", content: "Luangkan waktu memahami risiko dan tujuan sebelum memilih produk investasi; hasil tidak pernah pasti.", category: "Investment Mindset" },
    { title: "Hemat dengan sadar", content: "Hidup hemat bukan menolak semua hal, melainkan memakai uang untuk hal yang benar-benar bernilai bagi Anda.", category: "Frugal Living" },
    { title: "Kenali arus uang", content: "Mencatat uang masuk dan keluar membuat keputusan keuangan bertumpu pada keadaan nyata, bukan perkiraan.", category: "Money Management" },
    { title: "Mulai dari langkah yang ada", content: "Tidak perlu menunggu kondisi sempurna untuk mulai merapikan keuangan; pilih satu langkah kecil hari ini.", category: "Financial Motivation" },
    { title: "Jeda sebelum membeli", content: "Memberi jeda sebelum membeli dapat membantu membedakan kebutuhan, keinginan, dan keputusan spontan.", category: "Financial Discipline" },
    { title: "Tujuan membuat tabungan berarti", content: "Tabungan lebih mudah dijaga ketika Anda tahu tujuan dan alasan di balik setiap rupiah yang disisihkan.", category: "Saving Mindset" },
    { title: "Anggaran boleh disesuaikan", content: "Tinjau anggaran saat keadaan berubah. Rencana yang diperbarui lebih berguna daripada rencana lama yang diabaikan.", category: "Budgeting" },
    { title: "Kebebasan dimulai dari pilihan", content: "Membangun ruang finansial memberi Anda lebih banyak pilihan saat menghadapi kebutuhan dan perubahan hidup.", category: "Financial Freedom" },
    { title: "Risiko adalah bagian keputusan", content: "Setiap investasi memiliki risiko. Sesuaikan keputusan dengan pemahaman, tujuan, dan kemampuan menanggung risiko.", category: "Investment Mindset" },
    { title: "Bandingkan nilai, bukan hanya harga", content: "Sebelum berhemat, pertimbangkan daya tahan dan manfaat agar pengeluaran murah tidak menjadi biaya berulang.", category: "Frugal Living" },
    { title: "Periksa catatan secara berkala", content: "Melihat kembali catatan keuangan membantu menemukan pola yang bisa diperbaiki tanpa menyalahkan diri sendiri.", category: "Money Management" },
    { title: "Satu keputusan baik tetap berarti", content: "Perubahan finansial tidak harus sempurna; keputusan baik yang diulang dapat membangun kebiasaan yang lebih kuat.", category: "Financial Motivation" },
    { title: "Rencana mengalahkan tebakan", content: "Rencana sederhana untuk uang memberi pegangan yang lebih jelas daripada mengandalkan ingatan saat berbelanja.", category: "Financial Discipline" },
    { title: "Tabungan adalah perlindungan pilihan", content: "Dana yang disisihkan dapat membantu menghadapi kebutuhan mendatang, meski besar dan waktunya perlu disesuaikan.", category: "Saving Mindset" },
    { title: "Berikan tugas pada setiap rupiah", content: "Mengelompokkan uang berdasarkan kebutuhan membantu melihat apakah pengeluaran sesuai dengan prioritas Anda.", category: "Budgeting" },
    { title: "Kemajuan tidak selalu lurus", content: "Ada masa ketika rencana perlu diubah. Menyesuaikan langkah adalah bagian dari perjalanan finansial.", category: "Financial Freedom" },
    { title: "Diversifikasi bukan jaminan", content: "Menyebar investasi dapat mengelola sebagian risiko, tetapi tidak menghilangkan kemungkinan kerugian.", category: "Investment Mindset" },
    { title: "Gunakan yang sudah dimiliki", content: "Memaksimalkan barang yang masih layak dapat mengurangi pembelian baru dan membuat pengeluaran lebih terarah.", category: "Frugal Living" },
    { title: "Keputusan jelas terasa ringan", content: "Mengetahui batas belanja dan sisa anggaran dapat mengurangi kebingungan saat menentukan pilihan sehari-hari.", category: "Money Management" },
    { title: "Rayakan kemajuan yang terukur", content: "Mengakui kemajuan kecil membantu menjaga semangat sambil tetap fokus pada tujuan finansial yang realistis.", category: "Financial Motivation" },
    { title: "Otomatiskan kebiasaan baik", content: "Jika memungkinkan, jadwalkan pemindahan dana tabungan agar kebiasaan baik tidak hanya bergantung pada ingatan.", category: "Financial Discipline" },
    { title: "Dana darurat dibangun bertahap", content: "Mulai dari jumlah yang sanggup disisihkan. Dana darurat dapat bertumbuh seiring kemampuan dan kebutuhan Anda.", category: "Saving Mindset" },
    { title: "Anggaran yang jujur lebih berguna", content: "Masukkan pengeluaran rutin dan sesekali agar anggaran mencerminkan kehidupan nyata, bukan angka ideal semata.", category: "Budgeting" },
    { title: "Ukur kemajuan dengan tujuan sendiri", content: "Perjalanan finansial setiap orang berbeda; bandingkan kemajuan Anda dengan tujuan yang benar-benar penting.", category: "Financial Freedom" },
    { title: "Cari informasi sebelum mengambil risiko", content: "Pastikan memahami biaya, likuiditas, dan risiko suatu produk sebelum membuat keputusan investasi.", category: "Investment Mindset" },
    { title: "Belanja terencana tetap menyenangkan", content: "Menyediakan pos untuk kesenangan dalam anggaran dapat membantu menikmati hidup tanpa mengabaikan prioritas.", category: "Frugal Living" },
  ],
  daily_tip: [
    { title: "Tinjau satu kategori", content: "Pilih satu kategori pengeluaran, bandingkan dengan anggaran bulan ini, lalu tentukan penyesuaian yang masuk akal.", category: "Budgeting" },
    { title: "Catat pengeluaran kecil", content: "Catat juga pembelian kecil hari ini. Jumlah kecil yang berulang lebih mudah dipahami saat semuanya tercatat.", category: "Money Management" },
    { title: "Buat jeda belanja", content: "Untuk barang nonmendesak, tunggu satu hari dan cek kembali apakah barang itu masih sesuai kebutuhan dan anggaran.", category: "Financial Discipline" },
    { title: "Tentukan tujuan tabungan", content: "Beri nama pada tujuan tabungan dan tetapkan nominal awal yang realistis agar kemajuan lebih mudah dipantau.", category: "Saving Mindset" },
    { title: "Periksa tagihan rutin", content: "Tinjau langganan dan tagihan rutin; hentikan layanan yang tidak lagi digunakan setelah memastikan ketentuannya.", category: "Frugal Living" },
    { title: "Cek biaya investasi", content: "Sebelum memilih investasi, periksa biaya, risiko, dan cara pencairan dari sumber resmi yang dapat dipercaya.", category: "Investment Mindset" },
  ],
  saving_challenge: [
    { title: "Tantangan catat semua", content: "Selama hari ini, catat setiap pengeluaran tanpa menghakimi. Malam nanti, pilih satu hal yang ingin Anda perbaiki.", category: "Money Management" },
    { title: "Tantangan jeda belanja", content: "Tunda satu pembelian nonmendesak selama 24 jam. Jika tetap dibutuhkan, cek kembali anggarannya sebelum membeli.", category: "Financial Discipline" },
    { title: "Tantangan sisihkan nominal kecil", content: "Jika sesuai kemampuan, sisihkan nominal kecil hari ini ke tujuan tabungan. Lewati tantangan ini jika kebutuhan utama belum terpenuhi.", category: "Saving Mindset" },
    { title: "Tantangan audit langganan", content: "Tinjau satu layanan berlangganan dan putuskan apakah masih memberi manfaat sebanding dengan biayanya.", category: "Frugal Living" },
    { title: "Tantangan rencana belanja", content: "Sebelum belanja kebutuhan, tulis daftar dan batas pengeluaran agar keputusan lebih terarah.", category: "Budgeting" },
  ],
  financial_motivation: [
    { title: "Mulai dari yang terjangkau", content: "Langkah finansial yang kecil dan realistis tetap merupakan kemajuan. Pilih satu tindakan yang bisa dilakukan hari ini.", category: "Financial Motivation" },
    { title: "Belajar dari catatan", content: "Catatan keuangan adalah bahan belajar, bukan alasan menyalahkan diri. Gunakan pola yang terlihat untuk menentukan langkah berikutnya.", category: "Money Management" },
    { title: "Kembali ke tujuan", content: "Saat rencana terasa berat, ingat kembali tujuan Anda dan pecah menjadi langkah yang lebih mudah dijalankan.", category: "Saving Mindset" },
  ],
  financial_education: [
    { title: "Bedakan dana darurat dan tabungan tujuan", content: "Dana darurat disiapkan untuk kebutuhan tak terduga, sedangkan tabungan tujuan direncanakan untuk kebutuhan tertentu. Pisahkan pencatatannya bila membantu.", category: "Saving Mindset" },
    { title: "Pahami arus kas", content: "Arus kas adalah selisih pemasukan dan pengeluaran dalam periode tertentu. Memantau keduanya membantu menilai ruang untuk menabung.", category: "Money Management" },
    { title: "Inflasi memengaruhi daya beli", content: "Inflasi berarti harga rata-rata barang dan jasa meningkat dari waktu ke waktu. Pertimbangkan daya beli saat menyusun tujuan jangka panjang.", category: "Financial Freedom" },
    { title: "Risiko dan hasil tidak pasti", content: "Nilai investasi dapat naik atau turun dan hasil masa lalu tidak menjamin hasil mendatang. Pelajari produk sebelum berinvestasi.", category: "Investment Mindset" },
  ],
  weekly_reflection: [
    { title: "Refleksi arus uang mingguan", content: "Lihat kembali pemasukan dan pengeluaran minggu ini. Pengeluaran mana yang paling sesuai dengan prioritas, dan apa satu penyesuaian untuk minggu depan?", category: "Money Management" },
    { title: "Refleksi tujuan tabungan", content: "Periksa progres tujuan tabungan Anda. Jika setoran minggu ini belum sesuai rencana, pilih langkah kecil yang tetap aman bagi kebutuhan utama.", category: "Saving Mindset" },
    { title: "Refleksi anggaran", content: "Bandingkan anggaran dan pengeluaran minggu ini tanpa menghakimi. Sesuaikan rencana berikutnya dengan pola yang benar-benar terjadi.", category: "Budgeting" },
  ],
};

const contentTypeLabels: Record<FinancialContentType, string> = {
  daily_wisdom: "Daily Financial Wisdom",
  daily_tip: "Daily Financial Tips",
  saving_challenge: "Daily Saving Challenge",
  financial_motivation: "Financial Motivation",
  financial_education: "Financial Education",
  weekly_reflection: "Weekly Reflection",
};

const fallbackVariationLabels = [
  "Mulai dari Catatan",
  "Pilih Prioritas",
  "Jeda Sebelum Memutuskan",
  "Tinjau Kembali",
  "Sesuaikan dengan Kebutuhan",
  "Ambil Langkah Kecil",
  "Periksa Anggaran",
  "Jaga Konsistensi",
  "Belajar dari Pola",
  "Fokus pada Tujuan",
];

const fallbackVariations = [
  "Coba catat satu langkah sederhana agar kemajuannya mudah ditinjau.",
  "Pastikan keputusan ini tetap memberi ruang untuk kebutuhan utama.",
  "Luangkan waktu sejenak untuk memeriksa apakah langkah ini sesuai tujuan Anda.",
  "Pilih nominal dan tindakan yang realistis untuk keadaan saat ini.",
  "Tinjau kembali hasilnya nanti tanpa menyalahkan diri sendiri.",
  "Jika kondisi berubah, sesuaikan rencana sebelum mengambil keputusan.",
  "Mulai dari kebiasaan kecil yang bisa dijalankan secara konsisten.",
  "Catat pengaruh langkah ini pada anggaran agar keputusan berikutnya lebih jelas.",
  "Bandingkan dengan kebutuhan dan kemampuan Anda, bukan dengan orang lain.",
  "Ingat, hasil keuangan tidak pasti dan keputusan perlu disesuaikan dengan situasi pribadi.",
];

function getFallbackDayIndex(contentDate: string) {
  const contentDay = new Date(`${contentDate}T12:00:00Z`);
  return Math.floor((Date.UTC(contentDay.getUTCFullYear(), contentDay.getUTCMonth(), contentDay.getUTCDate()) - Date.UTC(contentDay.getUTCFullYear(), 0, 1)) / 86_400_000);
}

function getFallbackAtDayIndex(contentType: FinancialContentType, dayIndex: number) {
  const pool = fallbackContents[contentType];
  const rotationIndex = ((dayIndex % 30) + 30) % 30;
  const poolIndex = rotationIndex % pool.length;
  const variationIndex = Math.floor(rotationIndex / pool.length);
  const selected = pool[poolIndex];
  const label = fallbackVariationLabels[variationIndex];
  const variation = fallbackVariations[variationIndex];
  return {
    content_type: contentType,
    title: `${selected.title} · ${label}`,
    content: `${selected.content} ${variation}`,
    category: selected.category,
    source_type: "fallback" as const,
    generated_by: "Finora",
  };
}

export function getJakartaDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}

export function getFallbackFinancialContent(contentType: FinancialContentType, contentDate: string) {
  return getFallbackAtDayIndex(contentType, getFallbackDayIndex(contentDate));
}

export function getFallbackFinancialContentPool(contentType: FinancialContentType, contentDate: string) {
  const dayIndex = getFallbackDayIndex(contentDate);
  return Array.from({ length: 30 }, (_, offset) => getFallbackAtDayIndex(contentType, dayIndex + offset));
}

export function getFinancialContentFingerprint(title: string, content: string) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return `${normalize(title)}|${normalize(content)}`;
}

export function getFinancialContentPrompt(contentTypes: readonly FinancialContentType[], contentDate: string) {
  const required = contentTypes.map((contentType) => ({
    content_type: contentType,
    category_hint: contentType === "daily_wisdom" ? "Buat aforisme asli singkat tanpa nama tokoh, atribusi, atau tanda kutip yang menyiratkan kutipan orang lain." : "Buat konten praktis dan ringkas yang sesuai jenisnya.",
  }));
  return `Buat konten keuangan berbahasa Indonesia untuk tanggal ${contentDate}. Keluarkan JSON array saja dengan tepat satu objek untuk setiap content_type berikut: ${JSON.stringify(required)}. Setiap objek harus memiliki content_type, title (3-80 karakter), content (30-400 karakter, mudah dipahami dan praktis), dan category (pilih tepat satu dari: ${financialContentCategories.join(", ")}). Jangan mengarang kutipan/atribusi tokoh. Jangan menjanjikan keuntungan atau menyampaikan klaim finansial menyesatkan. Untuk investasi, nyatakan risiko dan jangan memberi rekomendasi produk tertentu.`;
}

export function validateGeneratedFinancialContents(value: unknown, requiredTypes: readonly FinancialContentType[]) {
  const parsed = generatedFinancialContentBatchSchema.safeParse(value);
  if (!parsed.success) return null;
  const contents = parsed.data;
  if (new Set(contents.map((item) => item.content_type)).size !== requiredTypes.length ||
    requiredTypes.some((type) => !contents.some((item) => item.content_type === type))) return null;
  const misleadingClaim = /\b(?:keuntungan pasti|pasti (?:untung|cuan|profit|menguntungkan|mendapat keuntungan)|dijamin (?:untung|cuan|menguntungkan)|keuntungan terjamin|jaminan keuntungan|tanpa risiko|bebas risiko|risiko nol|return pasti|profit pasti|hasil investasi dijamin)\b/i;
  const attributedQuote = /(?:["“][^"”]{8,}["”]\s*[—–-]\s*\p{Lu}[\p{L}\s.]{1,}|(?:—|–)\s*[A-Z][\p{L}]+(?:\s+[A-Z][\p{L}]+){1,3})/u;
  if (contents.some((item) => {
    const text = `${item.title} ${item.content}`;
    return misleadingClaim.test(text) || attributedQuote.test(text);
  })) return null;
  return contents;
}

export function getFinancialContentTypeLabel(contentType: FinancialContentType) {
  return contentTypeLabels[contentType];
}
