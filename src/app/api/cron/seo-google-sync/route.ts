import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const authorization = request.headers.get("authorization") || "";
  if (!secret || authorization !== "Bearer " + secret) {
    return Response.json({ error: "Unauthorized cron request." }, { status: 401 });
  }
  const response = await fetch(new URL("/api/crm/seo/google", request.url), {
    method: "GET",
    headers: { authorization },
    cache: "no-store"
  });
  return new Response(await response.text(), {
    status: response.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
