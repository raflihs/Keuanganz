import { NextResponse } from "next/server";
import { generateFinancialContents } from "@/lib/financial-content-service";
import { getJakartaDate, type FinancialContentType } from "@/lib/financial-content";
import { createAdminClient } from "@/lib/supabase/admin";
import { registerTelegramCommands } from "@/lib/telegram";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const date = getJakartaDate();
  const types: FinancialContentType[] = ["daily_wisdom", "daily_tip", "saving_challenge", "financial_motivation", "financial_education"];
  if (new Date(`${date}T12:00:00Z`).getUTCDay() === 0) types.push("weekly_reflection");
  try {
    const result = await generateFinancialContents(createAdminClient(), date, types);
    const telegramCommandsRegistered = await registerTelegramCommands();
    return NextResponse.json({ date, ...result, telegramCommandsRegistered });
  } catch (error) {
    console.error("Scheduled financial content generation failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Content generation failed." }, { status: 500 });
  }
}
