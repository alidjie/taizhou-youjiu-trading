import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

const COOKIE = "youjiu_seo_google_state";
const SECRET = process.env.SEO_OAUTH_STATE_SECRET || "";

function equal(a: string, b: string) {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const error = url.searchParams.get("error");
  const cookie = request.cookies.get(COOKIE)?.value || "";
  const [cookieState, signature] = cookie.split(".");
  const expected = createHmac("sha256", SECRET).update(cookieState || "").digest("hex");
  if (error || !code || !state || !cookieState || !signature || !equal(state, cookieState) || !equal(signature, expected)) {
    const response = NextResponse.redirect(new URL("/crm?seo_google_error=" + encodeURIComponent(error || "oauth_state_invalid"), request.url));
    response.cookies.set(COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/crm/seo/google", maxAge: 0 });
    return response;
  }
  const response = NextResponse.redirect(new URL("/crm?module=seo&seo_google_code=" + encodeURIComponent(code) + "&seo_google_state=" + encodeURIComponent(state), request.url));
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(COOKIE, cookie, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/crm/seo/google", maxAge: 600 });
  return response;
}
