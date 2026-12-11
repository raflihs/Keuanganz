"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function RealtimeSync({ userId }: { userId: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) return;
    const supabase = createClient();
    const channel = supabase.channel(`finora-transactions-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions", filter: `user_id=eq.${userId}` }, () => {
        router.refresh();
        window.dispatchEvent(new Event("finora:transactions-changed"));
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.error(`Finora realtime subscription ${status.toLowerCase()}.`);
      });
    return () => { void supabase.removeChannel(channel); };
  }, [router, userId]);
  return null;
}
