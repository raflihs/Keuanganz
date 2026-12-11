"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const { error: updateError } = await createClient().auth.updateUser({ password });
      if (updateError) throw updateError;
      setDone(true);
      setTimeout(() => router.replace("/"), 1200);
    } catch (reason) { console.error("Gagal memperbarui kata sandi:", reason); setError("Tidak dapat memperbarui kata sandi. Silakan coba lagi."); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-screen place-items-center px-4"><div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[#111820] p-8">
    <h1 className="text-2xl font-semibold">Buat kata sandi baru</h1><p className="mt-2 text-sm text-slate-400">Gunakan minimal 8 karakter.</p>
    <form onSubmit={submit} className="mt-6 space-y-4"><input required minLength={8} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3 py-3 outline-none focus:border-emerald-400/50" placeholder="Kata sandi baru"/>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}{done && <p role="status" className="text-sm text-emerald-300">Kata sandi berhasil diperbarui. Mengalihkan…</p>}
      <button disabled={busy} className="w-full rounded-lg bg-emerald-400 py-3 font-semibold text-[#07120f] disabled:opacity-50">{busy ? "Menyimpan…" : "Perbarui kata sandi"}</button>
    </form><Link className="mt-5 inline-block text-sm text-slate-500 hover:text-emerald-300" href="/login">Kembali ke halaman masuk</Link>
  </div></main>;
}
