import { NextRequest, NextResponse } from "next/server";
import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 60;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID || "";
const CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET || "";
const REDIRECT_URI = process.env.GOOGLE_OAUTH_REDIRECT_URI || "https://crm.almcp.com/api/crm/seo/google/callback";
const STATE_SECRET = process.env.SEO_OAUTH_STATE_SECRET || "";
const ENCRYPTION_KEY = process.env.SEO_TOKEN_ENCRYPTION_KEY || "";
const COOKIE = "youjiu_seo_google_state";
const SCOPES = [
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/analytics.readonly"
].join(" ");

type Admin = { id: string; email?: string };
type Integration = { id: string; provider: string; property_url: string | null; property_id: string | null; settings: Record<string, unknown> };

function jsonError(message: string, status = 400) { return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } }); }
function encryptionKey() {
  if (!ENCRYPTION_KEY) throw new Error("SEO_TOKEN_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(ENCRYPTION_KEY, "base64");
  if (key.length !== 32) throw new Error("SEO_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return key;
}
function encrypt(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: ciphertext.toString("base64") };
}
function decrypt(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") throw new Error("Google token storage is missing.");
  const item = value as Record<string, string | number>;
  if (item.v !== 1 || typeof item.iv !== "string" || typeof item.tag !== "string" || typeof item.data !== "string") throw new Error("Google token storage format is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(item.iv, "base64"));
  decipher.setAuthTag(Buffer.from(item.tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(item.data, "base64")), decipher.final()]).toString("utf8"));
}
function signState(value: string) { return createHmac("sha256", STATE_SECRET).update(value).digest("hex"); }
function safeEqual(a: string, b: string) {
  const aa = Buffer.from(a); const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}
async function adminFromRequest(request: NextRequest): Promise<Admin | null> {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || !SERVICE_KEY || !SUPABASE_KEY) return null;
  const headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + token };
  const userRes = await fetch(SUPABASE_URL + "/auth/v1/user", { headers, cache: "no-store" });
  if (!userRes.ok) return null;
  const user = await userRes.json() as Admin;
  if (!user.id) return null;
  const profileRes = await fetch(SUPABASE_URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", {
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY }, cache: "no-store"
  });
  if (!profileRes.ok) return null;
  const profiles = await profileRes.json() as Array<{ role: string; is_active: boolean }>;
  return profiles.some(p => p.role === "admin" && p.is_active) ? user : null;
}
async function db(path: string, init: RequestInit = {}) {
  if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store"
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Database request failed (" + response.status + "): " + body.slice(0, 500));
  return body ? JSON.parse(body) as unknown : null;
}
async function getIntegration(provider: string): Promise<Integration | null> {
  const rows = await db("crm_seo_integrations?select=id,provider,property_url,property_id,settings&provider=eq." + encodeURIComponent(provider) + "&limit=1") as Integration[];
  return rows[0] || null;
}
async function saveIntegration(provider: string, propertyUrl: string | null, propertyId: string | null, settings: Record<string, unknown>, userId?: string) {
  const existing = await getIntegration(provider);
  const payload = { provider, property_url: propertyUrl, property_id: propertyId, connection_status: "connected", last_error: null, settings, ...(userId ? { created_by: userId } : {}), updated_at: new Date().toISOString() };
  if (existing) {
    await db("crm_seo_integrations?id=eq." + existing.id, { method: "PATCH", body: JSON.stringify(payload) });
  } else {
    await db("crm_seo_integrations", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(payload) });
  }
}
async function googleToken(integration: Integration) {
  const stored = decrypt(integration.settings.google_oauth_encrypted);
  let accessToken = String(stored.access_token || "");
  const expiresAt = Number(stored.expires_at || 0);
  if (!accessToken || expiresAt < Date.now() + 60000) {
    const refreshToken = String(stored.refresh_token || "");
    if (!refreshToken) throw new Error("Google refresh token is missing. Reconnect the Google account.");
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" }),
      cache: "no-store"
    });
    const result = await response.json() as { access_token?: string; expires_in?: number; error_description?: string };
    if (!response.ok || !result.access_token) throw new Error(result.error_description || "Google access token refresh failed.");
    accessToken = result.access_token;
    const next = { ...stored, access_token: accessToken, expires_at: Date.now() + Number(result.expires_in || 3600) * 1000 };
    await db("crm_seo_integrations?id=eq." + integration.id, { method: "PATCH", body: JSON.stringify({ settings: { ...integration.settings, google_oauth_encrypted: encrypt(next) }, updated_at: new Date().toISOString() }) });
  }
  return accessToken;
}


async function writeSyncLog(provider: string, syncType: string, status: string, rowsRead: number, rowsWritten: number, errorMessage: string | null = null, initiatedBy = "manual_admin_sync") {
  await db("crm_seo_sync_logs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
    provider, sync_type: syncType, status, finished_at: new Date().toISOString(),
    rows_read: rowsRead, rows_written: rowsWritten, error_message: errorMessage,
    metadata: { initiated_by: initiatedBy }
  }) });
}
async function syncSearchConsole(integration: Integration, initiatedBy = "manual_admin_sync") {
  if (!integration.property_url) throw new Error("先选择并绑定一个 Search Console 站点。");
  const accessToken = await googleToken(integration);
  const end = new Date(Date.now() - 3 * 86400000);
  const start = new Date(Date.now() - 90 * 86400000);
  const iso = (d: Date) => d.toISOString().slice(0,10);
  const startDate = iso(start), endDate = iso(end);
  let startRow = 0, rowsRead = 0, rowsWritten = 0;
  const all: Array<Record<string, unknown>> = [];
  do {
    const url = "https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(integration.property_url) + "/searchAnalytics/query";
    const response = await fetch(url, {
      method: "POST", headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["date","query","page","country","device"], rowLimit: 25000, startRow }),
      cache: "no-store"
    });
    const result = await response.json() as { rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }>; error?: { message?: string } };
    if (!response.ok) throw new Error(result.error?.message || "Search Console Search Analytics API failed.");
    const rows = result.rows || [];
    rowsRead += rows.length;
    for (const row of rows) {
      const [date, query, page, country, device] = row.keys || [];
      const identity = [integration.property_url,date,query,page,country,device];
      const hash = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
      all.push({
        provider: "google_search_console", property_url: integration.property_url, data_date: date,
        query, page_url: page, country, device, clicks: Math.round(row.clicks || 0),
        impressions: Math.round(row.impressions || 0), ctr: row.ctr || 0,
        average_position: row.position || null, source_row_hash: hash,
        raw_dimensions: { date, query, page, country, device }
      });
    }
    startRow += rows.length;
    if (rows.length < 25000 || startRow >= 100000) break;
  } while (true);
  for (let i=0;i<all.length;i+=500) {
    const batch=all.slice(i,i+500);
    await db("crm_seo_search_performance?on_conflict=source_row_hash", {
      method:"POST", headers:{ Prefer:"resolution=merge-duplicates,return=minimal" }, body:JSON.stringify(batch)
    });
    rowsWritten += batch.length;
  }
  await db("crm_seo_integrations?id=eq."+integration.id, { method:"PATCH", body:JSON.stringify({
    last_synced_at:new Date().toISOString(),last_sync_status:rowsRead>=100000?"partial":"success",
    last_error:null,updated_at:new Date().toISOString()
  })});
  await writeSyncLog("google_search_console",initiatedBy === "scheduled_cron" ? "scheduled_90_day" : "manual_90_day",rowsRead>=100000?"partial":"success",rowsRead,rowsWritten,rowsRead>=100000?"GSC API row cap reached; run another sync or narrow the date range.":null,initiatedBy);
  return { rows_read:rowsRead,rows_written:rowsWritten,start_date:startDate,end_date:endDate,partial:rowsRead>=100000 };
}
async function syncAnalytics(integration: Integration, initiatedBy = "manual_admin_sync") {
  if (!integration.property_id) throw new Error("先选择并绑定一个 GA4 Property。");
  const accessToken = await googleToken(integration);
  const response = await fetch("https://analyticsdata.googleapis.com/v1beta/"+integration.property_id+":runReport", {
    method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
    body:JSON.stringify({
      dateRanges:[{startDate:"90daysAgo",endDate:"yesterday"}],
      dimensions:[{name:"date"},{name:"landingPagePlusQueryString"}],
      metrics:[{name:"sessions"},{name:"totalUsers"},{name:"screenPageViews"},{name:"conversions"}],
      limit:"100000"
    }),cache:"no-store"
  });
  const result=await response.json() as {
    rows?:Array<{dimensionValues?:Array<{value?:string}>;metricValues?:Array<{value?:string}>}>;
    rowCount?:number; error?:{message?:string}
  };
  if(!response.ok) throw new Error(result.error?.message||"GA4 Data API runReport failed.");
  const rows=result.rows||[];
  if(rows.length===0) throw new Error("GA4 Data API returned 0 report rows for the selected property and date range. Verify that the almcp.com web stream is receiving events and that this Google account can read its reports.");
  const payload=rows.map(row=>{
    const date=String(row.dimensionValues?.[0]?.value||"");
    const landing=String(row.dimensionValues?.[1]?.value||"(not set)");
    const metrics=row.metricValues||[];
    const numeric=(i:number)=>Number(metrics[i]?.value||0);
    return {
      property_id:integration.property_id,data_date:date.slice(0,4)+"-"+date.slice(4,6)+"-"+date.slice(6,8),
      landing_page:landing,sessions:Math.round(numeric(0)),total_users:Math.round(numeric(1)),
      page_views:Math.round(numeric(2)),conversions:numeric(3),fetched_at:new Date().toISOString(),
      raw_metrics:{sessions:numeric(0),totalUsers:numeric(1),screenPageViews:numeric(2),conversions:numeric(3)}
    };
  }).filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(row.data_date));
  let rowsWritten=0;
  for(let i=0;i<payload.length;i+=500){
    const batch=payload.slice(i,i+500);
    await db("crm_seo_ga4_daily?on_conflict=property_id,data_date,landing_page",{
      method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(batch)
    });
    rowsWritten+=batch.length;
  }
  await db("crm_seo_integrations?id=eq."+integration.id,{method:"PATCH",body:JSON.stringify({
    last_synced_at:new Date().toISOString(),last_sync_status:"success",last_error:null,updated_at:new Date().toISOString()
  })});
  await writeSyncLog("google_analytics",initiatedBy === "scheduled_cron" ? "scheduled_90_day" : "manual_90_day","success",rows.length,rowsWritten,null,initiatedBy);
  return {rows_read:rows.length,rows_written:rowsWritten,reported_row_count:result.rowCount||rows.length};
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const authorization = request.headers.get("authorization") || "";
  if (!secret || !safeEqual(authorization, "Bearer " + secret)) return jsonError("Unauthorized cron request.", 401);
  if (!CLIENT_ID || !CLIENT_SECRET || !ENCRYPTION_KEY || !SERVICE_KEY) return jsonError("Google sync server configuration is incomplete.", 503);
  const results: Array<Record<string, unknown>> = [];
  for (const provider of ["google_search_console", "google_analytics"]) {
    const syncType = "scheduled_90_day";
    let integration: Integration | null = null;
    try {
      integration = await getIntegration(provider);
      if (!integration?.settings.google_oauth_encrypted) throw new Error("Google account is not connected.");
      const result = provider === "google_search_console" ? await syncSearchConsole(integration, "scheduled_cron") : await syncAnalytics(integration, "scheduled_cron");
      results.push({ provider, status: "success", ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Scheduled Google sync failed.";
      if (integration) await db("crm_seo_integrations?id=eq." + integration.id, { method: "PATCH", body: JSON.stringify({ last_sync_status: "error", last_error: message.slice(0, 500), updated_at: new Date().toISOString() }) });
      await writeSyncLog(provider, syncType, "error", 0, 0, message.slice(0, 500), "scheduled_cron");
      results.push({ provider, status: "error", error: message });
    }
  }
  const failed = results.some(item => item.status === "error");
  return NextResponse.json({ success: !failed, initiated_by: "scheduled_cron", results }, { status: failed ? 207 : 200, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  try {
    const admin = await adminFromRequest(request);
    if (!admin) return jsonError("Active CRM administrator access required.", 403);
    if (!CLIENT_ID || !CLIENT_SECRET || !STATE_SECRET || !ENCRYPTION_KEY || !SERVICE_KEY) return jsonError("Google OAuth or server encryption environment is incomplete.", 503);
    const body = await request.json() as { action?: string; code?: string; state?: string; siteUrl?: string; propertyId?: string };
    if (body.action === "status") {
      const [gsc, ga4] = await Promise.all([getIntegration("google_search_console"), getIntegration("google_analytics")]);
      const encrypted = Boolean(gsc?.settings.google_oauth_encrypted || ga4?.settings.google_oauth_encrypted);
      let tokenValid = false;
      let tokenError: string | null = null;
      if (encrypted && gsc) { try { await googleToken(gsc); tokenValid = true; } catch (error) { tokenError = error instanceof Error ? error.message : "Google token refresh failed."; } }
      return NextResponse.json({ connected: tokenValid, token_error: tokenError, site: gsc?.property_url || null, property: ga4?.property_id || null, site_bound: Boolean(gsc?.property_url), property_bound: Boolean(ga4?.property_id) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "connect") {
      const state = randomBytes(32).toString("hex");
      const response = NextResponse.json({ authorization_url: "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: "code", scope: SCOPES,
        access_type: "offline", prompt: "consent", include_granted_scopes: "true", state
      }).toString() });
      response.cookies.set(COOKIE, state + "." + signState(state), { httpOnly: true, secure: true, sameSite: "lax", path: "/api/crm/seo/google", maxAge: 600 });
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    if (body.action === "exchange") {
      const cookie = request.cookies.get(COOKIE)?.value || "";
      const [cookieState, cookieSig] = cookie.split(".");
      if (!body.state || !cookieState || !cookieSig || !safeEqual(cookieState, body.state) || !safeEqual(cookieSig, signState(cookieState))) {
        return jsonError("OAuth state validation failed. Start Google connection again.", 403);
      }
      if (!body.code) return jsonError("Google authorization code is missing.");
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: body.code, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, redirect_uri: REDIRECT_URI, grant_type: "authorization_code" }),
        cache: "no-store"
      });
      const token = await tokenRes.json() as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; token_type?: string; error_description?: string };
      if (!tokenRes.ok || !token.access_token) return jsonError(token.error_description || "Google token exchange failed.", 502);
      const old = await getIntegration("google_search_console");
      const oldAnalytics = await getIntegration("google_analytics");
      let oldStored: Record<string, unknown> = {};
      if (old?.settings.google_oauth_encrypted) { try { oldStored = decrypt(old.settings.google_oauth_encrypted); } catch { oldStored = {}; } }
      if (!token.refresh_token && !oldStored.refresh_token) return jsonError("Google did not issue an offline refresh token. Revoke the existing YOUJIU app access in your Google Account and reconnect with consent.", 502);
      const stored = { access_token: token.access_token, refresh_token: token.refresh_token || oldStored.refresh_token || "", expires_at: Date.now() + Number(token.expires_in || 3600) * 1000, scope: token.scope || SCOPES, connected_at: new Date().toISOString() };
      const sitesRes = await fetch("https://www.googleapis.com/webmasters/v3/sites", { headers: { Authorization: "Bearer " + token.access_token }, cache: "no-store" });
      const sites = await sitesRes.json() as { siteEntry?: Array<{ siteUrl: string; permissionLevel: string }> };
      if (!sitesRes.ok) return jsonError("Google authorized successfully, but Search Console site discovery failed.", 502);
      await saveIntegration("google_search_console", old?.property_url || null, null, { ...(old?.settings || {}), google_oauth_encrypted: encrypt(stored), discovered_sites: sites.siteEntry || [] }, admin.id);
      await saveIntegration("google_analytics", oldAnalytics?.property_url || null, oldAnalytics?.property_id || null, { ...(oldAnalytics?.settings || {}), google_oauth_encrypted: encrypt(stored), discovered_properties: oldAnalytics?.settings.discovered_properties || [] }, admin.id);
      const response = NextResponse.json({ success: true, sites: sites.siteEntry || [] });
      response.cookies.set(COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/crm/seo/google", maxAge: 0 });
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    if (body.action === "sites" || body.action === "properties") {
      const provider = body.action === "sites" ? "google_search_console" : "google_analytics";
      const integration = await getIntegration(provider);
      if (!integration?.settings.google_oauth_encrypted) return jsonError("Google account is not connected.", 409);
      const accessToken = await googleToken(integration);
      const endpoint = body.action === "sites"
        ? "https://www.googleapis.com/webmasters/v3/sites"
        : "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200";
      const response = await fetch(endpoint, { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" });
      const result = await response.json() as Record<string, unknown>;
      if (!response.ok) return jsonError("Google API request failed: " + JSON.stringify(result).slice(0, 400), 502);
      if (body.action === "sites") return NextResponse.json({ sites: (result.siteEntry || []) as unknown[] }, { headers: { "Cache-Control": "no-store" } });
      const summaries = (result.accountSummaries || []) as Array<{ account?: string; displayName?: string; propertySummaries?: Array<{ property: string; displayName: string; propertyType: string }> }>;
      const properties = summaries.flatMap(a => (a.propertySummaries || []).map(p => ({ account: a.account, account_name: a.displayName, property: p.property, display_name: p.displayName, property_type: p.propertyType })));
      return NextResponse.json({ properties }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "select-site") {
      if (!body.siteUrl) return jsonError("Select a Search Console site.");
      const integration = await getIntegration("google_search_console");
      if (!integration?.settings.google_oauth_encrypted) return jsonError("Google account is not connected.", 409);
      const sites = (integration.settings.discovered_sites || []) as Array<{ siteUrl: string; permissionLevel: string }>;
      if (!sites.some(s => s.siteUrl === body.siteUrl)) return jsonError("Site is not in the authorized Google Search Console account.", 403);
      await saveIntegration("google_search_console", body.siteUrl, null, integration.settings, admin.id);
      return NextResponse.json({ success: true, selected_site: body.siteUrl });
    }
    if (body.action === "select-property") {
      if (!body.propertyId || !/^properties\/\d+$/.test(body.propertyId)) return jsonError("Select a valid GA4 property.");
      const integration = await getIntegration("google_analytics");
      if (!integration?.settings.google_oauth_encrypted) return jsonError("Google account is not connected.", 409);
      const accessToken = await googleToken(integration);
      const verify = await fetch("https://analyticsadmin.googleapis.com/v1beta/" + body.propertyId, { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" });
      if (!verify.ok) return jsonError("This Google account cannot access the selected GA4 property.", 403);
      const property = await verify.json() as { displayName?: string };
      await saveIntegration("google_analytics", property.displayName || body.propertyId, body.propertyId, integration.settings, admin.id);
      return NextResponse.json({ success: true, property: property.displayName || body.propertyId });
    }

    if (body.action === "sync-gsc" || body.action === "sync-ga4") {
      const provider = body.action === "sync-gsc" ? "google_search_console" : "google_analytics";
      const integration = await getIntegration(provider);
      if (!integration?.settings.google_oauth_encrypted) return jsonError("Google account is not connected.", 409);
      try {
        const result = body.action === "sync-gsc" ? await syncSearchConsole(integration) : await syncAnalytics(integration);
        return NextResponse.json({ success:true, provider, ...result }, { headers:{ "Cache-Control":"no-store" } });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Google data sync failed.";
        await db("crm_seo_integrations?id=eq."+integration.id,{method:"PATCH",body:JSON.stringify({last_sync_status:"error",last_error:message.slice(0,500),updated_at:new Date().toISOString()})});
        await writeSyncLog(provider,"manual_90_day","error",0,0,message.slice(0,500));
        return jsonError(message,502);
      }
    }
    return jsonError("Unknown Google SEO action.");
  } catch (error) {
    console.error("Google SEO API error:", error instanceof Error ? error.message : "unknown");
    return jsonError(error instanceof Error ? error.message : "Google SEO API failed.", 500);
  }
}
