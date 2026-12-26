import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "WhatsApp授权记录目前仅允许管理员登记或撤销。" }, { status: 403 });
    const body = await request.json() as Record<string, unknown>;
    const customerId = typeof body.customer_id === "string" ? body.customer_id : "";
    const prospectId = typeof body.prospect_lead_id === "string" ? body.prospect_lead_id : "";
    const status = body.consent_status === "granted" ? "granted" : body.consent_status === "revoked" ? "revoked" : "";
    const evidenceSource = String(body.evidence_source || "").trim().slice(0, 80);
    const evidenceReference = String(body.evidence_reference || "").trim().slice(0, 500);
    const consentText = String(body.consent_text || "").trim().slice(0, 1000);
    if (Boolean(customerId) === Boolean(prospectId)) return NextResponse.json({ ok: false, error: "必须且只能指定一个CRM客户或AI线索。" }, { status: 400 });
    if (!status || !evidenceSource || (status === "granted" && !evidenceReference)) return NextResponse.json({ ok: false, error: "授权状态、证据来源及授权证据编号/链接均为必填。" }, { status: 400 });
    if (customerId) {
      const rows = await serviceFetch<Array<{id:string}>>("crm_customers?select=id&id=eq." + encodeURIComponent(customerId) + "&limit=1");
      if (!rows[0]) return NextResponse.json({ ok: false, error: "CRM客户不存在。" }, { status: 404 });
    } else {
      const rows = await serviceFetch<Array<{id:string}>>("ai_prospect_leads?select=id&id=eq." + encodeURIComponent(prospectId) + "&limit=1");
      if (!rows[0]) return NextResponse.json({ ok: false, error: "AI线索不存在。" }, { status: 404 });
    }
    const inserted = await serviceFetch<Array<{id:string}>>("crm_channel_consents", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        channel: "whatsapp",
        customer_id: customerId || null,
        prospect_lead_id: prospectId || null,
        consent_status: status,
        evidence_source: evidenceSource,
        evidence_reference: evidenceReference || null,
        consent_text: consentText || null,
        granted_at: status === "granted" ? new Date().toISOString() : null,
        revoked_at: status === "revoked" ? new Date().toISOString() : null,
        captured_by: actor.user_id
      })
    });
    return NextResponse.json({ ok: true, consent_id: inserted[0]?.id, consent_status: status });
  } catch (error) {
    console.error("WhatsApp consent capture failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "授权记录失败。" }, { status: 400 });
  }
}
