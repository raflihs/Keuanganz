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
6. Coba `/saldo`, lalu kirim `Pengeluaran 25000` atau `Pemasukan 500000`. Jika kategori atau rekening tidak disebut, bot akan menampilkan tombol pilihan berdasarkan kategori dan rekening aktif di akun Anda. Anda juga dapat menyertakan nama kategori/rekening, misalnya `Pengeluaran 25000 Makanan Tunai makan siang`. Bot meminta konfirmasi sebelum mencatat transaksi.

Untuk ringkasan otomatis pemasukan dan pengeluaran hari itu pada pukul 20.00 WIB, aktifkan **Ringkasan pemasukan dan pengeluaran harian (20.00 WIB)** di situs melalui Pengaturan → Preferensi notifikasi. Jadwal Vercel Cron untuk notifikasi berada pada pukul 13.00 UTC (20.00 WIB).

Bot hanya dapat membaca data keuangan setelah ID pengguna Telegram ditautkan. Transaksi dengan bahasa alami harus dikonfirmasi sebelum dicatat. ID pembaruan Telegram dan kunci idempotensi transaksi mencegah pencatatan ganda.

Migration Supabase memasang pembatas laju webhook berbasis basis data. Webhook menolak permintaan tanpa header `X-Telegram-Bot-Api-Secret-Token` dari Telegram.

## Deployment

1. Impor repositori ke Vercel dan atur variabel yang tercantum di `.env.example` (jangan pernah mengekspos kunci service-role atau rahasia bot ke browser).
2. Terapkan migration ke proyek Supabase produksi dan tambahkan URL callback autentikasi produksi.
3. Atur `CRON_SECRET` di Vercel, lalu deploy ulang. `vercel.json` menjadwalkan transaksi berulang setiap hari pukul 01.00 UTC serta pengingat, tagihan, dan ringkasan Telegram pukul 13.00 UTC (20.00 WIB). Ringkasan harian dikirim untuk pengguna yang mengaktifkan preferensi tersebut di Pengaturan → Notifikasi.
4. Daftarkan atau perbarui webhook Telegram agar menggunakan URL deployment dan rahasia yang telah diatur.
5. Aktifkan Supabase Realtime untuk `transactions` (migration menambahkannya ke `supabase_realtime`).

## Validasi

- `npm test` menjalankan pengujian terarah untuk logika keuangan dan input Telegram.
- `npm run typecheck` memeriksa tipe TypeScript.
- `npm run lint` menjalankan ESLint.
- `npm run build` membuat build produksi.

## Fitur yang tersedia

Aplikasi mencakup autentikasi, pengelolaan rekening dan kategori, CRUD/pembatalan transaksi, saldo dan transfer, anggaran bulanan dengan peringatan 80%/100%, target tabungan dan riwayat setoran, laporan keuangan dengan ekspor CSV/XLSX/PDF, jadwal transaksi berulang, tampilan kalender, preferensi profil/notifikasi, serta perintah dan konfirmasi transaksi Telegram untuk akun tertaut.

Pemulihan akun menggunakan email Supabase Auth. Pembuatan transaksi terjadwal dan pengiriman pengingat, ringkasan harian, serta pemberitahuan tagihan melalui Telegram memerlukan endpoint Vercel Cron dan `CRON_SECRET`. Pengiriman Telegram otomatis juga memerlukan `TELEGRAM_BOT_TOKEN` dan akun yang telah ditautkan.
