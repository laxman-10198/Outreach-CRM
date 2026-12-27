import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/server/lib/jwt";

/**
 * First line of defence: rejects unauthenticated requests and cross-site
 * mutations before they reach a route. Route handlers still verify the session
 * and role themselves (see server/lib/api.ts) — this is not the only check.
 */
const PUBLIC_PAGES = ["/", "/login", "/forgot-password", "/unsubscribed", "/cookies", "/privacy", "/terms", "/help"];
const PUBLIC_API = ["/api/auth/login", "/api/auth/forgot-password", "/api/auth/reset-password", "/api/webhooks/", "/api/track/", "/api/unsubscribe/", "/api/health", "/api/pay/"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const isPublic = isApi ? PUBLIC_API.some((p) => pathname.startsWith(p)) : PUBLIC_PAGES.some((p) => pathname === p) || pathname.startsWith("/pay/");

  // CSRF: browsers always send Origin on cross-site POST/PATCH/DELETE. Webhooks are server-to-server and signed.
  if (isApi && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !pathname.startsWith("/api/webhooks/") && !pathname.startsWith("/api/unsubscribe/")) {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) {
      return NextResponse.json({ error: "Cross-site request blocked" }, { status: 403 });
    }
  }

  const session = isPublic && pathname !== "/login" ? null : await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === "/login" && session) return NextResponse.redirect(new URL("/dashboard", req.url));
  if (isPublic || session) return NextResponse.next();
  if (isApi) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const url = new URL("/login", req.url);
  if (pathname !== "/") url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt)$).*)"],
};
