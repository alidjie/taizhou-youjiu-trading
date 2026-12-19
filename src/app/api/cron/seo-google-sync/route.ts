import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const authorization = request.headers.get("authorization") || "";
  if (!secret || authorization !== "Bearer " + secret) {
    return Response.json({ error: "Unauthorized cron request." }, { status: 401 });
  }
  const providers = ["google", "bing", "yandex"];
  const results = await Promise.all(providers.map(async provider => {
    try {
      const response = await fetch(new URL("/api/crm/seo/" + provider, request.url), {
        method: "GET", headers: { authorization }, cache: "no-store"
      });
      const text = await response.text();
      let data: Record<string, unknown> = {};
      try { data = JSON.parse(text) as Record<string, unknown>; } catch { data = { error: text.slice(0, 300) }; }
      return { provider, http_status: response.status, ...data };
    } catch (error) {
      return { provider, http_status: 502, success: false, error: error instanceof Error ? error.message : "Provider sync request failed." };
    }
  }));
  const failed = results.some(result => result.success === false || result.http_status >= 500 || result.http_status === 207);
  return Response.json({
    success: !failed, initiated_by: "scheduled_cron", providers: results
  }, { status: failed ? 207 : 200, headers: { "Cache-Control": "no-store" } });
}
