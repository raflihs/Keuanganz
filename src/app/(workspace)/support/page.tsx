"use client";

import { useEffect, useState } from "react";
import { LifeBuoy, Send } from "lucide-react";

type Ticket = { id: string; ticket_number: string; category: string; subject: string; status: string; created_at: string };

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [category, setCategory] = useState("account");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/support/tickets", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (active) setTickets(result.tickets ?? []);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function createTicket() {
    setMessage("");
    const response = await fetch("/api/support/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, subject, description }),
    });
    const result = await response.json();
    if (!response.ok) setMessage(result.error ?? "Tiket gagal dibuat.");
    else {
      setMessage(`Tiket ${result.ticket.ticket_number} berhasil dibuat.`);
      setSubject("");
      setDescription("");
      setTickets((current) => [{
        id: result.ticket.id,
        ticket_number: result.ticket.ticket_number,
        category,
        subject,
        status: result.ticket.status,
        created_at: result.ticket.created_at,
      }, ...current]);
    }
  }

  return (
    <div className="space-y-5">
      <div><p className="text-xs uppercase tracking-[0.16em] text-emerald-300">Dukungan pengguna</p><h1 className="mt-1 text-xl font-semibold">Pusat Bantuan</h1></div>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="flex items-center gap-2 font-medium"><LifeBuoy size={16}/> Buat tiket bantuan</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-xs text-slate-400">Kategori<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[#0c1117] px-3 py-2 text-sm text-slate-200"><option value="account">Akuntansi akun</option><option value="transaction">Transaksi</option><option value="telegram">Telegram</option><option value="billing">Tagihan</option><option value="bug">Bug</option><option value="other">Lainnya</option></select></label>
          <label className="text-xs text-slate-400">Subjek<input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={120} className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[#0c1117] px-3 py-2 text-sm text-slate-200"/></label>
          <label className="text-xs text-slate-400 md:col-span-2">Deskripsi<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={3000} rows={5} className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[#0c1117] px-3 py-2 text-sm text-slate-200"/></label>
        </div>
        {message && <p role="status" className="mt-3 text-xs text-slate-300">{message}</p>}
        <button type="button" onClick={() => void createTicket()} disabled={subject.trim().length < 3 || description.trim().length < 10} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#07120f] disabled:opacity-50"><Send size={14}/> Buat Tiket</button>
      </section>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"><h2 className="font-medium">Tiket saya</h2>{loading && <p className="mt-3 text-sm text-slate-500">Memuat tiket…</p>}<div className="mt-3 space-y-2">{tickets.map((ticket) => <article key={ticket.id} className="rounded-lg border border-white/[0.06] p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-medium">{ticket.ticket_number} · {ticket.subject}</p><p className="mt-1 text-xs text-slate-500">{ticket.category}</p></div><span className="rounded-full bg-white/10 px-2 py-1 text-xs text-slate-300">{ticket.status}</span></div></article>)}</div>{!loading && !tickets.length && <p className="mt-3 text-sm text-slate-500">Belum ada tiket bantuan.</p>}</section>
    </div>
  );
}
