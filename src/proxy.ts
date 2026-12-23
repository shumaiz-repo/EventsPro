import { NextResponse, type NextRequest } from "next/server";
import { productHost, registerHost, siteUrl, slugFromHost } from "@/lib/address";

/** What an event's own address may show. Everything else belongs to the main address. */
const GUEST_PATHS = ["/rsvp/", "/add-me/", "/api/rsvp/", "/api/self-add/"];

export function proxy(req: NextRequest) {
  // The product page and the short registration address have their own names. Everything else on them goes to the app.
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))?.split(",")[0].trim().toLowerCase();
  if (host && (host === productHost() || host === registerHost())) {
    if (req.method !== "GET" && req.method !== "HEAD") return NextResponse.json({ code: "NOT_FOUND", message: "Not found." }, { status: 404 });
    if (host === registerHost()) return NextResponse.redirect(`${siteUrl()}/register`);
    if (req.nextUrl.pathname === "/") return NextResponse.rewrite(new URL("/product", req.url));
    return NextResponse.redirect(`${siteUrl()}${req.nextUrl.pathname}${req.nextUrl.search}`);
  }
  const slug = slugFromHost(req.headers.get("host"));
  if (slug === null) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  // Links hold their own secret token, so they keep working after an event changes its name.
  if (GUEST_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (pathname === "/") return NextResponse.rewrite(new URL(`/e/${encodeURIComponent(slug)}`, req.url));
  if (req.method !== "GET" && req.method !== "HEAD") return NextResponse.json({ code: "NOT_FOUND", message: "Not found." }, { status: 404 });
  return NextResponse.redirect(`${siteUrl()}${pathname}${search}`);
}

export const config = {
  matcher: ["/((?!_next/|icon|apple-icon|favicon|manifest.webmanifest).*)"],
};
