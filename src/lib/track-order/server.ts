import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export class TrackOrderConfigError extends Error {}

export function requireTrackOrderConfig() {\n  if (!serviceRoleKey) throw new TrackOrderConfigError("Missing server-side SUPABASE_SERVICE_ROLE_KEY");\n  if (!publishableKey) throw new TrackOrderConfigError("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");\n}\n\nexport function requireTrackOrderEmailConfig() {\n  requireTrackOrderConfig();\n  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) throw new TrackOrderConfigError("Missing RESEND_API_KEY or RESEND_FROM_EMAIL");\n}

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

export function hashOpaqueToken(token: string) {\n  const secret = process.env.TRACK_ORDER_TOKEN_SECRET;\n  if (!secret) throw new TrackOrderConfigError("Missing TRACK_ORDER_TOKEN_SECRET");\n  return createHmac("sha256", secret).update(token).digest("hex");\n}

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

export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

export function createPortalSession(orderId: string, forcePasswordChange = false) {\n  const secret = process.env.TRACK_ORDER_SESSION_SECRET;\n  if (!secret) throw new TrackOrderConfigError("Missing TRACK_ORDER_SESSION_SECRET");\n  const payload = Buffer.from(JSON.stringify({ orderId, forcePasswordChange, exp: Date.now() + 1000 * 60 * 60 * 12 })).toString("base64url");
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
    return { orderId: decoded.orderId, forcePasswordChange: Boolean((decoded as {forcePasswordChange?:boolean}).forcePasswordChange) };
  } catch { return null; }
}
