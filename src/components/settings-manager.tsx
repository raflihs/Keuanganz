"use client";

import { useEffect, useState } from "react";
import { TelegramSettings } from "@/components/telegram-settings";
import { FeatureSettings } from "@/components/feature-settings";
import { SystemActivityLogs } from "@/components/system-activity-logs";
import { Bell, Save } from "lucide-react";

type FormData = {
  profile: { full_name: string; currency: string; timezone: string; appearance: string; payday_day: number };
  notifications: Record<string, boolean | number | string>;
};
const toggles = [
  ["transaction_recorded", "Konfirmasi pencatatan transaksi"],
  ["budget_alerts", "Peringatan batas anggaran"],
  ["large_expense_alerts", "Peringatan pengeluaran besar"],
  ["daily_reminder", "Pengingat pencatatan harian"],
  ["nightly_summary", "Ringkasan pemasukan dan pengeluaran harian (20.00 WIB)"],
  ["bill_reminders", "Pengingat tagihan"],
  ["fund_payment_reminders", "Pengingat jadwal Manajemen Dana melalui Telegram"],
  ["goal_reached", "Target tabungan tercapai"],
  ["anomaly_alerts", "Peringatan transaksi tidak biasa"],
  ["daily_wisdom_enabled", "Kirim Daily Financial Wisdom melalui Telegram"],
  ["daily_tip_enabled", "Kirim tips keuangan melalui Telegram"],
  ["daily_checkin_enabled", "Kirim ringkasan keuangan harian"],
  ["weekly_reflection_enabled", "Kirim refleksi keuangan mingguan"],
] as const;
const scheduleTimes = [
  ["daily_wisdom_time", "Jam kirim Daily Financial Wisdom", "07:00"],
  ["daily_tip_time", "Jam kirim tips keuangan", "08:00"],
  ["daily_checkin_time", "Jam kirim ringkasan harian", "20:00"],
  ["weekly_reflection_time", "Jam kirim refleksi hari Minggu", "19:00"],
] as const;
const input = "mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-2.5 text-sm outline-none focus:border-emerald-400/50";

export function SettingsManager() {
  const [data, setData] = useState<FormData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  function updateAppearance(appearance: string) {
    setData((current) => current ? { ...current, profile: { ...current.profile, appearance } } : current);
    document.documentElement.dataset.theme = appearance === "system" ? "dark" : appearance;
  }
  useEffect(() => {
    fetch("/api/settings").then(async (response) => {
      const value = await response.json();
      if (!response.ok) throw new Error(value.error ?? "Pengaturan tidak dapat dimuat.");
      const profile = {
        full_name: value.profile?.full_name ?? "",
        currency: value.profile?.currency ?? "IDR",
        timezone: value.profile?.timezone ?? "Asia/Jakarta",
        appearance: value.profile?.appearance ?? "dark",
        payday_day: Number(value.profile?.payday_day ?? 1),
      };
      document.documentElement.dataset.theme = profile.appearance === "system" ? "dark" : profile.appearance;
      const notifications = {
        large_expense_threshold: 1000000,
        daily_wisdom_enabled: true,
        daily_wisdom_time: "07:00",
        daily_tip_enabled: true,
        daily_tip_time: "08:00",
        daily_checkin_enabled: true,
        daily_checkin_time: "20:00",
        weekly_reflection_enabled: true,
        weekly_reflection_time: "19:00",
        timezone: "Asia/Jakarta",
        ...(value.notifications ?? {}),
      } as Record<string, boolean | number | string>;
      for (const [key, , defaultTime] of scheduleTimes) {
        notifications[key] = String(notifications[key] ?? defaultTime).slice(0, 5);
      }
      setData({ profile, notifications: {
        ...notifications,
      } });
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Pengaturan tidak dapat dimuat."));
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!data) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { timezone: notificationTimezone, ...notificationFields } = data.notifications;
      const response = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data.profile, ...notificationFields, notification_timezone: notificationTimezone }) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Pengaturan tidak dapat disimpan."); return; }
      setNotice("Pengaturan berhasil disimpan.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Pengaturan tidak dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p className="text-sm text-slate-400">{error || "Memuat pengaturan…"}</p>;

  return <div className="space-y-6">
    <div><p className="mb-1 text-sm text-slate-500">Finora / Pengaturan</p><h1 className="text-2xl font-semibold">Pengaturan</h1><p className="mt-1 text-sm text-slate-400">Atur akun dan notifikasi sesuai kebutuhan Anda.</p></div>
    {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    <form onSubmit={save} className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"><h2 className="font-medium">Profil dan preferensi</h2><div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm text-slate-300">Nama lengkap<input value={data.profile.full_name} onChange={(event) => setData({ ...data, profile: { ...data.profile, full_name: event.target.value } })} className={input}/></label>
        <label className="text-sm text-slate-300">Mata uang<select value={data.profile.currency} onChange={(event) => setData({ ...data, profile: { ...data.profile, currency: event.target.value } })} className={input}><option value="IDR">Rupiah Indonesia (IDR)</option><option value="USD">Dolar AS (USD)</option><option value="SGD">Dolar Singapura (SGD)</option><option value="AUD">Dolar Australia (AUD)</option><option value="EUR">Euro (EUR)</option></select></label>
        <label className="text-sm text-slate-300">Zona waktu<select value={data.profile.timezone} onChange={(event) => setData({ ...data, profile: { ...data.profile, timezone: event.target.value } })} className={input}><option value="Asia/Jakarta">Asia/Jakarta (WIB)</option><option value="Asia/Makassar">Asia/Makassar (WITA)</option><option value="Asia/Jayapura">Asia/Jayapura (WIT)</option><option value="UTC">UTC</option></select></label>
        <label className="text-sm text-slate-300">Tanggal gajian<input type="number" min="1" max="31" step="1" required value={data.profile.payday_day} onChange={(event) => setData({ ...data, profile: { ...data.profile, payday_day: Number(event.target.value) } })} className={input}/><span className="mt-1 block text-xs text-slate-500">Ringkasan bulan berjalan dihitung sejak tanggal gajian sampai sehari sebelum gajian berikutnya. Jika tanggal tidak ada dalam suatu bulan, digunakan hari terakhir bulan tersebut.</span></label>
        <label className="text-sm text-slate-300">Tampilan<select value={data.profile.appearance} onChange={(event) => updateAppearance(event.target.value)} className={input}><option value="dark">Gelap</option><option value="light">Terang</option><option value="system">Sistem (menggunakan mode gelap)</option></select></label>
      </div></section>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"><h2 className="flex items-center gap-2 font-medium"><Bell size={16} className="text-emerald-300"/> Preferensi notifikasi</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{toggles.map(([key, label]) => <label key={key} className="flex items-center justify-between gap-4 rounded-lg border border-white/[0.05] px-3.5 py-3 text-sm text-slate-300"><span>{label}</span><input type="checkbox" checked={Boolean(data.notifications[key])} onChange={(event) => setData({ ...data, notifications: { ...data.notifications, [key]: event.target.checked } })} className="size-4 accent-emerald-400"/></label>)}
        <label className="rounded-lg border border-white/[0.05] px-3.5 py-3 text-sm text-slate-300">Ambang pengeluaran besar (IDR)<input type="number" min="1" value={Number(data.notifications.large_expense_threshold ?? 1000000)} onChange={(event) => setData({ ...data, notifications: { ...data.notifications, large_expense_threshold: Number(event.target.value) } })} className={input}/></label>
      </div></section>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"><h2 className="font-medium">Jadwal konten keuangan</h2><p className="mt-1 text-xs text-slate-500">Paket Vercel Hobby menjalankan jadwal sekali per jam dengan ketepatan hingga ±59 menit; pilih jam penuh.</p><div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm text-slate-300">Zona waktu notifikasi<select value={String(data.notifications.timezone ?? "Asia/Jakarta")} onChange={(event) => setData({ ...data, notifications: { ...data.notifications, timezone: event.target.value } })} className={input}><option value="Asia/Jakarta">Asia/Jakarta (WIB)</option><option value="Asia/Makassar">Asia/Makassar (WITA)</option><option value="Asia/Jayapura">Asia/Jayapura (WIT)</option><option value="UTC">UTC</option></select></label>
        {scheduleTimes.map(([key, label, defaultTime]) => <label key={key} className="text-sm text-slate-300">{label}<input type="time" step="3600" value={String(data.notifications[key] ?? defaultTime).slice(0, 5)} onChange={(event) => setData({ ...data, notifications: { ...data.notifications, [key]: event.target.value } })} className={input}/></label>)}
      </div></section>
      <div className="flex items-center justify-between"><p role="status" className="text-sm text-emerald-300">{notice}</p><button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300 disabled:opacity-50"><Save size={16}/>{busy ? "Menyimpan…" : "Simpan pengaturan"}</button></div>
    </form>
    <FeatureSettings/>
    <SystemActivityLogs/>
    <TelegramSettings/>
  </div>;
}
