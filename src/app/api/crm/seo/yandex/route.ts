import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ENCRYPTION_KEY = process.env.SEO_TOKEN_ENCRYPTION_KEY || "";
const CRON_SECRET = process.env.CRON_SECRET || "";
const API = "https://api.webmaster.yandex.net/v4";

type Admin = { id: string };
type Integration = { id: string; property_url: string | null; property_id: string | null; settings: Record<string, unknown> };
type Host = { host_id?: string; ascii_host_url?: string; unicode_host_url?: string; verified?: boolean; main_mirror?: string };

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
function key() {
  if (!ENCRYPTION_KEY) throw new Error("SEO_TOKEN_ENCRYPTION_KEY is not configured.");
  const value = Buffer.from(ENCRYPTION_KEY, "base64");
  if (value.length !== 32) throw new Error("SEO_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return value;
}
function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}
function decrypt(value: unknown): string {
  if (!value || typeof value !== "object") throw new Error("Yandex Webmaster token storage is missing.");
  const item = value as Record<string, string | number>;
  if (item.v !== 1 || typeof item.iv !== "string" || typeof item.tag !== "string" || typeof item.data !== "string") throw new Error("Yandex token storage format is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(item.iv, "base64"));
  decipher.setAuthTag(Buffer.from(item.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(item.data, "base64")), decipher.final()]).toString("utf8");
}
async function adminFromRequest(request: NextRequest): Promise<Admin | null> {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || !SERVICE_KEY || !SUPABASE_KEY) return null;
  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token }, cache: "no-store" });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as Admin;
  if (!user.id) return null;
  const profileResponse = await fetch(SUPABASE_URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", {
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY }, cache: "no-store"
  });
  if (!profileResponse.ok) return null;
  const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
  return profiles.some(p => p.role === "admin" && p.is_active) ? user : null;
}
async function db(path: string, init: RequestInit = {}) {
  if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init, headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", ...(init.headers || {}) }, cache: "no-store"
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Database request failed (" + response.status + "): " + body.slice(0, 400));
  return body ? JSON.parse(body) as unknown : null;
}
async function getIntegration(): Promise<Integration | null> {
  const rows = await db("crm_seo_integrations?select=id,property_url,property_id,settings&provider=eq.yandex_webmaster&limit=1") as Integration[];
  return rows[0] || null;
}
async function saveIntegration(userId: string, settings: Record<string, unknown>, propertyUrl: string | null = null, hostId: string | null = null) {
  const current = await getIntegration();
  const payload = {
    provider: "yandex_webmaster", property_url: propertyUrl, property_id: hostId,
    connection_status: "connected", last_error: null, settings,
    ...(current ? {} : { created_by: userId }), updated_at: new Date().toISOString()
  };
  if (current) await db("crm_seo_integrations?id=eq." + current.id, { method: "PATCH", body: JSON.stringify(payload) });
  else await db("crm_seo_integrations", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(payload) });
}
async function yandexGet(token: string, path: string, params: Record<string, string> = {}) {
  const url = API + path + (Object.keys(params).length ? "?" + new URLSearchParams(params).toString() : "");
  const response = await fetch(url, { headers: { Authorization: "OAuth " + token, Accept: "application/json" }, cache: "no-store" });
  const body = await response.text();
  if (!response.ok) throw new Error("Yandex Webmaster API failed (HTTP " + response.status + "): " + body.slice(0, 500));
  try { return JSON.parse(body) as Record<string, unknown>; } catch { throw new Error("Yandex Webmaster returned invalid JSON."); }
}
async function userAndHosts(token: string) {
  const user = await yandexGet(token, "/user");
  const userId = String((user.user as Record<string, unknown> | undefined)?.user_id ?? user.user_id ?? user.uid ?? "");
  if (!userId) throw new Error("Yandex OAuth token validated, but the API did not return a user ID.");
  const result = await yandexGet(token, "/user/" + encodeURIComponent(userId) + "/hosts");
  const hosts = (Array.isArray(result.hosts) ? result.hosts : []) as Host[];
  return { userId, hosts };
}
function day(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}
async function writeLog(status: string, read: number, written: number, error: string | null, host: string, initiatedBy = "manual_admin_sync") {
  await db("crm_seo_sync_logs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
    provider: "yandex_webmaster", sync_type: initiatedBy === "scheduled_cron" ? "scheduled_daily_query_history" : "manual_daily_query_history", status,
    finished_at: new Date().toISOString(), rows_read: read, rows_written: written,
    error_message: error, metadata: { initiated_by: initiatedBy, property_url: host }
  }) });
}
async function sync(token: string, integration: Integration, initiatedBy = "manual_admin_sync") {
  if (!integration.property_id || !integration.property_url) throw new Error("请先绑定已验证的 almcp.com 站点。");
  const current = new Date();
  const end = new Date(current.getTime() - 3 * 86400000);
  const start = new Date(current.getTime() - 90 * 86400000);
  const dateFrom = start.toISOString().slice(0, 10);
  const dateTo = end.toISOString().slice(0, 10);
  const path = "/user/" + encodeURIComponent(String(integration.settings.yandex_user_id)) + "/hosts/" + encodeURIComponent(integration.property_id) + "/search-queries/all/history";
  const result = await yandexGet(token, path, {
    query_indicator: "TOTAL_SHOWS", device_type_indicator: "ALL", date_from: dateFrom, date_to: dateTo
  });
  const indicators = (result.indicators || {}) as Record<string, Array<{ date?: string; value?: number }>>;
  const shows = indicators.TOTAL_SHOWS || [];
  const clicksResult = await yandexGet(token, path, {
    query_indicator: "TOTAL_CLICKS", device_type_indicator: "ALL", date_from: dateFrom, date_to: dateTo
  });
  const positionsResult = await yandexGet(token, path, {
    query_indicator: "AVG_SHOW_POSITION", device_type_indicator: "ALL", date_from: dateFrom, date_to: dateTo
  });
  const clicks = ((clicksResult.indicators || {}) as Record<string, Array<{ date?: string; value?: number }>>).TOTAL_CLICKS || [];
  const positions = ((positionsResult.indicators || {}) as Record<string, Array<{ date?: string; value?: number }>>).AVG_SHOW_POSITION || [];
  const byDate = (rows: Array<{ date?: string; value?: number }>) => new Map(rows.map(row => [day(row.date), Number(row.value || 0)]));
  const clickMap = byDate(clicks), positionMap = byDate(positions);
  const payload = shows.map(row => {
    const date = day(row.date);
    if (!date) return null;
    const impressions = Math.max(0, Math.round(Number(row.value || 0)));
    const clickCount = Math.max(0, Math.round(clickMap.get(date) || 0));
    const position = positionMap.get(date);
    const identity = ["yandex_webmaster", integration.property_url, date];
    return {
      provider: "yandex_webmaster", property_url: integration.property_url, data_date: date,
      query: null, page_url: null, country: null, device: "ALL",
      clicks: clickCount, impressions, ctr: impressions > 0 ? clickCount / impressions : 0,
      average_position: position !== undefined && Number.isFinite(position) ? position : null,
      source_row_hash: createHash("sha256").update(JSON.stringify(identity)).digest("hex"),
      raw_dimensions: { source: "Yandex Webmaster all search queries history", date, device_type: "ALL", impressions, clicks: clickCount, average_show_position: position ?? null }
    };
  }).filter((row): row is NonNullable<typeof row> => row !== null);
  for (let index = 0; index < payload.length; index += 500) {
    await db("crm_seo_search_performance?on_conflict=source_row_hash", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(payload.slice(index, index + 500))
    });
  }
  await db("crm_seo_integrations?id=eq." + integration.id, { method: "PATCH", body: JSON.stringify({
    last_synced_at: new Date().toISOString(), last_sync_status: "success", last_error: null, updated_at: new Date().toISOString()
  }) });
  await writeLog("success", shows.length, payload.length, null, integration.property_url, initiatedBy);
  return { rows_read: shows.length, rows_written: payload.length, date_from: dateFrom, date_to: dateTo };
}
export async function GET(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  if (CRON_SECRET && authorization === "Bearer " + CRON_SECRET) {
    let integration: Integration | null = null;
    try {
      integration = await getIntegration();
      if (!integration?.settings.yandex_oauth_encrypted) return NextResponse.json({ provider: "yandex_webmaster", success: true, skipped: true, reason: "Yandex Webmaster is not connected." });
      if (!integration.property_id || !integration.property_url) return NextResponse.json({ provider: "yandex_webmaster", success: true, skipped: true, reason: "No verified Yandex site is bound yet." });
      const token = decrypt(integration.settings.yandex_oauth_encrypted);
      const result = await sync(token, integration, "scheduled_cron");
      return NextResponse.json({ provider: "yandex_webmaster", success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Scheduled Yandex sync failed.";
      if (integration) await db("crm_seo_integrations?id=eq." + integration.id, { method: "PATCH", body: JSON.stringify({
        last_sync_status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString()
      }) }).catch(() => null);
      if (integration?.property_url) await writeLog("error", 0, 0, message.slice(0, 500), integration.property_url, "scheduled_cron").catch(() => null);
      return fail(message, 502);
    }
  }
  const admin = await adminFromRequest(request);
  if (!admin) return fail("Active CRM administrator access required.", 403);
  try {
    const integration = await getIntegration();
    if (!integration?.settings.yandex_oauth_encrypted) return NextResponse.json({ configured: false, connected: false, sites: [], site: null }, { headers: { "Cache-Control": "no-store" } });
    const token = decrypt(integration.settings.yandex_oauth_encrypted);
    const { userId, hosts } = await userAndHosts(token);
    const sites = hosts.map(host => ({
      host_id: String(host.host_id || ""), url: String(host.ascii_host_url || host.unicode_host_url || ""),
      verified: host.verified !== false
    })).filter(host => host.host_id && host.url);
    return NextResponse.json({
      configured: true, connected: Boolean(integration.property_id), site: integration.property_url,
      sites, token_user_id: userId
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Yandex Webmaster status check failed.";
    return fail(message, 502);
  }
}
export async function POST(request: NextRequest) {
  const admin = await adminFromRequest(request);
  if (!admin) return fail("Active CRM administrator access required.", 403);
  try {
    const body = await request.json() as { action?: string; token?: string; hostId?: string; siteUrl?: string };
    if (body.action === "connect") {
      const token = String(body.token || "").trim();
      if (!token || token.length > 4096) return fail("请输入有效的 Yandex OAuth Token。");
      const { userId, hosts } = await userAndHosts(token);
      const matching = hosts.find(host => {
        const url = String(host.ascii_host_url || host.unicode_host_url || "").toLowerCase().replace(/\/$/, "");
        return url === "https://www.almcp.com" || url === "https://almcp.com" || url === "http://www.almcp.com" || url === "http://almcp.com";
      });
      const safeSettings = {
        yandex_oauth_encrypted: encrypt(token), yandex_user_id: userId,
        token_connected_at: new Date().toISOString(), api_version: "v4"
      };
      const existing = await getIntegration();
      await saveIntegration(admin.id, safeSettings, existing?.property_url || null, existing?.property_id || null);
      return NextResponse.json({
        success: true, sites: hosts.map(host => ({ host_id: String(host.host_id || ""), url: String(host.ascii_host_url || host.unicode_host_url || ""), verified: host.verified !== false })),
        suggested_host_id: matching?.host_id || null
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "bind") {
      const integration = await getIntegration();
      if (!integration?.settings.yandex_oauth_encrypted) return fail("请先连接 Yandex OAuth Token。", 409);
      const token = decrypt(integration.settings.yandex_oauth_encrypted);
      const { userId, hosts } = await userAndHosts(token);
      const host = hosts.find(item => String(item.host_id || "") === String(body.hostId || ""));
      if (!host) return fail("所选站点不属于当前 Yandex Webmaster 授权账号。", 409);
      const siteUrl = String(host.ascii_host_url || host.unicode_host_url || "").toLowerCase().replace(/\/$/, "");
      if (!["https://www.almcp.com", "https://almcp.com", "http://www.almcp.com", "http://almcp.com"].includes(siteUrl)) return fail("只能绑定 almcp.com 已验证站点。", 400);
      if (host.verified === false) return fail("Yandex Webmaster 尚未验证该站点所有权。", 409);
      await saveIntegration(admin.id, { ...integration.settings, yandex_user_id: userId }, siteUrl, String(host.host_id));
      return NextResponse.json({ success: true, site: siteUrl }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "sync") {
      const integration = await getIntegration();
      if (!integration?.settings.yandex_oauth_encrypted) return fail("Yandex Webmaster 尚未连接。", 409);
      const token = decrypt(integration.settings.yandex_oauth_encrypted);
      const result = await sync(token, integration);
      return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    }
    return fail("Unsupported Yandex Webmaster action.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Yandex Webmaster operation failed.";
    const integration = await getIntegration().catch(() => null);
    if (integration) await db("crm_seo_integrations?id=eq." + integration.id, { method: "PATCH", body: JSON.stringify({
      last_sync_status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString()
    }) }).catch(() => null);
    return fail(message, 502);
  }
}
