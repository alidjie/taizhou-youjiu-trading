import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";
import { listWhatsAppTemplates } from "@/lib/whatsapp/cloud-api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以同步Meta模板。" }, { status: 403 });
    const templates = await listWhatsAppTemplates();
    let synced = 0;
    for (const template of templates) {
      const components = Array.isArray(template.components) ? template.components as Array<{ type?: string; text?: string }> : [];
      const body = components.find(component => component.type?.toUpperCase() === "BODY")?.text || template.name;
      const variables = [...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(match => ({
        position: Number(match[1]),
        label: "Parameter " + match[1]
      }));
      const approved = template.status === "APPROVED";
      await serviceFetch("crm_message_templates?on_conflict=channel,template_key,language", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          template_key: template.name,
          channel: "whatsapp",
          event_type: "manual",
          language: template.language,
          display_name: template.name,
          body_text: body,
          provider_template_name: template.name,
          approval_status: approved ? "approved" : "disabled",
          is_active: approved,
          variables,
          updated_by: actor.user_id
        })
      });
      synced += 1;
    }
    return NextResponse.json({
      ok: true,
      total: templates.length,
      synced,
      approved: templates.filter(template => template.status === "APPROVED").length,
      message: "Meta模板已同步；只有Meta状态为APPROVED的模板会在CRM中启用。"
    });
  } catch (error) {
    console.error("WhatsApp template sync failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "模板同步失败。" }, { status: 400 });
  }
}
