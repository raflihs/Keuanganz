import { TelegramSettings } from "@/components/telegram-settings";

export default function TelegramPage() {
  return <div className="space-y-6"><div><p className="mb-1 text-sm text-slate-500">Finora / Telegram</p><h1 className="text-2xl font-semibold">Bot Telegram</h1><p className="mt-1 text-sm text-slate-400">Hubungkan akun dengan aman dan kelola bot keuangan Anda.</p></div><TelegramSettings/><section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Daftar perintah</h2><div className="mt-4 grid gap-2 text-sm text-slate-400 sm:grid-cols-2">{["/tutorial", "/saldo", "/hariini", "/mingguini", "/bulanini", "/budget", "/target", "/transaksi", "/cari kata kunci", "/catat", "/batal", "/pengaturan", "/help"].map((item) => <p key={item}><code className="text-emerald-300">{item}</code></p>)}</div></section></div>;
}
