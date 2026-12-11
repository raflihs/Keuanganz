"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function AuthForm({ mode }: { mode: "login" | "register" | "forgot" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const supabase = createClient();
      if (mode === "login") {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
        router.replace("/");
        router.refresh();
      } else if (mode === "register") {
        const { data, error: authError } = await supabase.auth.signUp({ email, password });
        if (authError) throw authError;
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          setNotice("Periksa email Anda untuk mengonfirmasi pendaftaran.");
        }
      } else {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        });
        if (authError) throw authError;
        setNotice("Jika email terdaftar, tautan reset akan segera dikirim.");
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      console.error("Permintaan autentikasi gagal:", reason);
      setError(message.toLowerCase().includes("invalid login credentials")
        ? "Email atau kata sandi tidak sesuai."
        : message.toLowerCase().includes("user already registered")
          ? "Alamat email sudah terdaftar."
          : message.toLowerCase().includes("email not confirmed")
            ? "Konfirmasi email Anda terlebih dahulu."
            : "Permintaan tidak dapat diproses. Silakan coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "login" ? "Selamat datang kembali" : mode === "register" ? "Buat akun Anda" : "Atur ulang kata sandi";
  return <main className="grid min-h-screen place-items-center px-4 py-10">
    <div className="w-full max-w-[410px] rounded-2xl border border-[var(--border)] bg-[#111820] p-7 shadow-2xl shadow-black/20 sm:p-9">
      <Link href="/" className="mb-9 inline-flex items-center gap-2 text-lg font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-emerald-400/10 text-emerald-300">F</span>Finora</Link>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-slate-400">{mode === "login" ? "Masuk untuk melihat dasbor keuangan pribadi Anda." : mode === "register" ? "Mulai kelola keuangan Anda dengan lebih jelas." : "Kami akan mengirim tautan aman untuk mengatur ulang kata sandi."}</p>
      <form onSubmit={submit} className="mt-7 space-y-4">
        <label className="block text-sm text-slate-300">Alamat email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3.5 py-3 text-sm outline-none transition focus:border-emerald-400/50" placeholder="nama@contoh.com"/></label>
        {mode !== "forgot" && <label className="block text-sm text-slate-300">Kata sandi<input required type="password" minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#0a0f14] px-3.5 py-3 text-sm outline-none transition focus:border-emerald-400/50" placeholder="Minimal 8 karakter"/></label>}
        {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/5 px-3 py-2 text-sm text-rose-300">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-sm text-emerald-200">{notice}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-emerald-400 py-3 text-sm font-semibold text-[#07120f] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60">{busy ? "Mohon tunggu…" : mode === "login" ? "Masuk" : mode === "register" ? "Buat akun" : "Kirim tautan reset"}</button>
      </form>
      <div className="mt-6 flex justify-between gap-3 text-sm text-slate-500">
        {mode !== "login" && <Link href="/login" className="hover:text-emerald-300">Masuk</Link>}
        {mode === "login" && <Link href="/forgot-password" className="ml-auto hover:text-emerald-300">Lupa kata sandi?</Link>}
        {mode !== "register" && <Link href="/register" className="hover:text-emerald-300">Buat akun</Link>}
      </div>
    </div>
  </main>;
}
