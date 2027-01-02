import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type InboxRow = {
  id: string; provider_message_id: string; prospect_lead_id: string; sender: string;
  recipient: string; subject: string; body_text: string; received_at: string;
  intent: string | null; intent_confidence: string | null;
  reply_subject: string | null; reply_body: string | null; reply_status: string | null;
};

export async function GET(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    const rows = await serviceFetch<InboxRow[]>(
      "crm_prospect_email_inbox?select=id,provider_message_id,prospect_lead_id,sender,recipient,subject,body_text,received_at,intent,intent_confidence,reply_subject,reply_body,reply_status&order=received_at.desc&limit=100"
    );
    if (actor.role === "admin") return NextResponse.json({ ok: true, messages: rows });
    const leads = await serviceFetch<Array<{ id: string }>>(
      "ai_prospect_leads?select=id&claimed_by=eq." + encodeURIComponent(actor.user_id) + "&status=eq.claimed&limit=5000"
    );
    const owned = new Set(leads.map(lead => lead.id));
    return NextResponse.json({ ok: true, messages: rows.filter(row => owned.has(row.prospect_lead_id)) });
  } catch (error) {
    console.error("CRM email inbox read failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "读取邮件收件箱失败。" }, { status: 401 });
  }
}
