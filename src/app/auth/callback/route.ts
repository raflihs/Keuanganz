import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  if (code) {
    const supabase = await createClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      const localNext = next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/";
      if (!error) return NextResponse.redirect(new URL(localNext, url.origin));
    }
  }
  return NextResponse.redirect(new URL("/login?error=auth_callback", url.origin));
}
