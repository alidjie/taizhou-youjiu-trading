import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";

export const runtime = "nodejs";

type InboxRow = {
  id: string;
  provider_message_id: string;
  customer_phone: string;
  profile_name: string | null;
  body_text: string;
  message_type: string;
  provider_timestamp: string;
  customer_id: string | null;
  received_at: string;
};

export async function GET(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    const rows = await serviceFetch<InboxRow[]>(
      "crm_whatsapp_inbox?select=id,provider_message_id,customer_phone,profile_name,body_text,message_type,provider_timestamp,customer_id,received_at&order=received_at.desc&limit=100"
    );
    if (actor.role === "admin") return NextResponse.json({ ok: true, messages: rows });
    const customers = await serviceFetch<Array<{ id: string }>>(
      "crm_customers?select=id&owner_id=eq." + encodeURIComponent(actor.user_id) + "&limit=5000"
    );
    const owned = new Set(customers.map(customer => customer.id));
    return NextResponse.json({ ok: true, messages: rows.filter(row => row.customer_id && owned.has(row.customer_id)) });
  } catch (error) {
    console.error("WhatsApp inbox read failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "读取WhatsApp收件箱失败。" }, { status: 401 });
  }
}
