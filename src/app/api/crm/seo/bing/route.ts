import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const BING_API_KEY = process.env.BING_WEBMASTER_API_KEY || "";
const CRON_SECRET = process.env.CRON_SECRET || "";
const BING_API = "https://ssl.bing.com/webmaster/api.svc/json";

type Admin = { id: string; email?: string };
type Integration = { id: string; property_url: string | null; settings: Record<string, unknown> };

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function adminFromRequest(request: NextRequest): Promise<Admin | null> {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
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

async function db(path: string, init: RequestInit = {}) {
  if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store"
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Database request failed (" + response.status + "): " + body.slice(0, 400));
  return body ? JSON.parse(body) as unknown : null;
}

async function getIntegration(): Promise<Integration | null> {
  const rows = await db("crm_seo_integrations?select=id,property_url,settings&provider=eq.bing_webmaster&limit=1") as Integration[];
  return rows[0] || null;
}

async function bingGet(method: string, params: Record<string, string> = {}) {
  if (!BING_API_KEY) throw new Error("BING_WEBMASTER_API_KEY is not configured in the server environment.");
  const query = new URLSearchParams({ ...params, apikey: BING_API_KEY });
  const response = await fetch(BING_API + "/" + method + "?" + query.toString(), { cache: "no-store" });
  const text = await response.text();
  if (!response.ok) throw new Error("Bing Webmaster API " + method + " failed (HTTP " + response.status + "): " + text.slice(0, 400));
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error("Bing Webmaster API returned an unreadable JSON response."); }
  if (parsed && typeof parsed === "object" && "Message" in parsed) {
    const value = parsed as { Message?: string };
    if (value.Message) throw new Error("Bing Webmaster API: " + value.Message);
  }
  return parsed;
}

function unwrap(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    if (Array.isArray(row.d)) return row.d;
    if (Array.isArray(row.value)) return row.value;
  }
  return [];
}

function parseBingDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const dotNet = value.match(/^\/Date\((\d+)/);
  const date = dotNet ? new Date(Number(dotNet[1])) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

async function saveIntegration(propertyUrl: string, userId: string) {
  const current = await getIntegration();
  const payload = {
    provider: "bing_webmaster", property_url: propertyUrl, property_id: null,
    connection_status: "connected", last_error: null,
    settings: { api_mode: "json_http_rest", site_verified: true },
    created_by: userId, updated_at: new Date().toISOString()
  };
  if (current) {
    await db("crm_seo_integrations?id=eq." + current.id, { method: "PATCH", body: JSON.stringify(payload) });
  } else {
    await db("crm_seo_integrations", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(payload) });
  }
}

async function syncBing(propertyUrl: string, userId: string, initiatedBy = "manual_admin_sync") {
  const result = await bingGet("GetRankAndTrafficStats", { siteUrl: propertyUrl });
  const rows = unwrap(result) as Array<Record<string, unknown>>;
  const payload = rows.map(row => {
    const date = parseBingDate(row.Date ?? row.date);
    if (!date) return null;
    const clicks = Math.max(0, Math.round(Number(row.Clicks ?? row.clicks ?? 0)));
    const impressions = Math.max(0, Math.round(Number(row.Impressions ?? row.impressions ?? 0)));
    const positionRaw = row.AvgPosition ?? row.AveragePosition ?? row.average_position;
    const position = positionRaw === undefined || positionRaw === null ? null : Number(positionRaw);
    const identity = ["bing_webmaster", propertyUrl, date];
    return {
      provider: "bing_webmaster", property_url: propertyUrl, data_date: date,
      query: null, page_url: null, country: null, device: null, clicks, impressions,
      ctr: impressions > 0 ? clicks / impressions : 0,
      average_position: position !== null && Number.isFinite(position) ? position : null,
      source_row_hash: createHash("sha256").update(JSON.stringify(identity)).digest("hex"),
      raw_dimensions: { source: "GetRankAndTrafficStats", date, clicks, impressions, ...(position !== null && Number.isFinite(position) ? { average_position: position } : {}) }
    };
  }).filter((row): row is NonNullable<typeof row> => row !== null);

  for (let index = 0; index < payload.length; index += 500) {
    await db("crm_seo_search_performance?on_conflict=source_row_hash", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(payload.slice(index, index + 500))
    });
  }

  const integration = await getIntegration();
  if (integration) {
    await db("crm_seo_integrations?id=eq." + integration.id, {
      method: "PATCH",
      body: JSON.stringify({ last_synced_at: new Date().toISOString(), last_sync_status: "success", last_error: null, updated_at: new Date().toISOString() })
    });
  } else {
    await saveIntegration(propertyUrl, userId);
  }
  await db("crm_seo_sync_logs", {
    method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      provider: "bing_webmaster", sync_type: initiatedBy === "scheduled_cron" ? "scheduled_daily_traffic" : "manual_daily_traffic",
      status: "success", finished_at: new Date().toISOString(),
      rows_read: rows.length, rows_written: payload.length, error_message: null,
      metadata: { initiated_by: initiatedBy, property_url: propertyUrl, api_mode: "json_http_rest" }
    })
  });
  return { rows_read: rows.length, rows_written: payload.length, property_url: propertyUrl };
}

export async function GET(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  if (CRON_SECRET && authorization === "Bearer " + CRON_SECRET) {
    let integration: Integration | null = null;
    try {
      if (!BING_API_KEY) return NextResponse.json({ provider: "bing_webmaster", success: true, skipped: true, reason: "BING_WEBMASTER_API_KEY is not configured." });
      integration = await getIntegration();
      if (!integration?.property_url) return NextResponse.json({ provider: "bing_webmaster", success: true, skipped: true, reason: "No verified Bing site is bound yet." });
      const result = await syncBing(integration.property_url, "scheduled_cron", "scheduled_cron");
      return NextResponse.json({ provider: "bing_webmaster", success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Scheduled Bing sync failed.";
      if (integration) await db("crm_seo_integrations?id=eq." + integration.id, { method: "PATCH", body: JSON.stringify({ last_sync_status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() }) }).catch(() => null);
      await db("crm_seo_sync_logs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
        provider: "bing_webmaster", sync_type: "scheduled_daily_traffic", status: "error",
        finished_at: new Date().toISOString(), rows_read: 0, rows_written: 0,
        error_message: message.slice(0, 500), metadata: { initiated_by: "scheduled_cron" }
      }) }).catch(() => null);
      return fail(message, 502);
    }
  }
  const admin = await adminFromRequest(request);
  if (!admin) return fail("Active CRM administrator access required.", 403);
  try {
    if (!BING_API_KEY) return NextResponse.json({ configured: false, connected: false, site: null, sites: [] }, { headers: { "Cache-Control": "no-store" } });
    const sites = unwrap(await bingGet("GetUserSites")).map(value => {
      if (typeof value === "string") return value;
      if (value && typeof value === "object") {
        const row = value as Record<string, unknown>;
        return String(row.Url ?? row.SiteUrl ?? row.url ?? row.siteUrl ?? "");
      }
      return "";
    }).filter(Boolean);
    const integration = await getIntegration();
    return NextResponse.json({
      configured: true, connected: Boolean(integration?.property_url),
      site: integration?.property_url || null, sites
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bing Webmaster status check failed.";
    return fail(message, 502);
  }
}

export async function POST(request: NextRequest) {
  const admin = await adminFromRequest(request);
  if (!admin) return fail("Active CRM administrator access required.", 403);
  try {
    const body = await request.json() as { action?: string; siteUrl?: string };
    if (body.action === "bind") {
      const siteUrl = String(body.siteUrl || "").trim();
      const parsed = new URL(siteUrl);
      if (parsed.protocol !== "https:" || !["www.almcp.com", "almcp.com"].includes(parsed.hostname)) {
        return fail("Only the verified HTTPS almcp.com property can be connected.");
      }
      const sites = unwrap(await bingGet("GetUserSites"));
      const allowed = sites.some(value => {
        if (typeof value === "string") return value.replace(/\/$/, "") === siteUrl.replace(/\/$/, "");
        if (value && typeof value === "object") {
          const row = value as Record<string, unknown>;
          return String(row.Url ?? row.SiteUrl ?? row.url ?? row.siteUrl ?? "").replace(/\/$/, "") === siteUrl.replace(/\/$/, "");
        }
        return false;
      });
      if (!allowed) return fail("The almcp.com property was not found in this Bing Webmaster account. Verify the site in Bing Webmaster Tools first.", 409);
      await saveIntegration(siteUrl, admin.id);
      return NextResponse.json({ success: true, site: siteUrl }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "sync") {
      const integration = await getIntegration();
      const siteUrl = integration?.property_url || String(body.siteUrl || "").trim();
      if (!siteUrl) return fail("Bind the verified almcp.com property before syncing.");
      const parsed = new URL(siteUrl);
      if (parsed.protocol !== "https:" || !["www.almcp.com", "almcp.com"].includes(parsed.hostname)) return fail("Only the verified HTTPS almcp.com property can be synced.");
      const result = await syncBing(siteUrl, admin.id);
      return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    }
    return fail("Unsupported Bing Webmaster action.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bing Webmaster operation failed.";
    return fail(message, 502);
  }
}
