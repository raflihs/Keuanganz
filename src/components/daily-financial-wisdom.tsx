"use client";

import { useEffect, useState } from "react";
import { Heart, Lightbulb, RefreshCw, Send } from "lucide-react";

type Wisdom = {
  id: string;
  title: string;
  content: string;
  category: string;
  content_date: string;
};

export function DailyFinancialWisdom() {
  const [wisdom, setWisdom] = useState<Wisdom | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  async function load(next = false) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/financial-content?type=daily_wisdom${next ? "&next=1" : ""}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Kata bijak keuangan tidak dapat dimuat.");
      setWisdom(result.content);
      setFavorite(result.favorite);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kata bijak keuangan tidak dapat dimuat.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/financial-content?type=daily_wisdom", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Kata bijak keuangan tidak dapat dimuat.");
        if (active) {
          setWisdom(result.content);
          setFavorite(result.favorite);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Kata bijak keuangan tidak dapat dimuat.");
      })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  async function toggleFavorite() {
    if (!wisdom || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/financial-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "favorite", contentId: wisdom.id, favorite: !favorite }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Favorit tidak dapat diperbarui.");
      setFavorite(result.favorite);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Favorit tidak dapat diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  const shareUrl = wisdom
    ? `https://t.me/share/url?url=${encodeURIComponent(process.env.NEXT_PUBLIC_APP_URL ?? "https://t.me/")}&text=${encodeURIComponent(`${wisdom.title}\n\n${wisdom.content}`)}`
    : undefined;

  return (
    <article className="overflow-hidden rounded-xl border border-emerald-400/15 bg-gradient-to-br from-emerald-400/[0.08] via-[var(--surface)] to-[var(--surface)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-400/10 text-emerald-300"><Lightbulb size={19}/></span>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-emerald-300">Daily Financial Wisdom</p>
            <h2 className="mt-1 text-base font-semibold text-slate-100">{wisdom?.title ?? "Kata bijak keuangan harian"}</h2>
            {wisdom && <p className="mt-1 text-xs text-slate-500">{wisdom.category} · {new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(new Date(`${wisdom.content_date}T12:00:00+07:00`))}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" disabled={!wisdom || busy} onClick={() => void toggleFavorite()} aria-label={favorite ? "Hapus dari favorit" : "Tambahkan ke favorit"} title={favorite ? "Hapus dari favorit" : "Favorit"} className={`rounded-lg p-2 transition hover:bg-white/[0.06] disabled:opacity-40 ${favorite ? "text-rose-300" : "text-slate-400 hover:text-rose-300"}`}><Heart size={17} fill={favorite ? "currentColor" : "none"}/></button>
          {shareUrl && <a href={shareUrl} target="_blank" rel="noreferrer" aria-label="Bagikan melalui Telegram" title="Bagikan melalui Telegram" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.06] hover:text-sky-300"><Send size={17}/></a>}
          <button type="button" disabled={busy} onClick={() => void load(true)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-400/30 hover:text-emerald-200 disabled:opacity-40"><RefreshCw size={14} className={busy ? "animate-spin" : ""}/> Kutipan berikutnya</button>
        </div>
      </div>
      {error ? <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p> : <blockquote aria-live="polite" className="mt-5 max-w-4xl text-sm leading-7 text-slate-300 sm:text-base">“{wisdom?.content ?? "Memuat kata bijak hari ini…"}”</blockquote>}
    </article>
  );
}
