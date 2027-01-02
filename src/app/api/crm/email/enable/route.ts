import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以启用邮件发送。" }, { status: 403 });
    const accounts = await serviceFetch<Array<{ email_address: string; outbound_host: string; outbound_port: number; connection_status: string; encrypted_credentials: string }>>(
      "crm_email_accounts?select=email_address,outbound_host,outbound_port,connection_status,encrypted_credentials&provider=eq.netease_free&order=updated_at.desc&limit=1"
    );
    const mailbox = accounts[0];
    if (!mailbox || mailbox.connection_status !== "verified" || !mailbox.encrypted_credentials) {
      return NextResponse.json({ ok: false, error: "网易邮箱尚未完成SMTP授权验证，请先重新绑定并验证。" }, { status: 409 });
    }
    if (!process.env.CRM_EMAIL_CREDENTIALS_ENCRYPTION_KEY) {
      return NextResponse.json({ ok: false, error: "邮件凭据加密密钥未配置，不能启用发送。" }, { status: 503 });
    }
    await serviceFetch("crm_channel_accounts?channel=eq.email", {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        account_label: "网易企业邮",
        account_identifier: mailbox.email_address,
        connection_status: "connected",
        is_enabled: true,
        last_verified_at: new Date().toISOString(),
        last_error: null,
        updated_by: actor.user_id
      })
    });
    return NextResponse.json({
      ok: true,
      message: "网易企业邮发送渠道已启用。CRM发送请求将通过该网易邮箱SMTP发送；不会自动群发或后台自动发送，每封邮件仍须由业务员在CRM内明确提交发送。"
    });
  } catch (error) {
    console.error("NetEase email channel enable failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "启用邮件发送失败。" }, { status: 400 });
  }
}
