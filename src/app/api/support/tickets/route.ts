import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const ticketSchema = z.object({
  category: z.enum(["account","transaction","telegram","billing","bug","other"]),
  subject: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(3000),
});

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  const { data: tickets } = await supabase.from("support_tickets").select("id,ticket_number,category,subject,description,priority,status,first_response_at,resolved_at,closed_at,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
  return NextResponse.json({ tickets: tickets ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Basis data belum dikonfigurasi." }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  const parsed = ticketSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data tiket tidak valid." }, { status: 400 });
  const ticketNumber = `FIN-${Date.now().toString(36).toUpperCase()}-${user.id.slice(0, 4).toUpperCase()}`;
  const { data: ticket, error } = await supabase.from("support_tickets").insert({
    ticket_number: ticketNumber,
    user_id: user.id,
    category: parsed.data.category,
    subject: parsed.data.subject,
    description: parsed.data.description,
  }).select("id,ticket_number,status,created_at").single();
  if (error) throw error;
  await supabase.from("support_ticket_messages").insert({
    ticket_id: ticket.id,
    sender_id: user.id,
    sender_role: "user",
    message: parsed.data.description,
  });
  return NextResponse.json({ ticket }, { status: 201 });
}
