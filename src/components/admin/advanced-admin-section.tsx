"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";

type PlatformData = {
  flags: { key: string; label: string; description: string | null; enabled: boolean; beta: boolean; note: string | null }[];
  maintenance: { enabled: boolean; message: string; estimated_end_at: string | null } | null;
  incidents: { id: string; title: string; category: string; severity: string; description: string; impact: string | null; status: string }[];
  backups: { id: string; provider: string; status: string; started_at: string | null; completed_at: string | null; size_bytes: number | null; location: string | null; integrity_verified: boolean | null }[];
  recoveryTests: { id: string; status: string; environment: string; started_at: string | null; completed_at: string | null }[];
  healthSnapshots: { id: number; captured_at: string; database_connected: boolean; storage_connected: boolean; auth_connected: boolean; telegram_configured: boolean; ai_configured: boolean; cron_configured: boolean }[];
  reports: { id: string; report_type: string; title: string; content: Record<string, unknown>; created_at: string }[];
  retentionPolicies: { id: string; label: string; retention_days: number | null; soft_delete: boolean; notes: string | null }[];
  deletionRequests: { id: string; user_id: string; status: string; reason: string | null; requested_at: string }[];
  tickets: { id: string; ticket_number: string; user_id: string; category: string; subject: string; priority: string; status: string; created_at: string }[];
  featureAdoption: { feature: string; count: number }[];
  environment: { database: boolean; storage: boolean; auth: boolean; telegram: boolean; ai: boolean; cron: boolean; secretsExposed: boolean };
  migrations: string[];
  scheduledTasks: { name: string; path: string; schedule: string }[];
};

function formatTimestamp(value: string | null) {
  if (!value) return "Belum tersedia";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
}

function statusBadge(status: string) {
  const danger = ["failed", "critical", "closed"].includes(status);
  const warning = ["open", "investigating", "running", "scheduled", "waiting_for_user"].includes(status);
  return `rounded-full px-2 py-1 text-[10px] ${danger ? "bg-rose-400/10 text-rose-300" : warning ? "bg-amber-400/10 text-amber-300" : "bg-emerald-400/10 text-emerald-300"}`;
}

export function AdvancedAdminSection({ module }: { module: string }) {
  const [data, setData] = useState<PlatformData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [analystQuestion, setAnalystQuestion] = useState("");
  const [analystAnswer, setAnalystAnswer] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/platform", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Data platform tidak dapat dimuat.");
      setData(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Data platform tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/platform", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Data platform tidak dapat dimuat.");
        if (active) setData(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Data platform tidak dapat dimuat.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function updatePlatform(body: Record<string, unknown>) {
    setMessage("");
    const response = await fetch("/api/admin/platform", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) setMessage(result.error ?? "Perubahan gagal.");
    else {
      setMessage("Perubahan berhasil disimpan.");
      await load();
    }
  }

  async function askAnalyst() {
    setMessage("");
    setAnalystAnswer("");
    const response = await fetch("/api/admin/ai/analyst", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: analystQuestion }) });
    const result = await response.json();
    if (!response.ok) setMessage(result.error ?? "Analisis gagal dibuat.");
    else setAnalystAnswer(result.answer);
  }

  async function generateReport(reportType: "daily" | "weekly" | "monthly" | "manual") {
    setMessage("");
    const response = await fetch("/api/admin/ai/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportType }) });
    const result = await response.json();
    if (!response.ok) setMessage(result.error ?? "Laporan gagal dibuat.");
    else {
      setMessage("Laporan sistem berhasil dibuat.");
      await load();
    }
  }

  if (!["backup","feature-flags","incidents","support","adoption","maintenance","environment","deployment","migrations","privacy","ai-analyst","ai-reports","health","scheduled"].includes(module)) return null;
  if (loading) return <p className="text-sm text-slate-500">Memuat modul platform…</p>;
  if (error) return <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-4 text-sm text-rose-300">{error}</p>;
  if (!data) return null;

  return (
    <div className="space-y-5">
      {message && <p role="status" className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">{message}</p>}

      {module === "feature-flags" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><div className="flex items-center justify-between"><div><h2 className="font-medium">Feature Flags</h2><p className="mt-1 text-xs text-slate-500">Toggle server-side; perubahan disimpan sebagai audit history.</p></div><RefreshCw size={15}/></div><div className="mt-4 space-y-2">{data.flags.map((flag) => <article key={flag.key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 p-4"><div><p className="text-sm text-slate-200">{flag.label}</p><p className="mt-1 text-xs text-slate-500">{flag.key}{flag.beta ? " · Beta" : ""}</p></div><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={flag.enabled} onChange={(event) => void updatePlatform({ section: "feature_flag", key: flag.key, enabled: event.target.checked, beta: flag.beta, note: flag.note ?? null })} className="size-4 accent-cyan-400"/>{flag.enabled ? "ON" : "OFF"}</label></article>)}</div></section>}

      {module === "maintenance" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Maintenance Mode</h2><p className="mt-1 text-xs text-slate-500">Admin tetap dapat membuka `/admin` saat mode aktif.</p><div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" onClick={() => void updatePlatform({ section: "maintenance", enabled: !data.maintenance?.enabled, message: data.maintenance?.message ?? "Finora sedang dalam pemeliharaan.", estimatedEndAt: data.maintenance?.estimated_end_at ?? null })} className={`rounded-lg px-4 py-2 text-sm font-semibold ${data.maintenance?.enabled ? "bg-emerald-400 text-[#07120f]" : "bg-amber-400 text-[#201400]"}`}>{data.maintenance?.enabled ? "Nonaktifkan Maintenance" : "Aktifkan Maintenance"}</button><span className={statusBadge(data.maintenance?.enabled ? "running" : "success")}>{data.maintenance?.enabled ? "Aktif" : "Tidak aktif"}</span></div></section>}

      {module === "incidents" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Incident Management</h2><div className="mt-4 space-y-2">{data.incidents.map((incident) => <article key={incident.id} className="rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-slate-200">{incident.title}</p><p className="mt-1 text-xs text-slate-500">{incident.category} · {incident.severity}</p></div><span className={statusBadge(incident.status)}>{incident.status}</span></div><p className="mt-3 text-xs text-slate-400">{incident.description}</p><div className="mt-3 flex gap-2"><button type="button" onClick={() => void updatePlatform({ section: "incident", incidentId: incident.id, incident: { status: "investigating" } })} className="rounded-md border border-slate-700 px-2 py-1 text-xs">Investigasi</button><button type="button" onClick={() => void updatePlatform({ section: "incident", incidentId: incident.id, incident: { status: "resolved", resolution: "Ditandai resolved oleh administrator." } })} className="rounded-md border border-emerald-400/20 px-2 py-1 text-xs text-emerald-300">Resolved</button></div></article>)}</div>{!data.incidents.length && <p className="mt-4 text-sm text-slate-500">Belum ada insiden tercatat.</p>}</section>}

      {module === "backup" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Backup &amp; Recovery</h2><p className="mt-1 text-xs text-slate-500">Tidak ada status backup palsu. Provider yang belum mengirim log ditampilkan sebagai tidak tersedia.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><article className="rounded-lg border border-slate-800 p-4"><p className="text-xs text-slate-500">Backup terakhir</p><p className="mt-2 text-sm">{data.backups[0] ? formatTimestamp(data.backups[0].completed_at) : "Tidak tersedia"}</p></article><article className="rounded-lg border border-slate-800 p-4"><p className="text-xs text-slate-500">Recovery terakhir</p><p className="mt-2 text-sm">{data.recoveryTests[0] ? formatTimestamp(data.recoveryTests[0].completed_at) : "Belum diuji"}</p></article><article className="rounded-lg border border-slate-800 p-4"><p className="text-xs text-slate-500">Provider backup</p><p className="mt-2 text-sm">{data.backups[0]?.provider ?? "Belum dikonfigurasi"}</p></article></div><div className="mt-4 space-y-2">{data.backups.map((backup) => <div key={backup.id} className="rounded-lg border border-slate-800 p-3 text-xs"><span className="text-slate-200">{backup.provider}</span><span className="ml-2 text-slate-500">{backup.status} · {formatTimestamp(backup.completed_at)}</span></div>)}</div></section>}

      {module === "support" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Customer Support</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="text-slate-500"><tr><th className="p-3">Nomor</th><th className="p-3">Kategori</th><th className="p-3">Subjek</th><th className="p-3">Priority</th><th className="p-3">Status</th><th className="p-3">Aksi</th></tr></thead><tbody>{data.tickets.map((ticket) => <tr key={ticket.id} className="border-t border-slate-800/70"><td className="p-3">{ticket.ticket_number}</td><td className="p-3">{ticket.category}</td><td className="p-3">{ticket.subject}</td><td className="p-3">{ticket.priority}</td><td className="p-3"><span className={statusBadge(ticket.status)}>{ticket.status}</span></td><td className="p-3"><button type="button" onClick={() => void updatePlatform({ section: "ticket", ticketId: ticket.id, ticketStatus: "in_progress", priority: ticket.priority as "low" | "normal" | "high" | "critical" })} className="rounded-md border border-slate-700 px-2 py-1">Proses</button></td></tr>)}</tbody></table></div></section>}

      {module === "adoption" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Feature Adoption</h2><div className="mt-4 space-y-2">{data.featureAdoption.map((item) => <div key={item.feature} className="flex items-center justify-between rounded-lg border border-slate-800 p-3 text-xs"><span className="text-slate-300">{item.feature}</span><span className="text-cyan-300">{item.count} event</span></div>)}</div>{!data.featureAdoption.length && <p className="mt-4 text-sm text-slate-500">Belum ada event feature adoption tercatat.</p>}</section>}

      {module === "environment" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Environment Inspector</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(data.environment).filter(([key]) => key !== "secretsExposed").map(([key, value]) => <article key={key} className="rounded-lg border border-slate-800 p-4"><p className="text-xs capitalize text-slate-500">{key}</p><p className={`mt-2 text-sm ${value ? "text-emerald-300" : "text-rose-300"}`}>{value ? "Connected / configured" : "Unavailable"}</p></article>)}</div></section>}

      {(module === "scheduled" || module === "deployment" || module === "migrations") && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">{module === "deployment" ? "Deployment History" : module === "migrations" ? "Migration History" : "Scheduled Tasks"}</h2>{module === "scheduled" && <div className="mt-4 space-y-2">{data.scheduledTasks.map((task) => <div key={task.path} className="rounded-lg border border-slate-800 p-3 text-xs"><p className="text-slate-200">{task.name}</p><p className="mt-1 text-slate-500">{task.path} · {task.schedule}</p></div>)}</div>}<p className="mt-4 text-xs text-slate-500">{module === "deployment" ? "Deployment history detail provider memerlukan API Vercel/credential; halaman project dashboard dapat memverifikasi deployment aktual." : module === "migrations" ? "Migration list berasal dari repository migration dan harus dicocokkan dengan schema_migrations Supabase." : "Status eksekusi tersedia dari background_job_logs."}</p></section>}

      {module === "privacy" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Data Privacy &amp; Retention</h2><div className="mt-4 space-y-2">{data.retentionPolicies.map((policy) => <article key={policy.id} className="rounded-lg border border-slate-800 p-4"><p className="text-sm text-slate-200">{policy.label}</p><p className="mt-1 text-xs text-slate-500">{policy.notes}</p></article>)}</div><h3 className="mt-5 text-sm font-medium">Deletion requests</h3><div className="mt-3 space-y-2">{data.deletionRequests.map((request) => <article key={request.id} className="rounded-lg border border-slate-800 p-3 text-xs"><div className="flex justify-between gap-3"><span>{request.status}</span><span className="text-slate-500">{formatTimestamp(request.requested_at)}</span></div><button type="button" onClick={() => void updatePlatform({ section: "deletion", deletionId: request.id, deletionStatus: "review" })} className="mt-3 rounded-md border border-slate-700 px-2 py-1">Tinjau</button></article>)}</div></section>}

      {module === "health" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">System Health</h2><div className="mt-4 space-y-2">{data.healthSnapshots.map((snapshot) => <article key={snapshot.id} className="rounded-lg border border-slate-800 p-3 text-xs"><p className="text-slate-200">{formatTimestamp(snapshot.captured_at)}</p><p className="mt-1 text-slate-500">DB {snapshot.database_connected ? "OK" : "Fail"} · Storage {snapshot.storage_connected ? "OK" : "Fail"} · Auth {snapshot.auth_connected ? "OK" : "Fail"} · Telegram {snapshot.telegram_configured ? "Configured" : "Unavailable"} · AI {snapshot.ai_configured ? "Configured" : "Unavailable"} · Cron {snapshot.cron_configured ? "Configured" : "Unavailable"}</p></article>)}</div>{!data.healthSnapshots.length && <p className="mt-4 text-sm text-slate-500">Belum ada snapshot kesehatan.</p>}</section>}

      {module === "ai-analyst" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="flex items-center gap-2 font-medium"><Sparkles size={16}/> AI System Analyst</h2><p className="mt-1 text-xs text-slate-500">Hanya menerima konteks agregat yang diizinkan; tidak membaca data finansial pribadi atau menjalankan SQL.</p><textarea value={analystQuestion} onChange={(event) => setAnalystQuestion(event.target.value)} maxLength={1000} rows={4} placeholder="Contoh: Apa risiko utama sistem saat ini?" className="mt-4 w-full rounded-lg border border-slate-800 bg-[#090d12] px-3 py-3 text-sm text-slate-200"/><button type="button" onClick={() => void askAnalyst()} disabled={analystQuestion.trim().length < 3} className="mt-3 rounded-lg bg-violet-400 px-4 py-2 text-sm font-semibold text-[#120d20] disabled:opacity-50">Analisis Sistem</button>{analystAnswer && <article className="mt-4 whitespace-pre-wrap rounded-lg border border-violet-400/20 bg-violet-400/[0.04] p-4 text-sm leading-6 text-slate-300">{analystAnswer}</article>}</section>}

      {module === "ai-reports" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">AI Daily System Reports</h2><div className="mt-4 flex flex-wrap gap-2">{(["daily","weekly","monthly","manual"] as const).map((type) => <button key={type} type="button" onClick={() => void generateReport(type)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Generate {type}</button>)}</div><div className="mt-5 space-y-2">{data.reports.map((report) => <article key={report.id} className="rounded-lg border border-slate-800 p-4"><p className="text-sm text-slate-200">{report.title}</p><p className="mt-1 text-xs text-slate-500">{formatTimestamp(report.created_at)} · {report.report_type}</p><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap text-[11px] text-slate-400">{JSON.stringify(report.content, null, 2)}</pre></article>)}</div>{!data.reports.length && <p className="mt-4 text-sm text-slate-500">Belum ada laporan sistem.</p>}</section>}
    </div>
  );
}
