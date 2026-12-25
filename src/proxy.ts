import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const { data: maintenance } = await supabase
    .from("maintenance_settings")
    .select("enabled,message,estimated_end_at")
    .eq("id", 1)
    .maybeSingle();
  if (maintenance?.enabled) {
    let isAdmin = false;
    if (user) {
      const { data: role } = await supabase
        .from("admin_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();
      isAdmin = Boolean(role);
    }
    const path = request.nextUrl.pathname;
    const allowed = path === "/maintenance" || path.startsWith("/admin") || path === "/login" || path.startsWith("/api/admin") || path.startsWith("/_next") || path.startsWith("/api/auth");
    if (!isAdmin && !allowed) {
      const maintenanceUrl = request.nextUrl.clone();
      maintenanceUrl.pathname = "/maintenance";
      return NextResponse.redirect(maintenanceUrl);
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
