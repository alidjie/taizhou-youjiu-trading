import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";
import { getWhatsAppProviderStatus } from "@/lib/whatsapp/cloud-api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以启用WhatsApp发送。" }, { status: 403 });
    const provider = await getWhatsAppProviderStatus();
    const rows = await serviceFetch<Array<{ connection_status: string }>>(
      "crm_channel_accounts?select=connection_status&channel=eq.whatsapp&limit=1"
    );
    if (rows[0]?.connection_status !== "connected") {
      return NextResponse.json({ ok: false, error: "请先完成Meta账号验证，再启用发送。" }, { status: 409 });
    }
    await serviceFetch("crm_channel_accounts?channel=eq.whatsapp", {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        is_enabled: true,
        account_identifier: provider.display_phone_number || provider.id,
        last_verified_at: new Date().toISOString(),
        last_error: null,
        updated_by: actor.user_id
      })
    });
    return NextResponse.json({ ok: true, message: "WhatsApp官方发送渠道已由管理员启用。" });
  } catch (error) {
    console.error("WhatsApp enable failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "启用WhatsApp发送失败。" }, { status: 400 });
  }
}
