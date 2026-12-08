import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export class TrackOrderConfigError extends Error {}

export function requireTrackOrderConfig() {
  if (!serviceRoleKey) throw new TrackOrderConfigError("Missing server-side SUPABASE_SERVICE_ROLE_KEY");
  if (!publishableKey) throw new TrackOrderConfigError("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
}

export function requireTrackOrderEmailConfig() {
  requireTrackOrderConfig();
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) throw new TrackOrderConfigError("Missing RESEND_API_KEY or RESEND_FROM_EMAIL");
}

export async function serviceFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!serviceRoleKey) throw new TrackOrderConfigError("Track Order server credentials are not configured");
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase request failed (${response.status}): ${body.slice(0, 500)}`);
  return (body ? JSON.parse(body) : undefined) as T;
}

export type CrmActor = {
  user_id: string;
  role: "admin" | "sales" | "factory";
  email: string;
  full_name: string;
  is_active: boolean;
};

export async function verifyCrmActor(request: Request): Promise<CrmActor> {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ") || !publishableKey || !serviceRoleKey) {
    throw new Error("Unauthorized");
  }
  const token = authorization.slice(7);
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!userResponse.ok) throw new Error("Unauthorized");
  const user = await userResponse.json() as { id?: string };
  if (!user.id) throw new Error("Unauthorized");
  const rows = await serviceFetch<CrmActor[]>(
    `crm_user_profiles?select=user_id,role,email,full_name,is_active&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
  );
  const actor = rows[0];
  if (!actor || !actor.is_active || !["admin", "sales"].includes(actor.role)) throw new Error("Forbidden");
  return actor;
}

export function createInitialPassword() {
  const digits = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return `YJ${digits}`;
}

export function hashPortalPassword(password: string) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPortalPassword(password: string, stored: string) {
  const [algorithm, saltHex, hashHex] = stored.split(":");
  if (algorithm !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createOpaqueToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function hashOpaqueToken(token: string) {
  const secret = process.env.TRACK_ORDER_TOKEN_SECRET;
  if (!secret) throw new TrackOrderConfigError("Missing TRACK_ORDER_TOKEN_SECRET");
  return createHmac("sha256", secret).update(token).digest("hex");
}

export async function sendTrackOrderEmail(to: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw new TrackOrderConfigError("Email delivery is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
    cache: "no-store",
  });
  const result = await response.json() as { id?: string; message?: string };
  if (!response.ok || !result.id) throw new Error(result.message || "Email provider rejected the message");
  return result.id;
}

export async function notifyOrderOwner(orderId: string, eventType: string) {
  try {
    const orders = await serviceFetch<Array<{id:string;order_no:string;commercial_invoice_no:string;owner_id:string}>>(
      `crm_orders?select=id,order_no,commercial_invoice_no,owner_id&id=eq.${encodeURIComponent(orderId)}&limit=1`,
    );
    const order = orders[0];
    if (!order) return false;
    const profiles = await serviceFetch<Array<{email:string;full_name:string}>>(
      `crm_user_profiles?select=email,full_name&user_id=eq.${encodeURIComponent(order.owner_id)}&is_active=eq.true&limit=1`,
    );
    const owner = profiles[0];
    if (!owner?.email) return false;
    const descriptions: Record<string,string> = {
      login_locked: "The customer Track Order account has been locked after three unsuccessful login attempts.",
      password_reset_requested: "The customer has requested a Track Order password reset.",
      password_reset_completed: "The customer has successfully reset the Track Order password.",
    };
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6"><h2>YOUJIU Track Order Security Alert</h2><p>${escapeHtml(descriptions[eventType]||"A security event occurred in the customer Track Order portal.")}</p><p><strong>Internal Order No.:</strong> ${escapeHtml(order.order_no)}</p><p><strong>Commercial Invoice No.:</strong> ${escapeHtml(order.commercial_invoice_no)}</p><p>Please review this event in CRM. Do not share internal order notes or credentials with the customer.</p></div>`;
    await sendTrackOrderEmail(owner.email,"YOUJIU CRM – Track Order Security Alert",html);
    const eventRows=await serviceFetch<Array<{id:string}>>(`crm_order_security_events?select=id&order_id=eq.${encodeURIComponent(orderId)}&event_type=eq.${encodeURIComponent(eventType)}&notified_owner_at=is.null&order=created_at.desc&limit=1`);
    if(eventRows[0])await serviceFetch(`crm_order_security_events?id=eq.${encodeURIComponent(eventRows[0].id)}`,{
      method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({notified_owner_at:new Date().toISOString()})
    });
    return true;
  } catch (error) {
    console.error("Track Order owner notification failed:",error);
    return false;
  }
}

export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

export function createPortalSession(orderId: string, forcePasswordChange = false, sessionVersion = "") {
  const secret = process.env.TRACK_ORDER_SESSION_SECRET;
  if (!secret) throw new TrackOrderConfigError("Missing TRACK_ORDER_SESSION_SECRET");
  const payload = Buffer.from(JSON.stringify({ orderId, forcePasswordChange, sessionVersion, exp: Date.now() + 1000 * 60 * 60 * 12 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyPortalSession(value: string) {
  const secret = process.env.TRACK_ORDER_SESSION_SECRET;
  if (!secret) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual: Buffer;
  try { actual = Buffer.from(signature, "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { orderId?: string; exp?: number };
    if (!decoded.orderId || !decoded.exp || decoded.exp < Date.now()) return null;
    return { orderId: decoded.orderId, forcePasswordChange: Boolean((decoded as {forcePasswordChange?:boolean}).forcePasswordChange), sessionVersion: String((decoded as {sessionVersion?:string}).sessionVersion||"") };
  } catch { return null; }
}
