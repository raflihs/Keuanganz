import { NextResponse } from "next/server";
import { ensureMonthlyWrapped } from "@/lib/monthly-wrapped-service";
import { jakartaDate } from "@/lib/monthly-wrapped";
import { parseFeaturePreferences } from "@/lib/feature-preferences";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

function previousMonth(today: string) {
  const date = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const today = jakartaDate(new Date());
  if (!today.endsWith("-01")) return NextResponse.json({ skipped: true, reason: "Monthly summaries are generated on the first day of each month." });
  const month = previousMonth(today);
  try {
    const admin = createAdminClient();
    const userIds = new Set<string>();
    const start = new Date(`${month}-01T00:00:00+07:00`).toISOString();
    const nextMonth = new Date(`${today}T00:00:00+07:00`).toISOString();
    for (let offset = 0; offset < 10000; offset += 1000) {
      const { data, error } = await admin.from("transactions").select("user_id")
        .eq("status", "active").eq("counts_toward_personal_totals", true).gte("occurred_at", start).lt("occurred_at", nextMonth)
        .order("user_id").range(offset, offset + 999);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) userIds.add(row.user_id);
      if ((data?.length ?? 0) < 1000) break;
      if (offset === 9000) throw new Error("Lebih dari 10.000 transaksi ditemukan untuk Monthly Wrapped.");
    }
    const enabledUserIds = new Set<string>();
    const ids = [...userIds];
    for (let offset = 0; offset < ids.length; offset += 100) {
      const { data: profiles, error } = await admin.from("profiles").select("user_id,feature_preferences")
        .in("user_id", ids.slice(offset, offset + 100));
      if (error) throw new Error(error.message);
      for (const profile of profiles ?? []) {
        if (parseFeaturePreferences(profile.feature_preferences).monthly_wrapped) enabledUserIds.add(profile.user_id);
      }
    }
    for (const userId of enabledUserIds) {
      await ensureMonthlyWrapped(admin, userId, month);
    }
    return NextResponse.json({ month, usersProcessed: enabledUserIds.size });
  } catch (error) {
    console.error("Scheduled Monthly Wrapped generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Monthly Wrapped generation failed." }, { status: 500 });
  }
}
