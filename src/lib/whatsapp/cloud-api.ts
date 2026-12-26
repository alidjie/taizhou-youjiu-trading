type WhatsAppSendResult = {
  messages?: Array<{ id?: string; message_status?: string }>;
  error?: { message?: string; type?: string; code?: number; error_subcode?: number; fbtrace_id?: string };
};

function config() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.WHATSAPP_GRAPH_API_VERSION || "v27.0";
  if (!accessToken || !phoneNumberId) {
    throw new Error("WhatsApp Cloud API credentials are not configured.");
  }
  if (!/^v\d+\.\d+$/.test(version)) {
    throw new Error("WHATSAPP_GRAPH_API_VERSION must use a version such as v27.0.");
  }
  return { accessToken, phoneNumberId, version };
}

async function postMessage(payload: Record<string, unknown>) {
  const { accessToken, phoneNumberId, version } = config();
  const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
    signal: AbortSignal.timeout(15000),
    cache: "no-store"
  });

  const result = await response.json().catch(() => ({})) as WhatsAppSendResult;
  const messageId = result.messages?.[0]?.id;
  if (!response.ok || !messageId) {
    const error = result.error;
    const detail = error?.message || `Meta Graph API returned HTTP ${response.status}`;
    const exception = new Error(detail) as Error & { code?: string; providerCode?: number; traceId?: string };
    exception.code = "WHATSAPP_PROVIDER_REJECTED";
    exception.providerCode = error?.code;
    exception.traceId = error?.fbtrace_id;
    throw exception;
  }
  return { messageId, messageStatus: result.messages?.[0]?.message_status || "accepted" };
}

export async function sendWhatsAppText(to: string, body: string) {
  return postMessage({
    to,
    type: "text",
    text: { preview_url: false, body }
  });
}

export async function sendWhatsAppTemplate(
  to: string,
  name: string,
  language: string,
  bodyParameters: string[]
) {
  const components = bodyParameters.length
    ? [{
        type: "body",
        parameters: bodyParameters.map(text => ({ type: "text", text }))
      }]
    : [];
  return postMessage({
    to,
    type: "template",
    template: { name, language: { code: language }, ...(components.length ? { components } : {}) }
  });
}

export async function getWhatsAppProviderStatus() {
  const { accessToken, phoneNumberId, version } = config();
  const response = await fetch(
    `https://graph.facebook.com/${version}/${phoneNumberId}?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(10000) }
  );
  const result = await response.json().catch(() => ({})) as {
    id?: string; display_phone_number?: string; verified_name?: string;
    quality_rating?: string; code_verification_status?: string;
    error?: { message?: string; code?: number };
  };
  if (!response.ok || !result.id) throw new Error(result.error?.message || "Unable to verify WhatsApp phone number with Meta.");
  return result;
}

export async function listWhatsAppTemplates() {
  const { accessToken, version } = config();
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!businessAccountId) throw new Error("Missing WHATSAPP_BUSINESS_ACCOUNT_ID.");
  const url = new URL(`https://graph.facebook.com/${version}/${businessAccountId}/message_templates`);
  url.searchParams.set("fields", "id,name,language,status,category,components,quality_score");
  url.searchParams.set("limit", "100");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json().catch(() => ({})) as {
    data?: Array<{ id: string; name: string; language: string; status: string; category?: string; components?: unknown[]; quality_score?: unknown }>;
    error?: { message?: string };
  };
  if (!response.ok || !result.data) throw new Error(result.error?.message || "Unable to retrieve WhatsApp message templates.");
  return result.data;
}

export async function subscribeWhatsAppWebhook() {
  const { accessToken, version } = config();
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!businessAccountId) throw new Error("Missing WHATSAPP_BUSINESS_ACCOUNT_ID.");
  const response = await fetch(
    `https://graph.facebook.com/${version}/${businessAccountId}/subscribed_apps`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    }
  );
  const result = await response.json().catch(() => ({})) as { success?: boolean; error?: { message?: string } };
  if (!response.ok || result.success !== true) throw new Error(result.error?.message || "Unable to subscribe the Meta app to this WhatsApp Business Account.");
  return { success: true };
}
