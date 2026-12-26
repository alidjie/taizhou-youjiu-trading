import { NextRequest, NextResponse } from "next/server";
import { verifyCrmActor } from "@/lib/track-order/server";
import { subscribeWhatsAppWebhook } from "@/lib/whatsapp/cloud-api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以订阅WhatsApp Webhook。" }, { status: 403 });
    await subscribeWhatsAppWebhook();
    return NextResponse.json({ ok: true, message: "Meta App 已成功订阅该 WhatsApp Business Account 的 Webhook 事件。请同时确认 Meta App Dashboard 中 messages 字段已启用。" });
  } catch (error) {
    console.error("WhatsApp webhook subscription failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Webhook订阅失败。" }, { status: 400 });
  }
}
