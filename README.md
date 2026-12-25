# Finora — Pengelola Keuangan Pribadi

Finora adalah aplikasi Next.js App Router untuk mengelola keuangan pribadi. Aplikasi menggunakan Supabase Auth dan PostgreSQL dengan isolasi data per pengguna, route API server untuk perubahan data, serta webhook Telegram untuk perintah dan konfirmasi transaksi dari akun yang telah ditautkan.

## Arsitektur

- `src/app/(workspace)` berisi halaman keuangan yang memerlukan autentikasi.
- `src/app/api` berisi route API terautentikasi, webhook Telegram, dan endpoint transaksi berulang terjadwal.
- `src/lib/supabase` menyediakan klien browser, server yang terhubung ke cookie, dan klien service-role khusus server.
- `src/lib/finance.ts` berisi format Rupiah, rentang periode (Asia/Jakarta), dan perhitungan keuangan.
- `supabase/migrations` berisi skema PostgreSQL, trigger, indeks, kebijakan RLS, dan fungsi pembatas laju Telegram.
- Data rekening, transaksi, anggaran, kategori, target tabungan, dan pengaturan setiap pengguna dilindungi RLS. Kunci service-role hanya boleh dibaca oleh modul server dan tidak boleh menggunakan awalan `NEXT_PUBLIC_`.

## Persiapan lokal

1. Pasang Node.js 20.9 atau yang lebih baru dan npm.
2. Pasang dependensi: `npm install`.
3. Buat proyek Supabase dan salin `.env.example` menjadi `.env.local`.
4. Isi `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` dari pengaturan proyek Supabase. Deployment yang sudah berjalan masih dapat menggunakan `NEXT_PUBLIC_SUPABASE_ANON_KEY` versi lama selama proses migrasi.
5. Terapkan semua berkas SQL di `supabase/migrations` sesuai urutan nama berkas melalui Supabase SQL Editor (atau Supabase CLI).
6. Di Supabase Auth, atur URL situs dan URL pengalihan untuk `http://localhost:3000/auth/callback` serta domain deployment.
7. Jalankan aplikasi dengan `npm run dev`, lalu daftarkan pengguna, buat rekening, dan tambahkan transaksi.

Tanpa variabel lingkungan Supabase, dasbor menampilkan pemberitahuan konfigurasi dan tidak mengarang data keuangan.

Asisten Gemini memerlukan `GEMINI_API_KEY` dari Google AI Studio. Simpan hanya sebagai rahasia server di `.env.local` dan Vercel Environment Variables—jangan gunakan awalan `NEXT_PUBLIC_` atau commit nilainya. Model default `GEMINI_MODEL` adalah `gemini-3.5-flash-lite` dan dapat diubah ke model `generateContent` yang tersedia untuk project/key Anda. Asisten mengirim pertanyaan, angka finansial agregat, serta nama kategori dan target tabungan ke Gemini; ID akun/pengguna serta deskripsi dan catatan transaksi mentah tidak dikirim. Fitur membatasi setiap akun hingga 10 pertanyaan per jam melalui database.

## Penyiapan bot Telegram

1. Di Telegram, buka **@BotFather**, kirim `/newbot`, ikuti petunjuk nama dan username, lalu salin token bot. Simpan token sebagai `TELEGRAM_BOT_TOKEN` di `.env.local` dan di variabel lingkungan Vercel. Jangan kirim token ke chat atau commit ke repositori.
2. Buat rahasia webhook acak 32 byte di PowerShell:

   ```powershell
   $bytes = New-Object byte[] 32
   $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
   $rng.GetBytes($bytes)
   [BitConverter]::ToString($bytes).Replace("-", "").ToLowerInvariant()
   ```

   Simpan hasilnya sebagai `TELEGRAM_WEBHOOK_SECRET` di `.env.local` dan di variabel lingkungan Vercel. Jangan gunakan nilai yang sama dengan token bot.
3. Deploy aplikasi ke Vercel agar memiliki URL HTTPS publik, misalnya `https://finora-anda.vercel.app`. Atur `NEXT_PUBLIC_APP_URL` ke URL tersebut, lalu tambahkan `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, serta variabel Supabase yang dibutuhkan ke Vercel. Deploy ulang setelah mengubah variabel. `http://localhost:3000` tidak dapat dijangkau oleh Telegram.
4. Setelah deployment berhasil, jalankan perintah berikut dari folder proyek di PowerShell. Perintah membaca rahasia dari `.env.local`; jangan membagikan isi file atau keluaran yang memuat token:

   ```powershell
   $envValues = @{}
   Get-Content .env.local | ForEach-Object {
     if ($_ -match '^\s*([^#=\s]+)\s*=\s*(.*)\s*$') {
       $envValues[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
     }
   }
   $botToken = $envValues['TELEGRAM_BOT_TOKEN']
   $secret = $envValues['TELEGRAM_WEBHOOK_SECRET']
   $appUrl = $envValues['NEXT_PUBLIC_APP_URL']
   if (-not $botToken -or -not $secret -or -not $appUrl) {
     throw 'Isi token bot, rahasia webhook, dan URL HTTPS publik di .env.local terlebih dahulu.'
   }
   $appUrl = $appUrl.TrimEnd('/')
   if ($appUrl -notmatch '^https://') { throw 'NEXT_PUBLIC_APP_URL harus berupa URL HTTPS publik.' }
   $result = Invoke-RestMethod -Method Post `
     -Uri "https://api.telegram.org/bot$botToken/setWebhook" `
     -Body @{ url = "$appUrl/api/telegram/webhook"; secret_token = $secret }
   if (-not $result.ok) { throw 'Telegram menolak pengaturan webhook.' }
   $info = Invoke-RestMethod -Method Get `
     -Uri "https://api.telegram.org/bot$botToken/getWebhookInfo"
   if (-not $info.ok -or $info.result.url -ne "$appUrl/api/telegram/webhook") {
     throw 'Webhook belum aktif pada URL aplikasi yang diharapkan.'
   }
   Write-Output "Webhook aktif: $($info.result.url)"
   ```

   Jika mengganti domain atau rahasia, perbarui variabel Vercel, deploy ulang, lalu jalankan perintah webhook tersebut kembali.
5. Di situs, buka Pengaturan → Telegram lalu buat kode penghubung sekali pakai. Mulai chat pribadi dengan bot dan kirim `/hubungkan KODE` dalam 10 menit. Pastikan balasan bot menyatakan akun berhasil dihubungkan.
6. Coba `/saldo`, lalu kirim `Pengeluaran 25000` atau `Pemasukan 500000`. Jika kategori atau rekening tidak disebut, bot akan menampilkan tombol pilihan berdasarkan kategori dan rekening aktif di akun Anda. Anda juga dapat menyertakan nama kategori/rekening, misalnya `Pengeluaran 25000 Makanan Tunai makan siang`. Saat konfirmasi, pilih **Tambah nota (opsional)** lalu kirim foto; Anda juga dapat mengirim foto dengan caption transaksi atau langsung sebelum menekan Simpan. Batas ukuran foto 4 MB.
7. Untuk memakai bot di grup, tambahkan bot ke grup setelah akun ditautkan lewat chat pribadi. Jalankan `/help` atau `/wisdom@NamaBot` untuk memanggilnya. Di grup bot hanya membagikan konten umum (`/wisdom`, `/wisdomnext`, `/tip`, `/challenge`) dan panduan; saldo, transaksi, anggaran, target, favorit, serta pengaturan tetap hanya tersedia di chat pribadi.

Untuk pengingat harian, aktifkan **Pengingat pencatatan harian** di Pengaturan → Preferensi notifikasi; pesan pukul 20.00 WIB akan menyertakan ringkasan dan daftar transaksi yang tercatat hari itu (hingga 10 transaksi terbaru). Jika belum ada transaksi, bot mengingatkan bahwa catatan hari ini masih kosong. Untuk ringkasan total pemasukan/pengeluaran terpisah, aktifkan **Ringkasan pemasukan dan pengeluaran harian (20.00 WIB)**. Jadwal Vercel Cron untuk notifikasi berada pada pukul 13.00 UTC (20.00 WIB).

Bagian **Pengaturan → Log Sistem dan Aktivitas** memiliki dua tab. **Log Sistem** menampilkan status command `/...` Telegram (termasuk channel dan durasi), kegagalan pemrosesan, serta riwayat pengingat dengan jumlah transaksi dan totalnya. Untuk privasi, argumen command dan isi pesan tidak disimpan. **Log Aktivitas** menampilkan pembuatan, perubahan, dan penghapusan data dengan detail sebelum/sesudah. Terapkan migration `supabase/migrations/202612170001_daily_reminder_logs.sql` dan `supabase/migrations/202612170002_system_event_logs.sql`; log hanya dapat dibaca pemilik akun.

Bot hanya dapat membaca data keuangan setelah ID pengguna Telegram ditautkan. Transaksi dengan bahasa alami harus dikonfirmasi sebelum dicatat. ID pembaruan Telegram dan kunci idempotensi transaksi mencegah pencatatan ganda.

Migration Supabase memasang pembatas laju webhook berbasis basis data. Webhook menolak permintaan tanpa header `X-Telegram-Bot-Api-Secret-Token` dari Telegram.

Jika bot membalas command seperti `/wisdom` dengan pesan bahwa nominal transaksi tidak ditemukan, periksa bahwa deployment production Vercel sudah memakai commit terbaru dan `getWebhookInfo` menunjukkan URL deployment tersebut tepat ke `/api/telegram/webhook`. Jalankan ulang langkah pendaftaran webhook di atas jika URL masih menunjuk ke deployment/domain lama. Command tetap dapat diketik langsung; menu command grup disinkronkan oleh Cron konten harian.

## Deployment

1. Impor repositori ke Vercel dan atur variabel yang tercantum di `.env.example` (jangan pernah mengekspos kunci service-role atau rahasia bot ke browser).
2. Terapkan migration ke proyek Supabase produksi dan tambahkan URL callback autentikasi produksi.
3. Untuk Finora Admin Dashboard, terapkan `supabase/migrations/202612250001_admin_monitoring.sql`, lalu atur `FINORA_ADMIN_USER_IDS` dengan daftar UUID Supabase Auth yang boleh membuka `/admin`. Variabel ini opsional untuk bootstrap server-side; role permanen tetap dikelola melalui tabel `public.admin_roles`. Gunakan role `super_admin`, `admin`, atau `viewer` sesuai prinsip least privilege.
4. Atur `CRON_SECRET` di Vercel, lalu deploy ulang. `vercel.json` menjadwalkan transaksi berulang setiap hari pukul 01.00 UTC, pengingat/tagihan/ringkasan malam pukul 13.00 UTC, pembuatan konten pukul 17.00 UTC (00.00 WIB), snapshot admin pukul 18.00 UTC, dan pemeriksaan jadwal notifikasi (satu per jam UTC). Setiap Cron hanya berjalan sekali sehari atau berulang sesuai jadwal agar kompatibel dengan paket Vercel Hobby. Ringkasan harian dikirim untuk pengguna yang mengaktifkan preferensinya di Pengaturan → Notifikasi.
4. Daftarkan atau perbarui webhook Telegram agar menggunakan URL deployment dan rahasia yang telah diatur.
5. Aktifkan Supabase Realtime untuk `transactions` (migration menambahkannya ke `supabase_realtime`).

## Validasi

- `npm test` menjalankan pengujian terarah untuk logika keuangan dan input Telegram.
- `npm run typecheck` memeriksa tipe TypeScript.
- `npm run lint` menjalankan ESLint.
- `npm run build` membuat build produksi.

## Fitur website

### Penggunaan di ponsel

- Finora dapat dipasang sebagai Progressive Web App (PWA) dari browser ponsel. Setelah masuk, gunakan tombol **Pasang aplikasi**; di iPhone/iPad, ikuti petunjuk Safari untuk membagikan halaman lalu memilih **Tambahkan ke Layar Utama**.
- Navigasi bawah menyediakan akses cepat ke Beranda, Transaksi, Dana, dan Laporan. Menu hamburger tetap menyediakan seluruh halaman lainnya.
- Tampilan menyesuaikan area aman layar/notch dan ukuran sentuh. PWA memerlukan koneksi internet; data keuangan tidak disalin ke cache offline perangkat.

### Akun dan dasbor

- Daftar, masuk, keluar, serta pemulihan kata sandi melalui Supabase Auth.
- Dasbor menampilkan saldo seluruh rekening, total pemasukan dan pengeluaran berdasarkan periode, total tabungan, serta rasio tabungan.
- Grafik arus kas enam bulan terakhir, transaksi terbaru, ringkasan anggaran, dan progres target tabungan.
- Filter periode dasbor: hari ini, 7 hari terakhir, bulan ini, bulan lalu, dan tahun ini.

### Manajemen dana

- Catat dana titipan, operasional, perjalanan, kegiatan, bantuan, atau dana bertujuan lain beserta sumber, rekening penerima, tanggal, tujuan, catatan, dan bukti opsional.
- Dana tidak dihitung sebagai pendapatan pribadi secara default. Jika pengguna secara eksplisit menandainya sebagai pendapatan, dana dan transaksi pemasukan dibuat secara atomik dan saldo rekening tidak dihitung ganda.
- Bagi dana menjadi alokasi sekali bayar atau berulang (harian, mingguan, bulanan, tahunan, atau interval custom). Server memvalidasi seluruh jadwal dan mencegah alokasi melampaui dana yang belum dialokasikan.
- Setiap pembayaran meminta konfirmasi dan mencatat rekening sumber, nominal aktual, tanggal, metode, catatan, serta bukti opsional. RPC database membuat transaksi pengeluaran dan catatan pembayaran secara atomik; jadwal yang sama tidak dapat membuat transaksi ganda.
- Batalkan jadwal, kembalikan sisa dana, atau tandai pengelolaan selesai. Sisa yang tidak digunakan tetap berada di rekening dan tidak otomatis menjadi pendapatan.
- Dashboard menampilkan dana diterima, alokasi, pembayaran, kewajiban, sisa, progres, pengembalian, aktivitas, serta ekspor CSV, Excel, dan PDF. Riwayat dapat difilter berdasarkan sumber, status, jenis, periode penerimaan, penerima, dan kategori.
- Pengingat Telegram memberi tahu pembayaran besok, jatuh tempo, terlambat, penyelesaian seluruh jadwal, serta sisa dana di bawah 10%. Aktifkan **Pengingat pembayaran dana (Telegram)** di Pengaturan → Notifikasi; akun Telegram harus sudah terhubung dan cron notifikasi aktif.
- Terapkan `supabase/migrations/202612200001_fund_allocation_manager.sql` ke Supabase sebelum memakai fitur, termasuk pada deployment produksi.

### Transaksi dan rekening

- Tambah, ubah, dan hapus transaksi pemasukan, pengeluaran, atau transfer.
- Transaksi yang dihapus dapat dilihat dan dipulihkan dari halaman Transaksi.
- Form transaksi mendukung nominal Rupiah, kategori, rekening, tanggal, metode pembayaran, keterangan, catatan, dan tag.
- Foto nota opsional dapat diunggah untuk pemasukan atau pengeluaran melalui form transaksi website, dan dibuka lewat tautan nota pada daftar transaksi. Telegram menerima foto dengan caption berisi transaksi atau foto terpisah saat transaksi menunggu konfirmasi. Foto disimpan di bucket Supabase privat, hanya dapat diakses pemilik transaksi, dengan format JPEG/PNG/WebP dan batas 4 MB.
- Cari berdasarkan keterangan, filter menurut jenis transaksi/rekening/kategori/rentang tanggal, urutkan terbaru atau terlama, dan jelajahi hasil dengan pagination.
- Saat pencatatan baru, aplikasi meminta konfirmasi jika menemukan transaksi dengan jenis, nominal, rekening, kategori, dan waktu yang mirip.
- Transfer antar rekening dicatat sebagai transfer, bukan pemasukan atau pengeluaran.
- Kelola rekening tunai, bank, dompet digital, atau jenis khusus. Setiap rekening menyimpan saldo awal dan menampilkan saldo terkini; rekening yang sudah memiliki transaksi tidak dapat dihapus.
- Kelola kategori pemasukan dan pengeluaran bawaan serta kategori khusus. Kategori bawaan tidak dapat diubah atau dihapus.

### Anggaran dan target tabungan

- Buat anggaran untuk seluruh pengeluaran atau kategori tertentu, dengan nominal batas serta tanggal mulai dan akhir.
- Pantau nominal terpakai, sisa batas, dan progres anggaran; tampilan menandai penggunaan 80% dan batas 100%.
- Buat target tabungan dengan nominal dan tenggat opsional, catat setoran, serta pantau progres dan setoran terbaru.

### Laporan dan kalender

- Lihat laporan untuk hari ini, minggu ini, bulan ini, bulan lalu, tahun ini, atau rentang tanggal pilihan.
- Analisis total pemasukan, pengeluaran, dan arus kas; grafik harian, rincian pemasukan/pengeluaran per kategori, serta perbandingan dengan bulan kalender sebelumnya.
- Unduh data laporan sebagai CSV, Excel, atau PDF.
- Kalender keuangan menampilkan pemasukan dan pengeluaran per hari serta daftar transaksi bulanan.
- Dasbor menyediakan heatmap pengeluaran setahun, diagram aliran saldo awal/pemasukan ke kategori pengeluaran dan saldo akhir, timeline transaksi penting serta kontribusi target, perbandingan anggaran aktual, dan leaderboard pengeluaran 30 hari. Widget dapat diseret untuk mengubah urutan dan tersimpan per akun.
- **Purchase Decision Assistant:** simulasikan harga barang terhadap saldo seluruh rekening, rata-rata arus kas 90 hari, dan target tabungan aktif. Tampilkan saldo setelah membeli sekarang/dalam 30 hari serta waktu pemulihan saat arus kas rata-rata positif. Tidak membuat transaksi atau mengubah target; analisis Gemini opsional dan menggunakan batas AI per jam.
- **Kategorisasi transaksi otomatis:** memberi saran untuk merchant umum, aturan kustom milik pengguna, dan riwayat kategori yang konsisten. Perubahan kategori transaksi yang dikoreksi dipelajari sebagai aturan merchant. Saran selalu dapat diubah sebelum transaksi disimpan.
- **Monthly Financial Wrapped:** ringkasan tersimpan berisi pemasukan, pengeluaran, kategori terbesar, hari pengeluaran terendah, jumlah transaksi, rasio tabungan, perbandingan bulan lalu, progres target, dan badge berbasis data. Cron menyiapkan ringkasan bulan sebelumnya pada tanggal 1; Gemini dapat diminta secara manual untuk pesan motivasi. Gambar PNG dapat dibagikan lewat menu berbagi perangkat (pilih Telegram) atau diunduh lalu dilampirkan ke Telegram.

### Transaksi berulang

- Jadwalkan pemasukan atau pengeluaran berulang secara mingguan, bulanan, atau tahunan.
- Aktifkan atau jeda jadwal; transaksi yang jatuh tempo dibuat otomatis oleh endpoint Vercel Cron harian.

### Pengaturan dan integrasi Telegram

- Atur nama profil, mata uang, zona waktu, dan tampilan gelap/terang.
- Atur preferensi notifikasi, termasuk ambang pengeluaran besar, peringatan anggaran, pengingat pencatatan harian, ringkasan harian, tagihan, target tabungan, dan deteksi anomali.
- Daily Financial Wisdom, tips harian, ringkasan keuangan harian, dan refleksi mingguan aktif secara default untuk akun yang ada maupun akun baru; masing-masing dapat dimatikan dan dijadwalkan dari Pengaturan.
- Hubungkan atau putuskan akun Telegram dari halaman Pengaturan → Telegram.
- Bot untuk akun tertaut menyediakan `/tutorial`, `/saldo`, `/hariini`, `/aktivitas`, `/mingguini`, `/bulanini`, `/budget`, `/target`, `/transaksi`, `/cari`, `/catat`, `/batal`, `/pengaturan`, `/dana`, `/dana_baru`, `/alokasi`, `/jadwal_dana`, `/riwayat_dana`, `/sisa_dana`, dan `/help`.
- `/dana_baru` menerima rangkuman dana beserta alokasi dalam bahasa Indonesia, menampilkan perhitungan untuk dikonfirmasi sebelum menyimpan, dan mendukung bukti penerimaan opsional.
- `/aktivitas` mengirim ringkasan pemasukan/pengeluaran hari ini dan daftar transaksi hari ini.
- `/hariini` menampilkan pemasukan/pengeluaran hari ini beserta detail transaksi terbaru: waktu WIB, nominal, deskripsi, kategori, rekening, dan rekening tujuan transfer. Daftar dibatasi 20 baris agar muat di Telegram.
- Di grup, bot menanggapi `/help`, `/tutorial`, `/wisdom`, `/wisdomnext`, `/tip`, dan `/challenge`; akun harus ditautkan lewat chat pribadi. Pesan biasa dan command keuangan pribadi tidak dijalankan di grup untuk menjaga privasi.
- Catat transaksi melalui pesan bahasa Indonesia. Jika kategori atau rekening tidak disebutkan, bot menawarkan pilihan aktif dari akun; transaksi menunggu konfirmasi sebelum disimpan. Transaksi yang mirip meminta konfirmasi tambahan.
- Setelah pencatatan, tombol Telegram dapat mengurungkan transaksi. Anomali dapat diabaikan atau ditandai telah ditinjau dari website maupun Telegram.
- Aktifkan preferensi ringkasan harian untuk menerima pemasukan dan pengeluaran hari itu setiap pukul 20.00 WIB.

Data keuangan per pengguna dilindungi dengan Supabase Row Level Security dan diproses melalui route API server. Aplikasi tidak mengisi dasbor dengan data contoh ketika konfigurasi Supabase belum tersedia.

### Wawasan dan analitik lanjutan

- **Proyeksi keuangan:** proyeksi saldo 7, 30, 60, dan 90 hari memakai arus kas harian historis 90 hari serta jadwal transaksi berulang aktif. Batas estimasi menunjukkan ±1 simpangan baku historis; bila tidak ada histori, rentang ketidakpastian ditandai tidak tersedia. Estimasi tidak mengubah transaksi.
- **Skor kesehatan keuangan:** skor 0–100 merinci rasio tabungan, pemakaian anggaran, stabilitas arus kas, dan kecukupan target dana darurat. Bobot metrik yang tidak tersedia dikeluarkan lalu bobot sisanya dinormalisasi. Rasio utang belum tersedia karena aplikasi belum menyimpan saldo kewajiban.
- **Deteksi anomali:** transaksi baru dapat ditandai sebagai kemungkinan duplikat, pengeluaran tidak biasa, atau lonjakan kategori berdasarkan histori pengguna. Anomali tersimpan dan bisa diabaikan atau ditandai ditinjau; notifikasinya dapat dikirim melalui Telegram.
- **Simulasi skenario:** uji perubahan pemasukan, pengurangan pengeluaran, pembelian satu kali, dan alokasi tabungan untuk proyeksi 30/60/90 hari. Hasil hanya simulasi dan tidak menulis transaksi atau saldo.
- **Asisten keuangan Gemini:** menjawab pertanyaan bahasa Indonesia berdasarkan saldo, tren enam bulan, kategori pengeluaran, anggaran, target tabungan, proyeksi, dan skor kesehatan aktual. Untuk pertanyaan perencanaan, asisten memberikan perhitungan, contoh alokasi, dan langkah konkret; jawaban yang terlalu singkat diminta untuk diperluas. Pertanyaan dan jawaban disimpan sebagai riwayat akun, dilindungi RLS, dan dapat dibuka kembali di halaman Wawasan. Pertanyaan, data agregat, serta label kategori/target dikirim ke Google Gemini; deskripsi/catatan transaksi mentah, ID rekening, dan ID pengguna tidak dikirim. Jawaban dapat keliru—verifikasi angka penting pada laporan aplikasi. Perlu `GEMINI_API_KEY`, autentikasi pengguna, migration fitur lanjutan, dan batas 10 pertanyaan per jam per akun.
- **Aturan otomatis:** alokasikan persentase pemasukan kategori tertentu ke target tabungan atau kirim peringatan ketika saldo rekening turun di bawah batas. Alokasi target bersifat pencatatan virtual, bukan transfer uang bank. Peringatan anggaran dan pembuatan transaksi berulang tetap berjalan lewat mekanisme yang sudah ada.
- **Jejak audit:** audit menyimpan perubahan transaksi, rekening, kategori, anggaran, target, transaksi berulang, tagihan, profil, preferensi, dan aturan otomatis. Penghapusan transaksi adalah penghapusan lunak dan transaksi dapat dipulihkan.
- Analitik menampilkan tren pemasukan/pengeluaran dan rasio tabungan per bulan, stabilitas arus kas, serta kategori pengeluaran terbesar. Tren kekayaan bersih dan rasio utang belum tersedia karena liabilitas belum dicatat.

Fitur berikut belum tersedia: Telegram Mini App, input suara/voice note, OCR struk, MFA/2FA di aplikasi, dan akses keuangan bersama berbasis peran.

## Fitur yang memerlukan konfigurasi deployment

- Pemulihan akun memerlukan konfigurasi email Supabase Auth.
- Pembuatan transaksi berulang, pengingat Telegram, pemberitahuan tagihan, dan ringkasan pukul 20.00 WIB memerlukan Vercel Cron serta `CRON_SECRET`. Pastikan cron notifikasi aktif pada pukul 13.00 UTC (20.00 WIB).
- Peringatan saldo rendah dari aturan otomatis memakai cron notifikasi pukul 20.00 WIB; aturan pemasukan-ke-target diproses oleh trigger database setiap transaksi pemasukan baru.
- Sebelum memakai wawasan lanjutan, anomali, audit trail, dan aturan otomatis, terapkan migration `supabase/migrations/202612130001_advanced_financial_features.sql` ke Supabase. Untuk menyimpan riwayat Tanya Jawab Gemini, terapkan juga `supabase/migrations/202612130002_gemini_assistant_history.sql`.
- Untuk asisten Gemini, buat kunci API di Google AI Studio, simpan sebagai `GEMINI_API_KEY` pada `.env.local` dan Vercel Environment Variables, lalu deploy ulang. Jika `GEMINI_MODEL` pernah diatur secara manual di Vercel, set ke model yang tersedia (default `gemini-3.5-flash-lite`) atau hapus agar default dipakai. Pastikan Gemini API aktif, key memiliki akses ke model yang dipilih, dan periksa kuota/billing bila ditolak. Jika kunci pernah dibagikan atau terekspos, cabut dan buat kunci baru sebelum digunakan.
- Pengiriman pesan otomatis dan penggunaan bot memerlukan `TELEGRAM_BOT_TOKEN`, webhook yang terpasang, serta akun Telegram yang telah ditautkan.
- Daily Financial Wisdom menampilkan kata bijak keuangan harian di dasbor; tombol rotasi mengambil konten tersimpan, sedangkan favorit dan riwayat tayangan disimpan per pengguna. Bot menyediakan `/wisdom`, `/wisdomnext`, `/tip`, `/challenge`, dan `/favoritewisdom` dengan tombol inline untuk favorit, rotasi, tips, serta berbagi. Daftar perintah menu Telegram disinkronkan otomatis oleh Cron harian.
- Preferensi untuk Purchase Decision Assistant, kategorisasi otomatis, masing-masing visualisasi, Monthly Wrapped, dan pengaturan dashboard dapat diubah melalui Pengaturan → Fitur. Data aturan, urutan widget, dan Monthly Wrapped diisolasi menggunakan RLS.
- Sebelum memakai Daily Financial Wisdom, terapkan migration `supabase/migrations/202612140001_daily_financial_wisdom.sql`. Gemini menghasilkan konten terstruktur sekali per tipe per tanggal melalui route server; konten divalidasi dan memakai fallback asli saat Gemini tidak tersedia. `GEMINI_API_KEY` tidak pernah dikirim ke browser.
- Terapkan juga migration `supabase/migrations/202612190001_transaction_receipts_and_notification_defaults.sql` untuk menyiapkan penyimpanan foto nota privat dan mengaktifkan empat preferensi konten Telegram secara default.
- Terapkan migration `supabase/migrations/202612190002_telegram_receipt_confirmation.sql` untuk menyimpan status saat bot menunggu foto nota dari tombol konfirmasi transaksi.
- Jadwal Vercel Cron membuat konten sekitar pukul 00.00 WIB, menyiapkan Monthly Wrapped bulan sebelumnya sekitar pukul 01.00 WIB pada tanggal 1, dan memeriksa jadwal notifikasi tiap jam memakai 24 Cron harian, sehingga tidak memerlukan paket Pro. Pengguna dapat mengatur jenis notifikasi, jam (jam penuh), dan zona waktu (Asia/Jakarta, Asia/Makassar, Asia/Jayapura, atau UTC) di Pengaturan. Paket Hobby memiliki ketepatan jadwal hingga ±59 menit; pesan dapat datang kapan saja dalam jam yang dipilih. Konfigurasi memakai 28 dari batas 100 Cron Hobby. Pastikan `CRON_SECRET` tersedia dan Telegram sudah ditautkan untuk menerima pesan.
- Terapkan migration `supabase/migrations/202612140002_purchase_wrapped_features.sql` untuk preferensi fitur, aturan kategori per pengguna, urutan dashboard, dan penyimpanan Monthly Wrapped. Gambar share Telegram memerlukan browser/perangkat dengan Web Share API untuk memilih Telegram secara langsung; jika tidak tersedia, unduh PNG dan lampirkan secara manual.
