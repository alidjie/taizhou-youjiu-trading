import { NextRequest, NextResponse } from "next/server";

const locales = ["en", "fr", "de", "es", "ar", "ru", "pt"] as const;
type Locale = typeof locales[number];
const localePattern = /^\/(en|fr|de|es|ar|ru|pt)(?=\/|$)/i;

function detectLocale(request: NextRequest): Locale {
  const accepted = request.headers.get("accept-language") || "";
  for (const language of accepted.split(",").map(value => value.trim().split(";")[0].toLowerCase())) {
    const match = locales.find(locale => language === locale || language.startsWith(locale + "-"));
    if (match) return match;
  }
  return "en";
}

function setLocaleCookie(response: NextResponse, locale: Locale) {
  response.cookies.set("youjiu-locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host"), request.nextUrl.hostname]
    .filter((value): value is string => Boolean(value))
    .flatMap(value => value.split(","))
    .map(value => value.trim().split(":")[0].toLowerCase());

  // Keep the CRM hostname isolated from the public locale router.
  if (hosts.includes("crm.almcp.com")) {
    if (pathname.startsWith("/api") || pathname.startsWith("/_next") || pathname === "/favicon.ico" || /\.[^/]+$/.test(pathname)) return NextResponse.next();
    const destination = request.nextUrl.clone();
    if (pathname === "/") destination.pathname = "/crm";
    else if (!pathname.startsWith("/crm")) destination.pathname = `/crm${pathname}`;
    return NextResponse.rewrite(destination);
  }

  if (pathname.startsWith("/admin") || pathname.startsWith("/crm") || pathname.startsWith("/api") || pathname.startsWith("/_next") || pathname === "/favicon.ico" || /\.[^/]+$/.test(pathname)) return NextResponse.next();

  const match = pathname.match(localePattern);
  if (match) {
    const locale = match[1].toLowerCase() as Locale;
    // English remains canonical without a language prefix.
    if (locale === "en") {
      const destination = request.nextUrl.clone();
      destination.pathname = pathname.replace(localePattern, "") || "/";
      return setLocaleCookie(NextResponse.redirect(destination), "en");
    }
    return setLocaleCookie(NextResponse.next(), locale);
  }

  const saved = request.cookies.get("youjiu-locale")?.value;
  const locale = saved && locales.includes(saved as Locale) ? saved as Locale : detectLocale(request);
  if (locale !== "en") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/" + locale + (pathname === "/" ? "" : pathname);
    return setLocaleCookie(NextResponse.redirect(destination), locale);
  }

  const destination = request.nextUrl.clone();
  destination.pathname = "/en" + (pathname === "/" ? "" : pathname);
  const response = NextResponse.rewrite(destination);
  response.headers.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  response.headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  return setLocaleCookie(response, "en");
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };