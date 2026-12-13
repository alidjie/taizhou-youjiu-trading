import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const PUBLIC_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function POST(request: NextRequest) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return NextResponse.json({ error: "CRM session required." }, { status: 401 });
    const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!userResponse.ok) return NextResponse.json({ error: "CRM session expired." }, { status: 401 });
    const user = await userResponse.json() as { id?: string };
    const profileResponse = await fetch(`${SUPABASE_URL}/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq.${encodeURIComponent(user.id || "")}&limit=1`, { headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}` }, cache: "no-store" });
    const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
    if (!profileResponse.ok || profiles[0]?.role !== "admin" || !profiles[0]?.is_active) return NextResponse.json({ error: "Active CRM admin permission required." }, { status: 403 });
    if (!SERVICE_KEY) return NextResponse.json({ error: "Server service role key is not configured." }, { status: 503 });

    const body = await request.json() as { locales?: string[]; items?: Array<{ entity_type: string; entity_id: string; label?: string; source_content: Record<string, unknown>; should_publish?: boolean }> };
    const allowed = new Set(["fr", "de", "es", "ar", "ru", "pt"]);
    const locales = [...new Set((body.locales || []).filter(locale => allowed.has(locale)))];
    const items = body.items || [];
    if (!locales.length || !items.length || items.length > 1000) return NextResponse.json({ error: "Choose supported locales and 1–1000 source items." }, { status: 400 });
    if (items.some(item => !item.entity_type || !item.entity_id || !item.source_content || typeof item.source_content !== "object")) return NextResponse.json({ error: "Invalid translation item." }, { status: 400 });

    const headers = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation" };
    const jobResponse = await fetch(`${SUPABASE_URL}/rest/v1/crm_translation_jobs`, { method: "POST", headers, body: JSON.stringify({ created_by: user.id, status: "queued", total_items: items.length * locales.length }) });
    if (!jobResponse.ok) throw new Error(await jobResponse.text());
    const jobs = await jobResponse.json() as Array<{ id: string }>;
    const jobId = jobs[0]?.id;
    if (!jobId) throw new Error("Job record was not returned.");

    const rows = locales.flatMap(locale => items.map(item => ({
      job_id: jobId, entity_type: item.entity_type, entity_id: item.entity_id, label: item.label || item.entity_id,
      locale, source_content: item.source_content, should_publish: item.should_publish !== false, status: "queued"
    })));
    for (let offset = 0; offset < rows.length; offset += 200) {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/crm_translation_job_items`, { method: "POST", headers, body: JSON.stringify(rows.slice(offset, offset + 200)) });
      if (!response.ok) throw new Error(await response.text());
    }
    return NextResponse.json({ job_id: jobId, total_items: rows.length, status: "queued" }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to create translation job." }, { status: 500 });
  }
}


export async function GET(request: NextRequest) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return NextResponse.json({ error: "CRM session required." }, { status: 401 });
    const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!userResponse.ok) return NextResponse.json({ error: "CRM session expired." }, { status: 401 });
    const user = await userResponse.json() as { id?: string };
    const profileResponse = await fetch(`${SUPABASE_URL}/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq.${encodeURIComponent(user.id || "")}&limit=1`, { headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}` }, cache: "no-store" });
    const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
    if (!profileResponse.ok || profiles[0]?.role !== "admin" || !profiles[0]?.is_active) return NextResponse.json({ error: "Active CRM admin permission required." }, { status: 403 });
    if (!SERVICE_KEY) return NextResponse.json({ error: "Server service role key is not configured." }, { status: 503 });
    const serviceHeaders = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };
    const id = new URL(request.url).searchParams.get("id");
    const filter = id ? `&id=eq.${encodeURIComponent(id)}` : "";
    const jobsResponse = await fetch(`${SUPABASE_URL}/rest/v1/crm_translation_jobs?select=*&created_by=eq.${encodeURIComponent(user.id || "")}${filter}&order=created_at.desc&limit=10`, { headers: serviceHeaders, cache: "no-store" });
    if (!jobsResponse.ok) throw new Error(await jobsResponse.text());
    const jobs = await jobsResponse.json();
    if (!id) return NextResponse.json({ jobs });
    const itemsResponse = await fetch(`${SUPABASE_URL}/rest/v1/crm_translation_job_items?select=id,entity_type,entity_id,label,locale,status,attempts,max_attempts,last_error,updated_at&job_id=eq.${encodeURIComponent(id)}&order=updated_at.desc&limit=1000`, { headers: serviceHeaders, cache: "no-store" });
    if (!itemsResponse.ok) throw new Error(await itemsResponse.text());
    return NextResponse.json({ job: jobs[0] || null, items: await itemsResponse.json() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to read translation jobs." }, { status: 500 });
  }
}
