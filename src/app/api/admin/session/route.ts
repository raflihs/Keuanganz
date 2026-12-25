import { NextResponse } from "next/server";
import { requireAdmin, AdminAuthorizationError } from "@/lib/supabase/admin-auth";

export async function GET() {
  try {
    const { role } = await requireAdmin("viewer");
    return NextResponse.json({ role });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      return NextResponse.json({ role: null }, { status: 403 });
    }
    return NextResponse.json({ role: null }, { status: 500 });
  }
}
