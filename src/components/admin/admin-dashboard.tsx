"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, AlertTriangle, Database, HardDrive, RefreshCw, ShieldCheck, Sparkles, Users } from "lucide-react";
import { AdvancedAdminSection } from "@/components/admin/advanced-admin-section";

type OverviewData = {
  updatedAt: string;
  periodLimitations: Record<string, string>;
  summary: {
    registeredUsers: number;
    activeToday: number;
    active7d: number;
    active30d: number;
    newThisMonth: number;
    transactionCount: number;
    database: { database_bytes: number | null; database_size: string | null; table_count: number | null; estimated_public_records: number | null; unavailableReason?: string };
    storageBytes: number;
    storageFileCount: number;
    bucketCount: number;
    telegramConnections: number;
    apiRequests: number;
    apiFailures: number;
    systemErrors: number;
  };
  users: { id: string; email: string | null; name: string | null; createdAt: string; lastActiveAt: string | null; status: string }[];
  tables: { schema: string; table_name: string; estimated_rows: number; table_bytes: number; index_bytes: number; total_bytes: number; last_analyzed: string | null }[];
  storageBuckets: { id: string; name: string; public: boolean; fileCount: number; sizeBytes: number; fileSizeLimit: number | null; files: { name: string; size: number; mimeType: string | null; createdAt: string | null }[] }[];
  snapshots: { captured_at: string; database_bytes: number; storage_bytes: number; auth_users: number; active_users_today: number; active_users_7d: number; active_users_30d: number; transaction_count: number; total_records: number }[];
  apiLogs: { id: number; status_code: number; duration_ms: number; created_at: string }[];
  activityEvents: { id: number; event_type: string; feature: string | null; status: string; source: string; created_at: string }[];
  systemEvents: { id: number; status: string; created_at: string }[];
  jobLogs: { id: number; job_name: string; status: string; started_at: string; completed_at: string | null; duration_ms: number | null; error_message: string | null }[];
  alerts: { id: number; level: string; title: string; message: string; status: string; created_at: string }[];
  geminiUsage: {
    configured: boolean;
    model: string;
    assistantResponses: number;
    assistantModels: { model: string; count: number }[];
    assistantHistory: { id: string; model: string; created_at: string }[];
    geminiContentRuns: number;
    fallbackContentRuns: number;
    contentRuns: { content_date: string; content_type: string; source_type: "gemini" | "fallback"; created_at: string }[];
    geminiWrapped: number;
    wrappedRuns: { claimed_at: string }[];
    assistantRateLimitRequests: number;
    contentRateLimitRequests: number;
    providerUsageAvailable: boolean;
  };
};

function formatBytes(bytes: number | null) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
}

function Card({ title, value, detail, icon: Icon }: { title: string; value: string | number; detail: string; icon: typeof Users }) {
  return <article className="rounded-xl border border-slate-800 bg-[#0c1117] p-4">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{title}</p><p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p></div><span className="grid size-9 place-items-center rounded-lg bg-cyan-400/[0.08] text-cyan-300"><Icon size={17}/></span></div>
    <p className="mt-3 text-[11px] text-slate-500">{detail}</p>
  </article>;
}

type IntegrityScan = {
  id: string;
  status: "running" | "completed" | "failed";
  started_at: string;
  completed_at: string | null;
  findings_count: number;
  critical_count: number;
  warning_count: number;
  information_count: number;
};

type IntegrityFinding = {
  id: string;
  severity: "critical" | "warning" | "information";
  code: string;
  title: string;
  description: string;
  recommendation: string;
  entity_type: string | null;
  entity_id: string | null;
  status: "open" | "investigating" | "resolved" | "accepted_risk";
  metadata: Record<string, unknown>;
  created_at: string;
};

type SuspiciousEvent = {
  id: string;
  user_id: string | null;
  event_type: string;
  source: string;
  risk_level: "low" | "medium" | "high" | "critical";
  indicator: Record<string, unknown>;
  status: "open" | "investigating" | "resolved" | "false_positive";
  detected_at: string;
};

type AdminAuditLog = {
  id: number;
  admin_id: string | null;
  action: string;
  module: string;
  status: "success" | "failed" | "blocked";
  metadata: Record<string, unknown>;
  created_at: string;
};

function Stage1Section({ module }: { module: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scans, setScans] = useState<IntegrityScan[]>([]);
  const [selectedScan, setSelectedScan] = useState("");
  const [findings, setFindings] = useState<IntegrityFinding[]>([]);
  const [suspiciousEvents, setSuspiciousEvents] = useState<SuspiciousEvent[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [actionMessage, setActionMessage] = useState("");

  const loadIntegrity = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/integrity", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Riwayat integritas tidak dapat dimuat.");
      setScans(result.scans ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Riwayat integritas tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSuspicious = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/suspicious", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Deteksi mencurigakan tidak dapat dimuat.");
      setSuspiciousEvents(result.events ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Deteksi mencurigakan tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (module === "integrity") {
          const response = await fetch("/api/admin/integrity", { cache: "no-store" });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "Riwayat integritas tidak dapat dimuat.");
          if (active) setScans(result.scans ?? []);
        } else if (module === "suspicious") {
          const response = await fetch("/api/admin/suspicious", { cache: "no-store" });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "Deteksi mencurigakan tidak dapat dimuat.");
          if (active) setSuspiciousEvents(result.events ?? []);
        } else if (module === "admin-audit") {
          const response = await fetch("/api/admin/audit", { cache: "no-store" });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "Audit administrator tidak dapat dimuat.");
          if (active) setAuditLogs(result.logs ?? []);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Data tidak dapat dimuat.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [module]);

  async function runIntegrityScan() {
    setActionMessage("");
    const response = await fetch("/api/admin/integrity", { method: "POST" });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "Scan gagal.");
    else {
      setActionMessage(`Scan selesai: ${result.findingsCount} temuan.`);
      await loadIntegrity();
    }
  }

  async function openIntegrityScan(scanId: string) {
    setSelectedScan(scanId);
    const response = await fetch(`/api/admin/integrity?scanId=${encodeURIComponent(scanId)}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "Detail scan tidak dapat dimuat.");
    else setFindings(result.findings ?? []);
  }

  async function updateFinding(findingId: string, status: "investigating" | "resolved" | "accepted_risk") {
    const note = window.prompt("Catatan penanganan (maks. 500 karakter, opsional):") ?? "";
    const response = await fetch(`/api/admin/integrity/findings/${findingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, note }),
    });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "Status temuan gagal diperbarui.");
    else {
      setActionMessage("Status temuan diperbarui.");
      if (selectedScan) await openIntegrityScan(selectedScan);
    }
  }

  async function runSuspiciousDetection() {
    setActionMessage("");
    const response = await fetch("/api/admin/suspicious", { method: "POST" });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "Deteksi gagal dijalankan.");
    else {
      setActionMessage(`${result.created} pola baru terdeteksi.`);
      await loadSuspicious();
    }
  }

  async function updateSuspiciousEvent(eventId: string, status: "investigating" | "resolved" | "false_positive") {
    const response = await fetch(`/api/admin/suspicious/${eventId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "Status investigasi gagal diperbarui.");
    else {
      setActionMessage("Status investigasi diperbarui.");
      await loadSuspicious();
    }
  }

  if (module !== "integrity" && module !== "suspicious" && module !== "admin-audit") return null;

  return (
    <div className="space-y-5">
      {actionMessage && <p role="status" className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">{actionMessage}</p>}
      {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
      {loading && <p className="text-sm text-slate-500">Memuat data Stage 1…</p>}

      {module === "integrity" && !loading && <>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-medium">Data Integrity Checker</h2><p className="mt-1 text-xs text-slate-500">Scan read-only tanpa perubahan atau penghapusan data keuangan.</p></div>
            <button type="button" onClick={() => void runIntegrityScan()} className="rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-[#07120f]">Scan Now</button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-4"><Card title="Scans" value={scans.length} detail="30 riwayat terbaru" icon={Database}/><Card title="Latest findings" value={scans[0]?.findings_count ?? 0} detail="Jumlah temuan scan terakhir" icon={Activity}/><Card title="Critical" value={scans[0]?.critical_count ?? 0} detail="Integritas berisiko" icon={AlertTriangle}/><Card title="Warning" value={scans[0]?.warning_count ?? 0} detail="Data mencurigakan" icon={ShieldCheck}/></div>
        </section>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
          <h2 className="font-medium">Riwayat pemeriksaan</h2>
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="text-slate-500"><tr><th className="p-3">Waktu</th><th className="p-3">Status</th><th className="p-3">Critical</th><th className="p-3">Warning</th><th className="p-3">Information</th><th className="p-3">Aksi</th></tr></thead><tbody>{scans.map((scan) => <tr key={scan.id} className="border-t border-slate-800/70"><td className="p-3">{formatTimestamp(scan.started_at)}</td><td className="p-3">{scan.status}</td><td className="p-3 text-rose-300">{scan.critical_count}</td><td className="p-3 text-amber-300">{scan.warning_count}</td><td className="p-3 text-sky-300">{scan.information_count}</td><td className="p-3"><button type="button" onClick={() => void openIntegrityScan(scan.id)} className="mr-2 rounded-md border border-slate-700 px-2 py-1">Detail</button>{<a href={`/api/admin/integrity?scanId=${encodeURIComponent(scan.id)}&format=csv`} className="text-cyan-300">CSV</a>}</td></tr>)}</tbody></table></div>
        </section>
        {selectedScan && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Detail temuan</h2><div className="mt-4 space-y-3">{findings.map((finding) => <article key={finding.id} className="rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className={`rounded-full px-2 py-1 text-[10px] ${finding.severity === "critical" ? "bg-rose-400/10 text-rose-300" : finding.severity === "warning" ? "bg-amber-400/10 text-amber-300" : "bg-sky-400/10 text-sky-300"}`}>{finding.severity}</span><h3 className="mt-2 text-sm font-medium text-slate-200">{finding.title}</h3></div><span className="text-xs text-slate-500">{finding.status}</span></div><p className="mt-3 text-xs leading-5 text-slate-400">{finding.description}</p><p className="mt-2 text-xs text-cyan-300">Rekomendasi: {finding.recommendation}</p><div className="mt-3 flex gap-2"><button type="button" onClick={() => void updateFinding(finding.id, "investigating")} className="rounded-md border border-slate-700 px-2 py-1 text-xs">Investigasi</button><button type="button" onClick={() => void updateFinding(finding.id, "resolved")} className="rounded-md border border-emerald-400/20 px-2 py-1 text-xs text-emerald-300">Resolved</button><button type="button" onClick={() => void updateFinding(finding.id, "accepted_risk")} className="rounded-md border border-amber-400/20 px-2 py-1 text-xs text-amber-300">Terima Risiko</button></div></article>)}</div></section>}
      </>}

      {module === "suspicious" && !loading && <>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-medium">Suspicious Activity Detection</h2><p className="mt-1 text-xs text-slate-500">Deteksi berbasis threshold; tidak memblokir akun otomatis.</p></div><button type="button" onClick={() => void runSuspiciousDetection()} className="rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-[#07120f]">Run Detection</button></div><div className="mt-4 grid gap-3 sm:grid-cols-3"><Card title="Open" value={suspiciousEvents.filter((event) => event.status === "open").length} detail="Perlu investigasi" icon={AlertTriangle}/><Card title="High/Critical" value={suspiciousEvents.filter((event) => event.risk_level === "high" || event.risk_level === "critical").length} detail="Risiko tinggi" icon={ShieldCheck}/><Card title="Resolved" value={suspiciousEvents.filter((event) => event.status === "resolved").length} detail="Sudah ditangani" icon={Activity}/></div></section>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Riwayat kejadian</h2><div className="mt-4 space-y-2">{suspiciousEvents.map((event) => <article key={event.id} className="rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-medium">{event.event_type}</h3><p className="mt-1 text-xs text-slate-500">{event.source} · {formatTimestamp(event.detected_at)}</p></div><span className="rounded-full bg-amber-400/10 px-2 py-1 text-xs text-amber-300">{event.risk_level}</span></div><p className="mt-3 text-xs text-slate-400">Status: {event.status} · Indikator: {JSON.stringify(event.indicator)}</p><div className="mt-3 flex gap-2"><button type="button" onClick={() => void updateSuspiciousEvent(event.id, "investigating")} className="rounded-md border border-slate-700 px-2 py-1 text-xs">Investigasi</button><button type="button" onClick={() => void updateSuspiciousEvent(event.id, "resolved")} className="rounded-md border border-emerald-400/20 px-2 py-1 text-xs text-emerald-300">Resolved</button><button type="button" onClick={() => void updateSuspiciousEvent(event.id, "false_positive")} className="rounded-md border border-slate-700 px-2 py-1 text-xs">False Positive</button></div></article>)}</div>{!suspiciousEvents.length && <p className="mt-4 text-sm text-slate-500">Belum ada pola mencurigakan tersimpan.</p>}</section>
      </>}

      {module === "admin-audit" && !loading && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Admin Access History</h2><div className="mt-4 space-y-2">{auditLogs.map((log) => <article key={log.id} className="rounded-lg border border-slate-800 p-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-slate-200">{log.action}</p><p className="mt-1 text-xs text-slate-500">{log.module} · {formatTimestamp(log.created_at)}</p></div><span className={`rounded-full px-2 py-1 text-xs ${log.status === "success" ? "bg-emerald-400/10 text-emerald-300" : log.status === "blocked" ? "bg-amber-400/10 text-amber-300" : "bg-rose-400/10 text-rose-300"}`}>{log.status}</span></div>{Object.keys(log.metadata).length > 0 && <p className="mt-2 text-[11px] text-slate-500">{JSON.stringify(log.metadata)}</p>}</article>)}</div>{!auditLogs.length && <p className="mt-4 text-sm text-slate-500">Belum ada aktivitas administrator tercatat.</p>}</section>}
    </div>
  );
}

export function AdminDashboard({ module }: { module: string }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("30");
  const [actionMessage, setActionMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/overview", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Data administrator tidak dapat dimuat.");
      setData(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Data administrator tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Data administrator tidak dapat dimuat.");
        if (active) setData(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Data administrator tidak dapat dimuat.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const snapshotChart = useMemo(() => (data?.snapshots ?? []).slice().reverse().map((item) => ({
    date: new Date(item.captured_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short" }),
    database: Math.round(item.database_bytes / 1024),
    storage: Math.round(item.storage_bytes / 1024),
    users: item.auth_users,
  })), [data]);

  const geminiChart = useMemo(() => {
    if (!data) return [];
    const now = new Date();
    let cutoff = new Date(0);
    if (period === "today") cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === "7") cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    if (period === "30") cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    if (period === "90") cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    if (period === "year") cutoff = new Date(now.getFullYear(), 0, 1);
    const buckets = new Map<string, number>();
    for (const item of data.geminiUsage.assistantHistory) {
      const date = new Date(item.created_at);
      if (date >= cutoff) {
        const key = date.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
        buckets.set(key, (buckets.get(key) ?? 0) + 1);
      }
    }
    for (const item of data.geminiUsage.contentRuns) {
      const date = new Date(item.created_at);
      if (item.source_type === "gemini" && date >= cutoff) {
        const key = date.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
        buckets.set(key, (buckets.get(key) ?? 0) + 1);
      }
    }
    for (const item of data.geminiUsage.wrappedRuns) {
      const date = new Date(item.claimed_at);
      if (date >= cutoff) {
        const key = date.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
        buckets.set(key, (buckets.get(key) ?? 0) + 1);
      }
    }
    return [...buckets.entries()].map(([date, usage]) => ({ date, usage })).reverse();
  }, [data, period]);

  if (loading) return <p className="text-sm text-slate-500">Memuat data monitoring aktual…</p>;
  if (error) return <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/5 p-4 text-sm text-rose-300">{error}</p>;
  if (!data) return null;

  const summary = data.summary;
  const tableChart = data.tables.slice(0, 8).map((table) => ({ name: table.table_name, size: Math.round(table.total_bytes / 1024) }));

  async function deleteStorageFile(bucket: string, path: string) {
    const reason = window.prompt("Alasan penghapusan file (wajib):");
    if (!reason || reason.trim().length < 5) return;
    if (!window.confirm(`Hapus satu file ini?\n${bucket}/${path}`)) return;
    setActionMessage("");
    const response = await fetch("/api/admin/storage/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket, path, reason: reason.trim() }),
    });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "File tidak dapat dihapus.");
    else {
      setActionMessage("File berhasil dihapus.");
      await load();
    }
  }

  async function updateUserStatus(userId: string, suspend: boolean) {
    const reason = window.prompt(`Alasan ${suspend ? "penonaktifan" : "pengaktifan"} akun (wajib):`);
    if (!reason || reason.trim().length < 5) return;
    if (!window.confirm(`${suspend ? "Nonaktifkan" : "Aktifkan kembali"} akun ${userId}?`)) return;
    setActionMessage("");
    const response = await fetch("/api/admin/users/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, status: suspend ? "suspended" : "active", reason: reason.trim() }),
    });
    const result = await response.json();
    if (!response.ok) setActionMessage(result.error ?? "Status akun tidak dapat diperbarui.");
    else {
      setActionMessage("Status akun berhasil diperbarui.");
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs uppercase tracking-[0.16em] text-cyan-300">{module === "overview" ? "Overview" : module}</p><h1 className="mt-1 text-xl font-semibold">{module === "overview" ? "System overview" : module.replace("-", " ")}</h1></div>
        <div className="flex items-center gap-2">
          <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Periode monitoring" className="rounded-lg border border-slate-800 bg-[#0c1117] px-3 py-2 text-xs text-slate-300">
            <option value="today">Hari ini</option><option value="7">7 hari terakhir</option><option value="30">30 hari terakhir</option><option value="90">90 hari terakhir</option><option value="year">Tahun ini</option>
          </select>
          <button type="button" onClick={() => void load()} className="grid size-9 place-items-center rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100" aria-label="Muat ulang"><RefreshCw size={15}/></button>
        </div>
      </div>
      {actionMessage && <p role="status" className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">{actionMessage}</p>}
      {["integrity", "suspicious", "admin-audit"].includes(module) && <Stage1Section module={module}/>}
      {["backup","feature-flags","incidents","support","adoption","maintenance","environment","deployment","migrations","privacy","ai-analyst","ai-reports","health","scheduled"].includes(module) && <AdvancedAdminSection module={module}/>}

      {(module === "overview" || module === "database" || module === "storage" || module === "analytics") && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card title="Registered users" value={summary.registeredUsers} detail="Data aktual Supabase Auth" icon={Users}/>
        <Card title="Active today" value={summary.activeToday} detail="last_sign_in_at dalam 24 jam" icon={Activity}/>
        <Card title="Database" value={summary.database.database_size ?? "Tidak tersedia"} detail={summary.database.unavailableReason ?? "Ukuran database aktual"} icon={Database}/>
        <Card title="Storage" value={formatBytes(summary.storageBytes)} detail={`${summary.storageFileCount} file · ${summary.bucketCount} bucket`} icon={HardDrive}/>
      </div>}

      {module === "overview" && <>
        <div className="grid gap-4 xl:grid-cols-3">
          <Card title="New users this month" value={summary.newThisMonth} detail="Registrasi bulan berjalan" icon={Users}/>
          <Card title="Transactions recorded" value={summary.transactionCount} detail="Jumlah baris transaksi aktif dan void" icon={Activity}/>
          <Card title="Telegram connections" value={summary.telegramConnections} detail="Pengguna dengan koneksi Telegram" icon={ShieldCheck}/>
          <Card title="API requests logged" value={summary.apiRequests} detail="Berdasarkan log yang tersimpan" icon={Activity}/>
          <Card title="API failures" value={summary.apiFailures} detail="HTTP 4xx/5xx pada log terbaru" icon={AlertTriangle}/>
          <Card title="System errors" value={summary.systemErrors} detail="Log sistem terbaru yang gagal" icon={ShieldCheck}/>
        </div>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
          <h2 className="font-medium">Snapshot growth</h2><p className="mt-1 text-xs text-slate-500">Hanya menampilkan data snapshot. Tidak ada data historis yang dibuat palsu.</p>
          {snapshotChart.length ? <div className="mt-5 h-72"><ResponsiveContainer width="100%" height="100%"><AreaChart data={snapshotChart}><CartesianGrid stroke="#1e293b" vertical={false}/><XAxis dataKey="date" tick={{ fill:"#64748b", fontSize:11 }} /><YAxis tick={{ fill:"#64748b", fontSize:11 }} /><Tooltip contentStyle={{ background:"#0c1117", border:"1px solid #1e293b", borderRadius:8 }}/><Area type="monotone" dataKey="database" name="Database (KB)" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.12}/><Area type="monotone" dataKey="storage" name="Storage (KB)" stroke="#34d399" fill="#34d399" fillOpacity={0.10}/></AreaChart></ResponsiveContainer></div> : <p className="mt-5 rounded-lg border border-slate-800 p-4 text-sm text-slate-500">Belum ada snapshot. Jalankan cron `/api/cron/admin-monitoring` secara berkala.</p>}
        </section>
      </>}

      {module === "database" && <>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
          <h2 className="font-medium">Database overview</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Card title="Table count" value={summary.database.table_count ?? "Tidak tersedia"} detail="Schema public" icon={Database}/><Card title="Estimated records" value={summary.database.estimated_public_records?.toLocaleString("id-ID") ?? "Tidak tersedia"} detail="Estimate PostgreSQL, bukan full scan" icon={Database}/><Card title="Database size" value={summary.database.database_size ?? "Tidak tersedia"} detail="pg_database_size" icon={Database}/><Card title="Capacity" value="Tidak tersedia" detail={data.periodLimitations.providerCapacity} icon={ShieldCheck}/></div>
        </section>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
          <h2 className="font-medium">Largest tables</h2>
          {tableChart.length ? <div className="mt-5 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={tableChart} layout="vertical"><CartesianGrid stroke="#1e293b" horizontal={false}/><XAxis type="number" tick={{ fill:"#64748b", fontSize:11 }}/><YAxis type="category" dataKey="name" width={120} tick={{ fill:"#94a3b8", fontSize:10 }} /><Tooltip contentStyle={{ background:"#0c1117", border:"1px solid #1e293b", borderRadius:8 }}/><Bar dataKey="size" name="Total (KB)" fill="#22d3ee" radius={[0,4,4,0]}/></BarChart></ResponsiveContainer></div> : <p className="mt-4 text-sm text-slate-500">Metadata tabel belum tersedia sampai migrasi admin diterapkan.</p>}
        </section>
        <TableSection tables={data.tables}/>
      </>}

      {module === "storage" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
        <h2 className="font-medium">Supabase Storage buckets</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="text-slate-500"><tr><th className="p-3">Bucket</th><th className="p-3">Access</th><th className="p-3">Files</th><th className="p-3">Size</th><th className="p-3">File limit</th></tr></thead><tbody>{data.storageBuckets.map((bucket) => <tr key={bucket.id} className="border-t border-slate-800/70"><td className="p-3 font-medium text-slate-200">{bucket.name}</td><td className="p-3">{bucket.public ? "Public" : "Private"}</td><td className="p-3">{bucket.fileCount}</td><td className="p-3">{formatBytes(bucket.sizeBytes)}</td><td className="p-3">{bucket.fileSizeLimit ? formatBytes(bucket.fileSizeLimit) : "Tidak dibatasi"}</td></tr>)}</tbody></table></div>
        <div className="mt-5 space-y-3">{data.storageBuckets.map((bucket) => <details key={bucket.id} className="rounded-lg border border-slate-800 p-3"><summary className="cursor-pointer text-sm text-slate-200">{bucket.name} · {bucket.files.length} file terbaru</summary><div className="mt-3 space-y-2">{bucket.files.map((file) => <div key={file.name} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-black/10 px-3 py-2"><div><p className="text-xs text-slate-300">{file.name}</p><p className="mt-1 text-[11px] text-slate-500">{formatBytes(file.size)}{file.createdAt ? ` · ${formatTimestamp(file.createdAt)}` : ""}</p></div><button type="button" onClick={() => void deleteStorageFile(bucket.name, file.name)} className="rounded-md border border-rose-400/20 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-400/[0.06]">Hapus satu file</button></div>)}</div></details>)}</div>
      </section>}

      {module === "users" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Registered users</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[860px] text-left text-xs"><thead className="text-slate-500"><tr><th className="p-3">User</th><th className="p-3">Email</th><th className="p-3">Registered</th><th className="p-3">Last active</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody>{data.users.map((user) => <tr key={user.id} className="border-t border-slate-800/70"><td className="p-3">{user.name ?? user.id.slice(0, 8)}</td><td className="p-3 text-slate-400">{user.email ?? "Tidak tersedia"}</td><td className="p-3">{formatTimestamp(user.createdAt)}</td><td className="p-3">{user.lastActiveAt ? formatTimestamp(user.lastActiveAt) : "Belum aktif"}</td><td className="p-3"><span className={`rounded-full px-2 py-1 ${user.status === "suspended" ? "bg-rose-400/10 text-rose-300" : "bg-emerald-400/10 text-emerald-300"}`}>{user.status}</span></td><td className="p-3"><button type="button" onClick={() => void updateUserStatus(user.id, user.status !== "suspended")} className="rounded-md border border-slate-700 px-2 py-1 text-slate-300 hover:bg-white/[0.04]">{user.status === "suspended" ? "Aktifkan" : "Nonaktifkan"}</button></td></tr>)}</tbody></table></div></section>}

      {module === "analytics" && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Active users</h2><div className="mt-4 grid gap-3 sm:grid-cols-3"><Card title="DAU" value={summary.activeToday} detail="Aktif dalam 24 jam" icon={Users}/><Card title="WAU" value={summary.active7d} detail="Aktif dalam 7 hari" icon={Users}/><Card title="MAU" value={summary.active30d} detail="Aktif dalam 30 hari" icon={Users}/></div><p className="mt-4 text-xs text-slate-500">DAU/WAU/MAU dihitung dari `last_sign_in_at` yang aktual. Penurunan atau kenaikan historis belum dapat dihitung sampai snapshot berjalan berkala.</p></section>}

      {module === "gemini" && <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card title="Gemini status" value={data.geminiUsage.configured ? "Configured" : "Not configured"} detail={data.geminiUsage.model} icon={Sparkles}/>
          <Card title="Assistant responses" value={data.geminiUsage.assistantResponses} detail="Riwayat jawaban Gemini tersimpan" icon={Sparkles}/>
          <Card title="Gemini content runs" value={data.geminiUsage.geminiContentRuns} detail={`${data.geminiUsage.fallbackContentRuns} fallback generation tercatat`} icon={Sparkles}/>
          <Card title="Monthly Wrapped Gemini" value={data.geminiUsage.geminiWrapped} detail={`${data.geminiUsage.wrappedRuns.length} klaim pembuatan wrapped tercatat`} icon={Sparkles}/>
        </div>
        <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
          <h2 className="font-medium">Penggunaan tercatat berdasarkan tanggal</h2>
          <p className="mt-1 text-xs text-slate-500">Menggabungkan riwayat jawaban asisten, generation konten Gemini, dan wrapped AI. Tidak memuat pertanyaan, jawaban, atau konteks keuangan.</p>
          {geminiChart.length ? <div className="mt-5 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={geminiChart}><CartesianGrid stroke="#1e293b" vertical={false}/><XAxis dataKey="date" tick={{ fill:"#64748b", fontSize:11 }}/><YAxis allowDecimals={false} tick={{ fill:"#64748b", fontSize:11 }}/><Tooltip contentStyle={{ background:"#0c1117", border:"1px solid #1e293b", borderRadius:8 }}/><Bar dataKey="usage" name="Penggunaan tercatat" fill="#a78bfa" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div> : <p className="mt-5 rounded-lg border border-slate-800 p-4 text-sm text-slate-500">Belum ada penggunaan Gemini yang tersimpan pada periode ini.</p>}
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
            <h2 className="font-medium">Model usage</h2>
            <div className="mt-4 space-y-2">{data.geminiUsage.assistantModels.map((item) => <div key={item.model} className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2 text-xs"><span className="text-slate-300">{item.model}</span><span className="text-violet-300">{item.count} respons</span></div>)}</div>
            {!data.geminiUsage.assistantModels.length && <p className="mt-4 text-sm text-slate-500">Belum ada riwayat model asisten.</p>}
          </section>
          <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
            <h2 className="font-medium">Usage limits &amp; provider quota</h2>
            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex justify-between gap-3 border-b border-slate-800 pb-3"><dt className="text-slate-500">Assistant rate-limit requests</dt><dd className="text-slate-300">{data.geminiUsage.assistantRateLimitRequests}</dd></div>
              <div className="flex justify-between gap-3 border-b border-slate-800 pb-3"><dt className="text-slate-500">Content rate-limit requests</dt><dd className="text-slate-300">{data.geminiUsage.contentRateLimitRequests}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Provider billing/quota</dt><dd className="text-right text-amber-300">Tidak tersedia</dd></div>
            </dl>
            <p className="mt-4 text-[11px] text-slate-500">Quota biaya/total token provider tidak diklaim. Tampilkan hanya Google AI Studio atau API billing yang terintegrasi secara resmi.</p>
          </section>
        </div>
      </>}

      {(module === "activity" || module === "api" || module === "security" || module === "telegram" || module === "jobs" || module === "settings") && <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5">
        {module === "activity" && <><h2 className="font-medium">Activity logs</h2><div className="mt-4 space-y-2">{data.activityEvents.map((event) => <div key={event.id} className="rounded-lg border border-slate-800 p-3 text-xs"><span className="text-slate-200">{event.event_type}</span><span className="ml-2 text-slate-500">{event.source} · {formatTimestamp(event.created_at)}</span></div>)}</div>{!data.activityEvents.length && <p className="mt-4 text-sm text-slate-500">Belum ada event aktivitas yang tercatat.</p>}</>}
        {module === "api" && <><h2 className="font-medium">API monitoring</h2><p className="mt-2 text-xs text-slate-500">Tidak ada angka response-time atau uptime yang diklaim sebelum sumber pengukuran valid tersedia.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><Card title="Logged requests" value={summary.apiRequests} detail="Log terbaru tersedia" icon={Activity}/><Card title="Failures" value={summary.apiFailures} detail="Status HTTP 4xx/5xx" icon={AlertTriangle}/><Card title="Uptime" value="Tidak tersedia" detail={data.periodLimitations.uptime} icon={ShieldCheck}/></div></>}
        {module === "security" && <><h2 className="font-medium">Security monitoring</h2><div className="mt-4 rounded-lg border border-slate-800 p-4 text-sm text-slate-400">Password, token, secret, dan isi request tidak disimpan. Audit akses admin menggunakan `user_activity_events`. Laporan login lanjutan memerlukan provider Auth log.</div><h3 className="mt-5 text-sm font-medium">Alerts</h3><div className="mt-3 space-y-2">{data.alerts.map((alert) => <article key={alert.id} className="rounded-lg border border-slate-800 p-3"><p className="text-sm">{alert.title}</p><p className="mt-1 text-xs text-slate-500">{alert.message}</p></article>)}</div></>}
        {module === "telegram" && <><h2 className="font-medium">Telegram monitoring</h2><div className="mt-4 grid gap-3 sm:grid-cols-3"><Card title="Connected users" value={summary.telegramConnections} detail="telegram_connections" icon={Activity}/><Card title="Processed system events" value={data.systemEvents.length} detail="Log terbaru" icon={Activity}/><Card title="Failed events" value={data.systemEvents.filter((event) => event.status === "failed").length} detail="Tanpa isi pesan pribadi" icon={AlertTriangle}/></div></>}
        {module === "jobs" && <><h2 className="font-medium">Background jobs</h2><div className="mt-4 space-y-2">{data.jobLogs.map((job) => <article key={job.id} className="rounded-lg border border-slate-800 p-3"><div className="flex items-center justify-between gap-3"><p className="text-sm">{job.job_name}</p><span className="text-xs text-slate-400">{job.status}</span></div><p className="mt-1 text-xs text-slate-500">{formatTimestamp(job.started_at)}{job.duration_ms !== null ? ` · ${job.duration_ms} ms` : ""}</p>{job.error_message && <p className="mt-2 text-xs text-rose-300">{job.error_message}</p>}</article>)}</div>{!data.jobLogs.length && <p className="mt-4 text-sm text-slate-500">Belum ada execution log. Jalankan cron monitoring secara berkala.</p>}</>}
        {module === "settings" && <><h2 className="font-medium">System settings</h2><div className="mt-4 space-y-3">{Object.entries(data.periodLimitations).map(([key, value]) => <article key={key} className="rounded-lg border border-slate-800 p-4"><p className="text-xs uppercase tracking-[0.12em] text-slate-500">{key}</p><p className="mt-2 text-sm text-slate-400">{value}</p></article>)}</div></>}
      </section>}

      <p className="text-right text-[11px] text-slate-600">Terakhir diperbarui {formatTimestamp(data.updatedAt)} WIB</p>
    </div>
  );
}

function TableSection({ tables }: { tables: { table_name: string; estimated_rows: number; table_bytes: number; index_bytes: number; total_bytes: number; last_analyzed: string | null }[] }) {
  return <section className="rounded-xl border border-slate-800 bg-[#0c1117] p-5"><h2 className="font-medium">Table monitoring</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="text-slate-500"><tr><th className="p-3">Table</th><th className="p-3">Est. rows</th><th className="p-3">Table size</th><th className="p-3">Index size</th><th className="p-3">Total size</th></tr></thead><tbody>{tables.map((table) => <tr key={table.table_name} className="border-t border-slate-800/70"><td className="p-3 font-medium text-slate-200">{table.table_name}</td><td className="p-3">{Number(table.estimated_rows).toLocaleString("id-ID")}</td><td className="p-3">{formatBytes(table.table_bytes)}</td><td className="p-3">{formatBytes(table.index_bytes)}</td><td className="p-3">{formatBytes(table.total_bytes)}</td></tr>)}</tbody></table></div></section>;
}
