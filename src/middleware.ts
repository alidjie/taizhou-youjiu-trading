import { NextRequest, NextResponse } from "next/server";

const locales = ["en", "fr", "de", "es", "ar", "ru", "pt"] as const;
type Locale = typeof locales[number];
const localePattern = /^\/(en|fr|de|es|ar|ru|pt)(?=\/|$)/i;

const countryLocale: Record<string, Locale> = {
  FR: "fr", BE: "fr", LU: "fr",
  DE: "de", AT: "de", CH: "de",
  ES: "es", MX: "es", AR: "es", CL: "es", CO: "es", PE: "es", VE: "es", UY: "es", EC: "es", BO: "es", PY: "es", CR: "es", PA: "es", GT: "es", HN: "es", SV: "es", NI: "es", DO: "es",
  AE: "ar", SA: "ar", QA: "ar", KW: "ar", BH: "ar", OM: "ar", JO: "ar", IQ: "ar", EG: "ar", MA: "ar", DZ: "ar", TN: "ar", LY: "ar",
  RU: "ru", BY: "ru", KZ: "ru", KG: "ru", UZ: "ru", TJ: "ru", TM: "ru",
  PT: "pt", BR: "pt", AO: "pt", MZ: "pt"
};

function detectAcceptLanguage(request: NextRequest): Locale {
  const accepted = request.headers.get("accept-language") || "";
  for (const language of accepted.split(",").map(value => value.trim().split(";")[0].toLowerCase())) {
    const match = locales.find(locale => language === locale || language.startsWith(locale + "-"));
    if (match) return match;
  }
  return "en";
}

function detectIpLocale(request: NextRequest): Locale | null {
  const country = (
    request.headers.get("x-vercel-ip-country") ||
    request.headers.get("cf-ipcountry") ||
    ""
  ).trim().toUpperCase();
  return countryLocale[country] || null;
}

function isInfrastructurePath(pathname: string) {
  return pathname.startsWith("/admin") || pathname.startsWith("/api") ||
    pathname.startsWith("/_next") || pathname === "/favicon.ico" || /\.[^/]+$/.test(pathname);
}

function isRscRequest(request: NextRequest) {
  return request.headers.get("RSC") === "1" ||
    request.headers.has("Next-Router-Prefetch") ||
    request.headers.has("Next-Router-State-Tree");
}

function withLocaleHeaders(request: NextRequest, locale: Locale) {
  const headers = new Headers(request.headers);
  headers.set("x-youjiu-locale", locale);
  return headers;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostCandidates = [request.headers.get("host"), request.headers.get("x-forwarded-host"), request.nextUrl.hostname]
    .filter((value): value is string => Boolean(value))
    .flatMap(value => value.split(","))
    .map(value => value.trim().split(":")[0].toLowerCase());

  if (hostCandidates.includes("crm.almcp.com")) {
    if (isInfrastructurePath(pathname)) return NextResponse.next();

    // Public Blog content belongs to the main website, not the CRM app.
    // Redirect Blog links opened from the CRM subdomain to the canonical site
    // while preserving the full path and query string.
    if (/^\/(?:blog|(?:fr|de|es|ar|ru|pt)\/blog)(?:\/|$)/i.test(pathname)) {
      const publicDestination = request.nextUrl.clone();
      publicDestination.protocol = "https:";
      publicDestination.hostname = "www.almcp.com";
      return NextResponse.redirect(publicDestination, 308);
    }

    const destination = request.nextUrl.clone();
    if (pathname === "/") destination.pathname = "/crm";
    else if (!pathname.startsWith("/crm")) destination.pathname = `/crm${pathname}`;
    return NextResponse.rewrite(destination);
  }

  if (isInfrastructurePath(pathname)) return NextResponse.next();

  // Explicit locale URLs always take precedence over saved preference and IP.
  const match = pathname.match(localePattern);
  if (match) {
    const locale = match[1].toLowerCase() as Locale;
    const destination = request.nextUrl.clone();
    destination.pathname = pathname.replace(localePattern, "") || "/";
    const response = NextResponse.rewrite(destination, {
      request: { headers: withLocaleHeaders(request, locale) }
    });
    response.cookies.set("youjiu-locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    response.headers.set("Content-Language", locale);
    response.headers.append("Vary", "Cookie");
    return response;
  }

  const saved = request.cookies.get("youjiu-locale")?.value;
  const validSaved = saved && locales.includes(saved as Locale) ? saved as Locale : null;
  const locale = validSaved || detectIpLocale(request) || detectAcceptLanguage(request);
  const requestHeaders = withLocaleHeaders(request, locale);

  // Flight and prefetch requests must not be redirected to a different URL.
  // The locale is carried in a request header so the server renders the
  // selected language without desynchronizing the App Router state.
  if (isRscRequest(request)) {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    if (!validSaved) response.cookies.set("youjiu-locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    response.headers.set("Content-Language", locale);
    response.headers.append("Vary", "Cookie");
    return response;
  }

  // Only first-time visitors are redirected based on IP/Accept-Language.
  // A saved manual choice is stable and is not repeatedly redirected.
  if (!validSaved && locale !== "en") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/" + locale + (pathname === "/" ? "" : pathname);
    const response = NextResponse.redirect(destination);
    response.cookies.set("youjiu-locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    return response;
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (!validSaved) response.cookies.set("youjiu-locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  response.headers.set("Content-Language", locale);
  response.headers.append("Vary", "Cookie");
  return response;
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };
