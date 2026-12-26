import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { serviceFetch } from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MetaWebhook = {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<Record<string, unknown> & { id?: string; from?: string; timestamp?: string; type?: string; text?: { body?: string } }>;
        statuses?: Array<{ id?: string; status?: string; timestamp?: string; errors?: Array<{ code?: number; title?: string; message?: string }> }>;
      };
    }>;
  }>;
};

const json = (ok: boolean, message: string, status = 200) =>
  NextResponse.json({ ok, message }, { status });

function safeEqualHex(actualHex: string, expected: Buffer) {
  if (!/^[a-f0-9]{64}$/i.test(actualHex)) return false;
  const actual = Buffer.from(actualHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function normalizePhone(value: string) {
  return value.replace(/\D/g, "");
}

function extractText(message: Record<string, unknown> & { text?: { body?: string } }) {
  if (message.text?.body) return message.text.body;
  const type = String(message.type || "");
  if (type === "button") {
    const button = message.button as { text?: string; payload?: string } | undefined;
    return button?.text || button?.payload || "[WhatsApp button reply]";
  }
  if (type === "interactive") {
    const interactive = message.interactive as { button_reply?: { title?: string; id?: string }; list_reply?: { title?: string; id?: string } } | undefined;
    return interactive?.button_reply?.title || interactive?.list_reply?.title || "[WhatsApp interactive reply]";
  }
  return type ? "[WhatsApp " + type + " message]" : "[Unsupported WhatsApp message]";
}

async function recordEvent(eventKey: string, eventType: string, providerMessageId: string | null, payload: unknown) {
  const inserted = await serviceFetch<Array<{ id: string; processing_status: string }>>("crm_whatsapp_webhook_events?on_conflict=event_key", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ event_key: eventKey, event_type: eventType, provider_message_id: providerMessageId, payload, processing_status: "received" })
  });
  if (inserted[0]) return { id: inserted[0].id, shouldProcess: true };
  const existing = await serviceFetch<Array<{ id: string; processing_status: string }>>(
    "crm_whatsapp_webhook_events?select=id,processing_status&event_key=eq." + encodeURIComponent(eventKey) + "&limit=1"
  );
  return { id: existing[0]?.id || "", shouldProcess: Boolean(existing[0] && existing[0].processing_status !== "processed") };
}

async function matchCustomer(phone: string) {
  const rows = await serviceFetch<Array<{ id: string; whatsapp: string | null }>>(
    "crm_customers?select=id,whatsapp&whatsapp=not.is.null&limit=5000"
  );
  const normalized = normalizePhone(phone);
  return rows.find(row => row.whatsapp && normalizePhone(row.whatsapp) === normalized)?.id || null;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return json(false, "Webhook verification failed.", 403);
}

export async function POST(request: NextRequest) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) return json(false, "WhatsApp webhook is not configured.", 503);

  const rawBody = await request.text();
  const signatureHeader = request.headers.get("x-hub-signature-256") || "";
  const signature = signatureHeader.startsWith("sha256=") ? signatureHeader.slice(7) : "";
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  if (!safeEqualHex(signature, expected)) return json(false, "Invalid webhook signature.", 401);

  let payload: MetaWebhook;
  try {
    payload = JSON.parse(rawBody) as MetaWebhook;
  } catch {
    return json(false, "Invalid JSON payload.", 400);
  }
  if (payload.object !== "whatsapp_business_account") return json(true, "Ignored unsupported webhook object.");

  try {
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== "messages" || !change.value) continue;
        const value = change.value;
        const phoneNumberId = String(value.metadata?.phone_number_id || "");
        const displayPhoneNumber = String(value.metadata?.display_phone_number || "");

        for (const message of value.messages || []) {
          const wamid = String(message.id || "");
          const from = String(message.from || "");
          if (!wamid || !from || !phoneNumberId) continue;
          const eventKey = "message:" + wamid;
          const event = await recordEvent(eventKey, "inbound_message", wamid, message);
          if (!event.shouldProcess) continue;

          const contact = (value.contacts || []).find(item => normalizePhone(String(item.wa_id || "")) === normalizePhone(from));
          const customerId = await matchCustomer(from);
          const bodyText = extractText(message);
          const timestamp = Number(message.timestamp || 0);
          const receivedAt = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000).toISOString() : new Date().toISOString();

          await serviceFetch("crm_whatsapp_inbox?on_conflict=provider_message_id", {
            method: "POST",
            headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
            body: JSON.stringify({
              provider_message_id: wamid,
              phone_number_id: phoneNumberId,
              display_phone_number: displayPhoneNumber || null,
              wa_id: String(contact?.wa_id || from),
              customer_phone: from,
              profile_name: contact?.profile?.name || null,
              message_type: String(message.type || "unknown"),
              body_text: bodyText,
              provider_timestamp: receivedAt,
              delivery_status: "received",
              customer_id: customerId,
              raw_message: message
            })
          });

          if (customerId) {
            await serviceFetch("crm_message_logs?on_conflict=provider_message_id", {
              method: "POST",
              headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
              body: JSON.stringify({
                channel: "whatsapp",
                direction: "inbound",
                customer_id: customerId,
                recipient: from,
                body_text: bodyText,
                status: "received",
                provider_message_id: wamid,
                sent_at: receivedAt,
                metadata: { provider: "meta_whatsapp_cloud_api", phone_number_id: phoneNumberId, profile_name: contact?.profile?.name || null, message_type: String(message.type || "unknown") }
              })
            });
          }
          if (event.id) await serviceFetch("crm_whatsapp_webhook_events?id=eq." + encodeURIComponent(event.id), {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ processing_status: "processed", processed_at: new Date().toISOString(), processing_error: null })
          });
        }

        for (const status of value.statuses || []) {
          const wamid = String(status.id || "");
          const state = String(status.status || "");
          const timestamp = String(status.timestamp || "");
          if (!wamid || !state) continue;
          const eventKey = "status:" + wamid + ":" + state + ":" + timestamp;
          const event = await recordEvent(eventKey, "message_status", wamid, status);
          if (!event.shouldProcess) continue;
          const normalizedStatus = ["sent", "delivered", "read", "failed"].includes(state) ? state : null;
          if (normalizedStatus) {
            await serviceFetch("crm_message_logs?provider_message_id=eq." + encodeURIComponent(wamid), {
              method: "PATCH",
              headers: { Prefer: "return=minimal" },
              body: JSON.stringify({
                status: normalizedStatus,
                error_code: status.errors?.[0]?.code ? String(status.errors[0].code) : null,
                error_message: status.errors?.[0]?.message || status.errors?.[0]?.title || null,
                metadata: { provider: "meta_whatsapp_cloud_api", provider_status: state, provider_timestamp: timestamp }
              })
            });
            await serviceFetch("crm_whatsapp_inbox?provider_message_id=eq." + encodeURIComponent(wamid), {
              method: "PATCH",
              headers: { Prefer: "return=minimal" },
              body: JSON.stringify({ delivery_status: normalizedStatus })
            });
          }
          if (event.id) await serviceFetch("crm_whatsapp_webhook_events?id=eq." + encodeURIComponent(event.id), {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ processing_status: "processed", processed_at: new Date().toISOString() })
          });
        }
      }
    }
    return json(true, "Webhook accepted.");
  } catch (error) {
    console.error("WhatsApp webhook processing failed:", error);
    return json(false, "Webhook processing failed; Meta may retry this event.", 500);
  }
}
