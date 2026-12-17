"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

type ReminderLog = {
  id: number;
  reminder_date: string;
  status: "sent" | "failed" | "skipped";
  transaction_count: number;
  income_total: number | string;
  expense_total: number | string;
  transfer_count: number;
  error_message: string | null;
  delivered_at: string | null;
  created_at: string;
};

type SystemEvent = {
  id: number;
  event_type: string;
  status: "processing" | "processed" | "failed";
  command: string | null;
  channel: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
};

type ActivityEvent = {
  id: number;
  entity_type: string | null;
  entity_id: string | null;
  transaction_id: string | null;
  action: "insert" | "update" | "delete";
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
};

type LogsData = { reminders: ReminderLog[]; events: SystemEvent[]; activities: ActivityEvent[] };

function formatIDR(value: number | string) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
}

async function fetchLogs(): Promise<LogsData> {
  const [systemResponse, activityResponse] = await Promise.all([
    fetch("/api/system-logs", { cache: "no-store" }),
    fetch("/api/audit", { cache: "no-store" }),
  ]);
  const [systemData, activityData] = await Promise.all([systemResponse.json(), activityResponse.json()]);
  if (!systemResponse.ok) throw new Error(systemData.error ?? "Log sistem tidak dapat dimuat.");
  if (!activityResponse.ok) throw new Error(activityData.error ?? "Log aktivitas tidak dapat dimuat.");
  return {
    reminders: systemData.reminders ?? [],
    events: systemData.events ?? [],
    activities: activityData.events ?? [],
  };
}

function statusStyle(status: string) {
  if (status === "sent" || status === "processed") return "text-emerald-300 bg-emerald-400/10";
  if (status === "failed") return "text-rose-300 bg-rose-400/10";
  if (status === "skipped") return "text-amber-300 bg-amber-400/10";
  return "text-slate-300 bg-white/10";
}

function statusLabel(status: string) {
  if (status === "sent") return "Terkirim";
  if (status === "processed") return "Berhasil";
  if (status === "failed") return "Gagal";
  if (status === "skipped") return "Dilewati";
  if (status === "processing") return "Diproses";
  return status;
}

function activityName(event: ActivityEvent) {
  const entity = (event.entity_type ?? "data").replaceAll("_", " ");
  const action = event.action === "insert" ? "Dibuat" : event.action === "update" ? "Diperbarui" : "Dihapus";
  return `${entity} · ${action}`;
}

export function SystemActivityLogs() {
  const [logs, setLogs] = useState<LogsData>({ reminders: [], events: [], activities: [] });
  const [section, setSection] = useState<"system" | "activity">("system");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setLogs(await fetchLogs());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Log tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchLogs().then((items) => {
      if (active) setLogs(items);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Log tidak dapat dimuat.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
    <div className="flex items-start justify-between gap-4">
      <div>
        <h2 className="font-medium">Log Sistem dan Aktivitas</h2>
        <p className="mt-1 text-xs text-slate-500">Pantau command Telegram, pengingat otomatis, dan perubahan data akun.</p>
      </div>
      <button type="button" onClick={() => void loadLogs()} disabled={loading} aria-label="Muat ulang log" className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.04] disabled:opacity-50">
        <RefreshCw size={14} className={loading ? "animate-spin" : ""}/> Muat ulang
      </button>
    </div>
    <div role="tablist" aria-label="Jenis log" className="mt-5 flex gap-2 border-b border-white/[0.06]">
      <button type="button" role="tab" aria-selected={section === "system"} onClick={() => setSection("system")} className={`border-b-2 px-3 py-2 text-sm ${section === "system" ? "border-emerald-400 text-emerald-200" : "border-transparent text-slate-400"}`}>Log Sistem</button>
      <button type="button" role="tab" aria-selected={section === "activity"} onClick={() => setSection("activity")} className={`border-b-2 px-3 py-2 text-sm ${section === "activity" ? "border-emerald-400 text-emerald-200" : "border-transparent text-slate-400"}`}>Log Aktivitas</button>
    </div>
    {error && <p role="alert" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {loading && <p className="mt-4 text-sm text-slate-500">Memuat log…</p>}
    {!loading && !error && section === "system" && <div className="mt-4 space-y-6">
      <div>
        <h3 className="text-sm font-medium text-slate-200">Command Telegram dan log sistem</h3>
        <p className="mt-1 text-xs text-slate-500">Command dicatat tanpa argumen atau isi pesan pribadi.</p>
        {!logs.events.length && <p className="mt-3 rounded-lg border border-white/[0.06] p-4 text-sm text-slate-400">Belum ada log sistem.</p>}
        <div className="mt-3 space-y-2">{logs.events.map((event) => (
          <article key={event.id} className="rounded-lg border border-white/[0.06] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h4 className="text-sm font-medium text-slate-200">{event.command ?? event.event_type.replaceAll("_", " ")}</h4><p className="mt-1 text-xs text-slate-500">{formatTimestamp(event.created_at)}{event.channel ? ` · ${event.channel}` : ""}{event.completed_at ? ` · ${Math.max(0, new Date(event.completed_at).getTime() - new Date(event.created_at).getTime())} ms` : ""}</p></div>
              <span className={`rounded-full px-2.5 py-1 text-xs ${statusStyle(event.status)}`}>{statusLabel(event.status)}</span>
            </div>
            {event.error_message && <p className="mt-2 text-xs text-rose-300">{event.error_message}</p>}
          </article>
        ))}</div>
      </div>
      <div>
        <h3 className="text-sm font-medium text-slate-200">Pengingat transaksi harian</h3>
        {!logs.reminders.length && <p className="mt-3 rounded-lg border border-white/[0.06] p-4 text-sm text-slate-400">Belum ada log pengingat. Aktifkan pengingat dan tunggu Cron berjalan.</p>}
        <div className="mt-3 space-y-2">{logs.reminders.map((log) => (
          <article key={log.id} className="rounded-lg border border-white/[0.06] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium text-slate-200">{log.reminder_date}</h4><span className={`rounded-full px-2.5 py-1 text-xs ${statusStyle(log.status)}`}>{statusLabel(log.status)}</span></div>
            <p className="mt-2 text-xs text-slate-400">{log.transaction_count} transaksi · Pemasukan {formatIDR(log.income_total)} · Pengeluaran {formatIDR(log.expense_total)} · Transfer {log.transfer_count}</p>
            {log.delivered_at && <p className="mt-1 text-xs text-slate-500">Dikirim {formatTimestamp(log.delivered_at)} WIB</p>}
            {log.error_message && <p className="mt-2 text-xs text-amber-300">{log.error_message}</p>}
          </article>
        ))}</div>
      </div>
    </div>}
    {!loading && !error && section === "activity" && <div className="mt-4 space-y-2">
      {!logs.activities.length && <p className="rounded-lg border border-white/[0.06] p-4 text-sm text-slate-400">Belum ada perubahan data yang tercatat.</p>}
      {logs.activities.map((event) => <details key={event.id} className="rounded-lg border border-white/[0.06] p-4">
        <summary className="cursor-pointer list-none"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-medium capitalize text-slate-200">{activityName(event)}</h3><p className="mt-1 text-xs text-slate-500">{formatTimestamp(event.created_at)}{event.entity_id ? ` · ID ${event.entity_id}` : ""}</p></div><span className={`rounded-full px-2.5 py-1 text-xs ${statusStyle("processed")}`}>Tercatat</span></div></summary>
        <div className="mt-3 grid gap-3 md:grid-cols-2">{event.old_data && <div><p className="mb-1 text-xs font-medium text-slate-400">Sebelum</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-black/20 p-3 text-[11px] text-slate-400">{JSON.stringify(event.old_data, null, 2)}</pre></div>}{event.new_data && <div><p className="mb-1 text-xs font-medium text-slate-400">Sesudah</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-black/20 p-3 text-[11px] text-slate-400">{JSON.stringify(event.new_data, null, 2)}</pre></div>}</div>
      </details>)}
    </div>}
  </section>;
}
