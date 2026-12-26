import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";
import { getWhatsAppProviderStatus } from "@/lib/whatsapp/cloud-api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以验证 WhatsApp 官方账号。" }, { status: 403 });
    const provider = await getWhatsAppProviderStatus();
    await serviceFetch("crm_channel_accounts?channel=eq.whatsapp", {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        account_label: "YOUJIU WhatsApp Business",
        account_identifier: provider.display_phone_number || provider.id,
        connection_status: "connected",
        last_verified_at: new Date().toISOString(),
        last_error: null,
        metadata: {
          provider: "meta_whatsapp_cloud_api",
          phone_number_id: provider.id,
          verified_name: provider.verified_name || null,
          quality_rating: provider.quality_rating || null,
          code_verification_status: provider.code_verification_status || null
        },
        updated_by: actor.user_id
      })
    });
    return NextResponse.json({
      ok: true,
      phone_number_id: provider.id,
      display_phone_number: provider.display_phone_number || null,
      verified_name: provider.verified_name || null,
      quality_rating: provider.quality_rating || null,
      message: "Meta WhatsApp Cloud API 账号验证成功。渠道仍保持管理员启用状态，不会自动开放发送。"
    });
  } catch (error) {
    console.error("WhatsApp account verification failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "WhatsApp账号验证失败。" }, { status: 400 });
  }
}
