"use client";

import { useEffect, useState } from "react";
import { Bot, Copy, Link2, Unlink } from "lucide-react";

type Settings = { telegram: { linked: boolean; linkedAt: string | null } };
export function TelegramSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/settings"); const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Pengaturan Telegram tidak dapat dimuat.");
    setSettings(data);
  }
  useEffect(() => {
    let active = true;
    fetch("/api/settings").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Pengaturan Telegram tidak dapat dimuat.");
      if (active) setSettings(data);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Pengaturan Telegram tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);

  async function createCode() {
    setError(""); setNotice(""); setBusy(true);
    try {
      const response = await fetch("/api/telegram/link", { method: "POST" }); const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Kode penghubung tidak dapat dibuat.");
      setCode(data.code);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Kode penghubung tidak dapat dibuat."); }
    finally { setBusy(false); }
  }
  async function unlink() {
    setError(""); setBusy(true);
    try {
      const response = await fetch("/api/telegram/link", { method: "DELETE" }); const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Telegram tidak dapat diputuskan.");
      setCode(""); setNotice("Akun Telegram berhasil diputuskan."); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Telegram tidak dapat diputuskan."); }
    finally { setBusy(false); }
  }
  async function copy() {
    await navigator.clipboard.writeText(code);
    setNotice("Kode penghubung disalin. Kirimkan kode tersebut ke bot Finora.");
  }

  return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
    <div className="flex items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-400/10 text-sky-300"><Bot size={21}/></span><div className="flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-medium">Integrasi Telegram</h2>{settings?.telegram.linked && <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[11px] text-emerald-300">Terhubung</span>}</div><p className="mt-1 text-sm text-slate-400">Hubungkan akun untuk mencatat transaksi dan melihat laporan melalui Telegram.</p>
      {settings?.telegram.linked ? <div className="mt-4"><p className="text-xs text-slate-500">Terhubung {settings.telegram.linkedAt ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(settings.telegram.linkedAt)) : "berhasil"}.</p><button disabled={busy} onClick={unlink} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-rose-400/20 px-3 py-2 text-sm text-rose-300 hover:bg-rose-400/5 disabled:opacity-50"><Unlink size={15}/> Putuskan koneksi</button></div> : <div className="mt-4">
        <button disabled={busy} onClick={createCode} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-3.5 py-2.5 text-sm font-semibold text-[#07120f] hover:bg-emerald-300 disabled:opacity-50"><Link2 size={15}/>{busy ? "Membuat…" : "Buat kode penghubung aman"}</button>
        {code && <div className="mt-4 rounded-lg border border-white/10 bg-[#0a0f14] p-4"><p className="text-xs text-slate-400">Kirim kode ini melalui Telegram dalam 10 menit:</p><code className="mt-2 block break-all text-sm text-emerald-200">/hubungkan {code}</code><button onClick={copy} className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"><Copy size={13}/> Salin kode</button></div>}
      </div>}
    </div></div>
    {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}{notice && <p role="status" className="mt-4 text-sm text-emerald-300">{notice}</p>}
  </section>;
}
