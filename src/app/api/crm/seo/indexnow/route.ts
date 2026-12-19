import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const INDEXNOW_KEY = process.env.INDEXNOW_API_KEY || "";
const SITE_HOST = "www.almcp.com";
const SITE_ORIGIN = "https://" + SITE_HOST;

type Admin = { id: string; email?: string };

function error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function adminFromRequest(request: NextRequest): Promise<Admin | null> {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "").trim();
  if (!token || !SERVICE_KEY || !SUPABASE_KEY) return null;
  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token }, cache: "no-store"
  });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as Admin;
  if (!user.id) return null;
  const profileResponse = await fetch(SUPABASE_URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", {
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY }, cache: "no-store"
  });
  if (!profileResponse.ok) return null;
  const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
  return profiles.some(profile => profile.role === "admin" && profile.is_active) ? user : null;
}

async function writeLog(status: "success" | "error", submitted: number, message: string | null) {
  if (!SERVICE_KEY) return;
  await fetch(SUPABASE_URL + "/rest/v1/crm_seo_sync_logs", {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      provider: "indexnow",
      sync_type: "url_submission",
      status,
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
      rows_read: submitted,
      rows_written: status === "success" ? submitted : 0,
      error_message: message,
      metadata: { site_host: SITE_HOST, endpoint: "https://api.indexnow.org/indexnow" }
    }),
    cache: "no-store"
  });
}

export async function GET(request: NextRequest) {
  if (!await adminFromRequest(request)) return error("Active CRM administrator access required.", 403);
  return NextResponse.json({ configured: Boolean(INDEXNOW_KEY && /^[a-fA-F0-9-]{8,128}$/.test(INDEXNOW_KEY)) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const admin = await adminFromRequest(request);
  if (!admin) return error("Active CRM administrator access required.", 403);
  if (!INDEXNOW_KEY || !/^[a-fA-F0-9-]{8,128}$/.test(INDEXNOW_KEY)) return error("INDEXNOW_API_KEY is not configured with a valid 8–128 character key.", 503);
  try {
    const body = await request.json() as { urls?: unknown };
    if (!Array.isArray(body.urls) || body.urls.length < 1 || body.urls.length > 100) return error("Submit between 1 and 100 URLs per request.");
    const urls = [...new Set(body.urls.map(value => {
      if (typeof value !== "string") throw new Error("Every URL must be a string.");
      const parsed = new URL(value);
      if (parsed.protocol !== "https:" || parsed.hostname !== SITE_HOST || parsed.username || parsed.password) {
        throw new Error("Only HTTPS URLs on " + SITE_HOST + " can be submitted.");
      }
      parsed.hash = "";
      return parsed.toString();
    }))];
    const keyLocation = SITE_ORIGIN + "/indexnow-key/" + INDEXNOW_KEY;
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: SITE_HOST, key: INDEXNOW_KEY, keyLocation, urlList: urls }),
      cache: "no-store"
    });
    if (response.status !== 200 && response.status !== 202) {
      const details = (await response.text()).slice(0, 400);
      const message = "IndexNow rejected the submission (HTTP " + response.status + "). " + details;
      await writeLog("error", urls.length, message);
      return error(message, 502);
    }
    await writeLog("success", urls.length, null);
    return NextResponse.json({ success: true, submitted: urls.length, accepted: urls.length, status_code: response.status, note: "Submission received; this is not proof of indexing." }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "IndexNow submission failed.";
    return error(message, 400);
  }
}
