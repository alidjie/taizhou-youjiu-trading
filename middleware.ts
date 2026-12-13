import { NextRequest, NextResponse } from "next/server";

const locales = ["en", "zh", "fr", "de", "es", "ar", "ru", "pt"] as const;
type Locale = typeof locales[number];
const localePattern = /^\/(en|zh|fr|de|es|ar|ru|pt)(?=\/|$)/i;

// Country-to-language defaults. Countries without a supported YOUJIU language
// fall through to the visitor's Accept-Language header and then English.
const countryLocale: Record<string, Locale> = {
  CN: "zh",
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
  // Vercel provides x-vercel-ip-country at the edge. cf-ipcountry is retained
  // as a fallback for deployments proxied through Cloudflare.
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
  headers.set("accept-language", request.headers.get("accept-language") || "en");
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
    const destination = request.nextUrl.clone();
    if (pathname === "/") destination.pathname = "/crm";
    else if (!pathname.startsWith("/crm")) destination.pathname = `/crm${pathname}`;
    return NextResponse.rewrite(destination);
  }

  if (isInfrastructurePath(pathname)) return NextResponse.next();

  // An explicit locale in the URL always wins over cookies and IP detection.
  const match = pathname.match(localePattern);
  if (match) {
    const locale = match[1].toLowerCase() as Locale;
    const rewrittenPath = pathname.replace(localePattern, "") || "/";
    const destination = request.nextUrl.clone();
    destination.pathname = rewrittenPath;
    const response = NextResponse.rewrite(destination, {
      request: { headers: withLocaleHeaders(request, locale) }
    });
    response.cookies.set("youjiu-locale", locale, {
      path: "/", maxAge: 31536000, sameSite: "lax"
    });
    response.headers.set("Content-Language", locale);
    response.headers.append("Vary", "Cookie");
    return response;
  }

  const saved = request.cookies.get("youjiu-locale")?.value;
  const validSaved = saved && locales.includes(saved as Locale) ? saved as Locale : null;
  // Manual selection is persistent. IP country is used only for first-time
  // visitors; Accept-Language is the fallback when country is unsupported.
  const locale = validSaved || detectIpLocale(request) || detectAcceptLanguage(request);
  const requestHeaders = withLocaleHeaders(request, locale);
  const rsc = isRscRequest(request);

  // Never redirect App Router Flight/prefetch requests: doing so can make the
  // client router commit a 404 while the same URL renders correctly on refresh.
  if (rsc) {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    if (!validSaved) response.cookies.set("youjiu-locale", locale, {
      path: "/", maxAge: 31536000, sameSite: "lax"
    });
    response.headers.set("Content-Language", locale);
    response.headers.append("Vary", "Cookie");
    return response;
  }

  if (!validSaved && locale !== "en") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/" + locale + (pathname === "/" ? "" : pathname);
    const response = NextResponse.redirect(destination);
    response.cookies.set("youjiu-locale", locale, {
      path: "/", maxAge: 31536000, sameSite: "lax"
    });
    return response;
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (!validSaved) response.cookies.set("youjiu-locale", locale, {
    path: "/", maxAge: 31536000, sameSite: "lax"
  });
  response.headers.set("Content-Language", locale);
  response.headers.append("Vary", "Cookie");
  return response;
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };
