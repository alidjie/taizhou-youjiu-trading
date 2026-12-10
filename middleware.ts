import { NextRequest, NextResponse } from "next/server";

const locales = ["en", "zh", "fr", "de", "es", "ar", "ru", "pt"] as const;
type Locale = typeof locales[number];
const localePattern = /^\/(en|zh|fr|de|es|ar|ru|pt)(?=\/|$)/i;

function detectLocale(request: NextRequest): Locale {
  const accepted = request.headers.get("accept-language") || "";
  for (const language of accepted.split(",").map(value => value.trim().split(";")[0].toLowerCase())) {
    const match = locales.find(locale => language === locale || language.startsWith(locale + "-"));
    if (match) return match;
  }
  return "en";
}

function isInfrastructurePath(pathname: string) {
  return pathname.startsWith("/admin") || pathname.startsWith("/api") ||
    pathname.startsWith("/_next") || pathname === "/favicon.ico" || /\.[^/]+$/.test(pathname);
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostCandidates = [request.headers.get("host"), request.headers.get("x-forwarded-host"), request.nextUrl.hostname]
    .filter((value): value is string => Boolean(value))
    .flatMap(value => value.split(","))
    .map(value => value.trim().split(":")[0].toLowerCase());

  if (hostCandidates.includes("crm.almcp.com")) {
    if (isInfrastructurePath(pathname)) return NextResponse.next();
    const destination = request.nextUrl.clone();
    if (pathname === "/") destination.pathname = "/crm";
    else if (!pathname.startsWith("/crm")) destination.pathname = `/crm${pathname}`;
    return NextResponse.rewrite(destination);
  }

  if (isInfrastructurePath(pathname)) return NextResponse.next();

  const match = pathname.match(localePattern);
  if (match) {
    const locale = match[1].toLowerCase() as Locale;
    const rewrittenPath = pathname.replace(localePattern, "") || "/";
    const destination = request.nextUrl.clone();
    destination.pathname = rewrittenPath;
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-youjiu-locale", locale);
    const response = NextResponse.rewrite(destination, { request: { headers: requestHeaders } });
    response.cookies.set("youjiu-locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    response.headers.set("Content-Language", locale);
    return response;
  }

  const saved = request.cookies.get("youjiu-locale")?.value;
  const locale = saved && locales.includes(saved as Locale) ? saved as Locale : detectLocale(request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-youjiu-locale", locale);

  if (locale !== "en") {
    // Next.js App Router sends RSC requests for client-side <Link> navigation.
    // Redirecting those internal data requests can desynchronize the router and
    // produce a 404 even though browser back restores the rendered page.
    // Rewrite RSC requests in place; use a canonical locale URL for document requests.
    const isRscRequest = request.headers.get("RSC") === "1" ||
      request.headers.has("Next-Router-Prefetch") ||
      request.headers.has("Next-Router-State-Tree");
    if (isRscRequest) {
      // Keep the URL and App Router's Flight request on the same route.
      // The locale is passed only through request headers; rewriting an RSC
      // request to the same pathname can make the client router reconcile a
      // different middleware route state and surface a transient 404.
      const response = NextResponse.next({ request: { headers: requestHeaders } });
      response.headers.set("Content-Language", locale);
      return response;
    }
    const destination = request.nextUrl.clone();
    destination.pathname = "/" + locale + (pathname === "/" ? "" : pathname);
    return NextResponse.redirect(destination);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Language", "en");
  return response;
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };
