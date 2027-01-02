import { NextRequest, NextResponse } from "next/server";
import { escapeHtml, serviceFetch, verifyCrmActor } from "@/lib/track-order/server";
import { sendNetEaseEmail } from "@/lib/email/netease-smtp";
import { sendWhatsAppTemplate, sendWhatsAppText } from "@/lib/whatsapp/cloud-api";

export const runtime = "nodejs";

type Channel = "wecom" | "whatsapp" | "email";
type Target = "customer_id" | "prospect_lead_id" | "order_id";
type Contact = Record<string, unknown>;

type Customer = {
  id: string;
  owner_id: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  wechat: string | null;
  wecom_external_userid: string | null;
  wecom_contact_verified_at: string | null;
};

type Prospect = {
  id: string;
  status: string;
  verification_status: string;
  qualification_score: number;
  evidence_confidence: string;
  claimed_by: string | null;
  claim_expires_at: string | null;
  contacts: Contact[] | null;
};

type Order = { id: string; owner_id: string | null; customer_id: string };

type ChannelAccount = {
  channel: Channel;
  connection_status: string;
  is_enabled: boolean;
};

type BlacklistEntry = {
  id: string;
  entry_type: string;
  normalized_value: string;
  is_permanent: boolean;
  expires_at: string | null;
};

const jsonError = (message: string, status: number) =>
  NextResponse.json({ ok: false, error: message }, { status });

function normalizeNumber(value: string) {
  return value.replace(/\D/g, "");
}

function normalizeRecipient(channel: Channel, value: string) {
  if (channel === "email") return value.trim().toLowerCase();
  if (channel === "whatsapp") return normalizeNumber(value);
  return value.trim();
}

function contactKey(channel: Channel) {
  return channel === "email" ? "email" : channel === "whatsapp" ? "whatsapp" : "wecom_external_userid";
}

function contactFromProspect(contacts: Contact[] | null, channel: Channel) {
  const keys = channel === "email" ? ["email"] : channel === "whatsapp" ? ["whatsapp"] : [];
  for (const contact of contacts || []) {
    for (const key of keys) {
      const value = String(contact[key] || "").trim();
      if (value) return value;
    }
  }
  return "";
}

async function findBlacklist(channel: Channel, recipient: string): Promise<BlacklistEntry | null> {
  const now = Date.now();
  const candidates: Array<{ type: string; value: string }> = [];
  if (channel === "email") {
    const email = recipient.toLowerCase();
    candidates.push({ type: "email", value: email });
    const domain = email.split("@").pop() || "";
    if (domain) candidates.push({ type: "domain", value: domain });
  } else if (channel === "whatsapp") {
    candidates.push({ type: "phone", value: normalizeNumber(recipient) });
  }

  for (const candidate of candidates) {
    if (!candidate.value) continue;
    const rows = await serviceFetch<BlacklistEntry[]>(
      "crm_inquiry_blacklist?select=id,entry_type,normalized_value,is_permanent,expires_at" +
      "&is_active=eq.true&entry_type=eq." + encodeURIComponent(candidate.type) +
      "&normalized_value=eq." + encodeURIComponent(candidate.value) + "&limit=1"
    );
    const entry = rows[0];
    if (entry && (entry.is_permanent || !entry.expires_at || new Date(entry.expires_at).getTime() > now)) return entry;
  }
  return null;
}

export async function POST(request: NextRequest) {
  let actor: Awaited<ReturnType<typeof verifyCrmActor>>;
  try {
    actor = await verifyCrmActor(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return jsonError(message === "Forbidden" ? "当前账号没有消息发送权限。" : "登录状态无效或已过期。", message === "Forbidden" ? 403 : 401);
  }

  try {
    const body = await request.json() as Record<string, unknown>;
    const channel = String(body.channel || "") as Channel;
    const mode = body.mode === "send" ? "send" : body.mode === "draft" ? "draft" : "";
    const intent = String(body.intent || "customer_followup");
    const recipientInput = String(body.recipient || "").trim();
    const subject = String(body.subject || "").trim().slice(0, 180);
    const bodyText = String(body.body_text || "").trim().slice(0, 5000);
    const targetIds = (["customer_id", "prospect_lead_id", "order_id"] as Target[])
      .filter((key) => typeof body[key] === "string" && String(body[key]).trim());
    if (!["wecom", "whatsapp", "email"].includes(channel)) return jsonError("不支持的消息渠道。", 400);
    if (!mode) return jsonError("必须明确选择保存草稿或申请发送。", 400);
    if (!["customer_followup", "prospecting", "order_notification"].includes(intent)) return jsonError("无效的消息用途。", 400);
    if (targetIds.length !== 1) return jsonError("消息必须且只能关联一个客户、AI线索或订单。", 400);
    if (!recipientInput || bodyText.length < 1 || String(body.body_text || "").length > 5000 || (channel === "email" && !subject)) return jsonError("收件人、正文及邮件主题不能为空，正文不得超过5000字符。", 400);
    if (channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientInput)) return jsonError("邮箱地址格式无效。", 400);
    if (channel === "whatsapp" && (normalizeNumber(recipientInput).length < 8 || normalizeNumber(recipientInput).length > 15)) return jsonError("WhatsApp号码必须使用国际区号格式，数字长度应为8至15位。", 400);

    const targetKey = targetIds[0];
    const targetId = String(body[targetKey]);
    let customerId: string | null = null;
    let prospectLeadId: string | null = null;
    let orderId: string | null = null;
    let allowedRecipient = "";
    let consentCustomerId: string | null = null;
    let consentProspectId: string | null = null;

    if (targetKey === "customer_id") {
      const rows = await serviceFetch<Customer[]>(
        "crm_customers?select=id,owner_id,email,phone,whatsapp,wechat,wecom_external_userid,wecom_contact_verified_at&id=eq." + encodeURIComponent(targetId) + "&limit=1"
      );
      const customer = rows[0];
      if (!customer) return jsonError("客户记录不存在。", 404);
      if (actor.role !== "admin" && customer.owner_id !== actor.user_id) return jsonError("只能联系当前归属自己的客户。", 403);
      if (channel === "wecom" && !customer.wecom_contact_verified_at) return jsonError("该客户尚未由管理员核验企业微信 external_userid，不能创建企业微信消息。", 409);
      allowedRecipient = String(customer[contactKey(channel)] || "");
      customerId = customer.id;
      consentCustomerId = customer.id;
      if (intent === "prospecting") return jsonError("已建档客户不能使用AI新线索开发用途。", 400);
    } else if (targetKey === "prospect_lead_id") {
      if (intent !== "prospecting") return jsonError("AI线索只能使用新客户开发用途。", 400);
      if (channel === "wecom") return jsonError("AI线索必须先转为CRM客户，并由管理员绑定企业微信 external_userid 后才能使用企业微信渠道。", 409);
      const rows = await serviceFetch<Prospect[]>(
        "ai_prospect_leads?select=id,status,verification_status,qualification_score,evidence_confidence,claimed_by,claim_expires_at,contacts&id=eq." + encodeURIComponent(targetId) + "&limit=1"
      );
      const lead = rows[0];
      if (!lead) return jsonError("AI线索不存在。", 404);
      const claimActive = !lead.claim_expires_at || new Date(lead.claim_expires_at).getTime() > Date.now();
      if (lead.status !== "claimed" || lead.verification_status !== "approved" ||
          lead.qualification_score < 50 || !["high", "medium"].includes(lead.evidence_confidence) ||
          lead.claimed_by !== actor.user_id || !claimActive) {
        return jsonError("该线索未通过管理员审核、资质评分不足、未由当前销售员认领或认领已过期，禁止发送开发消息。", 403);
      }
      allowedRecipient = contactFromProspect(lead.contacts, channel);
      prospectLeadId = lead.id;
      consentProspectId = lead.id;
    } else {
      if (intent !== "order_notification") return jsonError("订单消息必须使用订单通知用途。", 400);
      const rows = await serviceFetch<Order[]>(
        "crm_orders?select=id,owner_id,customer_id&id=eq." + encodeURIComponent(targetId) + "&limit=1"
      );
      const order = rows[0];
      if (!order) return jsonError("订单记录不存在。", 404);
      if (actor.role !== "admin" && order.owner_id !== actor.user_id) return jsonError("只能发送自己负责订单的客户通知。", 403);
      const customers = await serviceFetch<Customer[]>(
        "crm_customers?select=id,owner_id,email,phone,whatsapp,wechat,wecom_external_userid,wecom_contact_verified_at&id=eq." + encodeURIComponent(order.customer_id) + "&limit=1"
      );
      const customer = customers[0];
      if (!customer) return jsonError("订单关联客户不存在。", 409);
      if (actor.role !== "admin" && customer.owner_id !== actor.user_id) return jsonError("该订单关联客户不属于当前销售员，禁止发送消息。", 403);
      if (channel === "wecom" && !customer.wecom_contact_verified_at) return jsonError("订单客户尚未由管理员核验企业微信 external_userid，不能发送企业微信通知。", 409);
      allowedRecipient = String(customer[contactKey(channel)] || "");
      consentCustomerId = customer.id;
      orderId = order.id;
    }

    const recipient = normalizeRecipient(channel, recipientInput);
    const expectedRecipient = normalizeRecipient(channel, allowedRecipient);
    if (!expectedRecipient || recipient !== expectedRecipient) {
      return jsonError("收件人必须与该客户/线索在CRM中保存的对应渠道联系方式一致。", 403);
    }

    const blacklist = await findBlacklist(channel, recipient);
    let status: "draft" | "blocked" | "sent" | "failed" = mode === "draft" ? "draft" : "blocked";
    let errorCode: string | null = null;
    let errorMessage: string | null = null;
    let providerMessageId: string | null = null;
    let sentAt: string | null = null;

    let providerDispatch = "disabled";
    let providerMetadata: Record<string, unknown> = {};
    const precreatedLog: { current: { id: string; status: string } | null } = { current: null };
    const ensureSendingAudit = async () => {
      if (precreatedLog.current) return;
      const rows = await serviceFetch<Array<{ id: string; status: string }>>("crm_message_logs", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          channel, direction: "outbound", customer_id: customerId,
          prospect_lead_id: prospectLeadId, order_id: orderId,
          recipient: recipientInput, subject: subject || null, body_text: bodyText,
          status: "sending", created_by: actor.user_id, approved_by: actor.user_id, approved_at: new Date().toISOString(),
          metadata: { intent, mode, permission_gateway: "phase2", provider_dispatch: channel === "email" ? "netease_smtp" : "meta_whatsapp_cloud_api" }
        })
      });
      if (!rows[0]) throw new Error("发送前无法建立消息审计记录，已取消发送。");
      precreatedLog.current = rows[0];
    };

    if (blacklist) {
      status = "blocked";
      errorCode = "RECIPIENT_BLACKLISTED";
      errorMessage = "收件人或邮箱域名已在CRM黑名单中，禁止联系。";
    } else if (mode === "send") {
      const accounts = await serviceFetch<ChannelAccount[]>(
        "crm_channel_accounts?select=channel,connection_status,is_enabled&channel=eq." + encodeURIComponent(channel) + "&limit=1"
      );
      const account = accounts[0];
      if (!account?.is_enabled || account.connection_status !== "connected") {
        errorCode = "CHANNEL_NOT_CONNECTED";
        errorMessage = "渠道尚未完成官方授权或管理员启用，消息未发送。";
      } else if (channel === "email") {
        try {
          const mailboxes = await serviceFetch<Array<{ encrypted_credentials: string; outbound_host: string; outbound_port: number; connection_status: string; email_address: string }>>(
            "crm_email_accounts?select=encrypted_credentials,outbound_host,outbound_port,connection_status,email_address&provider=eq.netease_free&order=updated_at.desc&limit=1"
          );
          const mailbox = mailboxes[0];
          if (!mailbox || mailbox.connection_status !== "verified") {
            throw new Error("网易企业邮箱尚未完成SMTP授权验证，已阻止发送。");
          }
          await ensureSendingAudit();
          const html = "<div style=\\"font-family:Arial,sans-serif;white-space:pre-wrap;line-height:1.65\\">" + escapeHtml(bodyText).replace(/\n/g,"<br>") + "</div>";
          const result = await sendNetEaseEmail({
            encryptedCredentials: mailbox.encrypted_credentials,
            smtpHost: mailbox.outbound_host,
            smtpPort: mailbox.outbound_port,
            to: recipient,
            subject,
            html
          });
          providerMessageId = result.messageId;
          providerDispatch = "netease_smtp";
          providerMetadata = { provider: "netease_smtp", sender: mailbox.email_address };
          status = "sent";
          sentAt = new Date().toISOString();
        } catch (error) {
          status = "failed";
          errorCode = "EMAIL_PROVIDER_ERROR";
          errorMessage = error instanceof Error ? error.message : "网易企业邮发送失败；未确认发送。";
        }
      } else if (channel !== "whatsapp") {
        errorCode = "PROVIDER_ADAPTER_NOT_RELEASED";
        errorMessage = "该渠道的官方发送适配器尚未完成上线验收，消息未发送。";
      } else {
        const templateName = String(body.template_name || "").trim();
        const templateLanguage = String(body.template_language || "en_US").trim();
        const templateParameters = Array.isArray(body.template_parameters)
          ? body.template_parameters.map(value => String(value).slice(0, 1024)).slice(0, 20)
          : [];
        const inboundQuery = consentCustomerId
          ? "customer_id=eq." + encodeURIComponent(consentCustomerId)
          : "customer_phone=eq." + encodeURIComponent(recipient);
        const inboundRows = await serviceFetch<Array<{ provider_timestamp: string }>>(
          "crm_whatsapp_inbox?select=provider_timestamp&" + inboundQuery + "&order=provider_timestamp.desc&limit=1"
        );
        const lastInboundAt = inboundRows[0]?.provider_timestamp ? new Date(inboundRows[0].provider_timestamp).getTime() : 0;
        const withinServiceWindow = lastInboundAt > 0 && Date.now() - lastInboundAt <= 24 * 60 * 60 * 1000;
        const requiresTemplate = Boolean(templateName) || !withinServiceWindow || intent === "prospecting";

        if (requiresTemplate && !templateName) {
          errorCode = "WHATSAPP_TEMPLATE_REQUIRED";
          errorMessage = "当前不在客户主动发消息后的24小时服务窗口内，或属于新客户开发；必须使用Meta已批准模板。";
        } else if (requiresTemplate) {
          const consentFilter = consentCustomerId
            ? "customer_id=eq." + encodeURIComponent(consentCustomerId)
            : "prospect_lead_id=eq." + encodeURIComponent(consentProspectId || "");
          const consents = await serviceFetch<Array<{ consent_status: string; created_at: string }>>(
            "crm_channel_consents?select=consent_status,created_at&channel=eq.whatsapp&" + consentFilter + "&order=created_at.desc&limit=1"
          );
          if (consents[0]?.consent_status !== "granted") {
            errorCode = "WHATSAPP_OPT_IN_REQUIRED";
            errorMessage = "主动模板消息必须有可追溯的WhatsApp接收授权；当前客户/线索没有有效授权记录。";
          } else {
            const templates = await serviceFetch<Array<{ id: string; provider_template_name: string; language: string; variables: unknown }>>(
              "crm_message_templates?select=id,provider_template_name,language,variables&channel=eq.whatsapp&provider_template_name=eq." +
              encodeURIComponent(templateName) + "&language=eq." + encodeURIComponent(templateLanguage) +
              "&approval_status=eq.approved&is_active=eq.true&limit=1"
            );
            const approvedTemplate = templates[0];
            if (!approvedTemplate) {
              errorCode = "WHATSAPP_TEMPLATE_NOT_APPROVED";
              errorMessage = "模板未在CRM登记为启用且Meta已批准的模板，禁止发送。";
            } else {
              try {
                await ensureSendingAudit();
                const result = await sendWhatsAppTemplate(recipient, templateName, templateLanguage, templateParameters);
                providerMessageId = result.messageId;
                providerDispatch = "meta_whatsapp_cloud_api";
                providerMetadata = { template_id: approvedTemplate.id, template_name: templateName, template_language: templateLanguage };
                status = "sent";
                sentAt = new Date().toISOString();
              } catch (error) {
                status = "failed";
                errorCode = (error as { code?: string }).code || "WHATSAPP_PROVIDER_ERROR";
                errorMessage = error instanceof Error ? error.message : "Meta WhatsApp API发送失败。";
                providerMetadata = { provider: "meta_whatsapp_cloud_api", provider_code: (error as { providerCode?: number }).providerCode || null };
              }
            }
          }
        } else {
          try {
            await ensureSendingAudit();
            const result = await sendWhatsAppText(recipient, bodyText);
            providerMessageId = result.messageId;
            providerDispatch = "meta_whatsapp_cloud_api";
            status = "sent";
            sentAt = new Date().toISOString();
          } catch (error) {
            status = "failed";
            errorCode = (error as { code?: string }).code || "WHATSAPP_PROVIDER_ERROR";
            errorMessage = error instanceof Error ? error.message : "Meta WhatsApp API发送失败。";
            providerMetadata = { provider: "meta_whatsapp_cloud_api", provider_code: (error as { providerCode?: number }).providerCode || null };
          }
        }
      }
    }

    if (precreatedLog.current) {
      await serviceFetch("crm_message_logs?id=eq." + encodeURIComponent(precreatedLog.current.id), {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          status, provider_message_id: providerMessageId, sent_at: sentAt,
          error_code: errorCode, error_message: errorMessage,
          metadata: { intent, mode, permission_gateway: "phase2", provider_dispatch: providerDispatch, ...providerMetadata }
        })
      });
    }

    const inserted = precreatedLog.current ? [] : await serviceFetch<Array<{ id: string; status: string }>>("crm_message_logs", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        channel,
        direction: "outbound",
        customer_id: customerId,
        prospect_lead_id: prospectLeadId,
        order_id: orderId,
        recipient: recipientInput,
        subject: subject || null,
        body_text: bodyText,
        status,
        created_by: actor.user_id,
        approved_by: mode === "send" ? actor.user_id : null,
        approved_at: mode === "send" ? new Date().toISOString() : null,
        provider_message_id: providerMessageId,
        sent_at: sentAt,
        error_code: errorCode,
        error_message: errorMessage,
        metadata: { intent, mode, permission_gateway: "phase2", provider_dispatch: providerDispatch, ...providerMetadata }
      })
    });
    const log = precreatedLog.current || inserted[0];
    if (!log) return jsonError("消息审计记录未能保存，请稍后重试。", 502);
    if (prospectLeadId && status === "sent") {
      const workflows = await serviceFetch<Array<{id:string}>>("crm_prospect_workflows?select=id&prospect_lead_id=eq."+encodeURIComponent(prospectLeadId)+"&limit=1");
      if (workflows[0]) await serviceFetch("crm_prospect_workflows?id=eq."+encodeURIComponent(workflows[0].id), {
        method:"PATCH", headers:{Prefer:"return=minimal"},
        body:JSON.stringify({stage:"email_sent",draft_status:"sent",last_contacted_at:sentAt,next_action:"等待客户回复并按计划跟进",updated_at:new Date().toISOString()})
      });
      if(channel==="email"){
        const replies=await serviceFetch<Array<{id:string}>>("crm_prospect_email_inbox?select=id&prospect_lead_id=eq."+encodeURIComponent(prospectLeadId)+"&sender=eq."+encodeURIComponent(recipient)+"&reply_status=eq.draft&order=received_at.desc&limit=1");
        if(replies[0])await serviceFetch("crm_prospect_email_inbox?id=eq."+encodeURIComponent(replies[0].id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({reply_status:"sent"})});
      }
    }

    return NextResponse.json({
      ok: true,
      message_id: log.id,
      provider_message_id: providerMessageId,
      status: log.status,
      sent: status === "sent",
      message: status === "draft"
        ? "草稿已保存，尚未发送。"
        : status === "sent"
          ? "Meta已接受WhatsApp发送请求，最终送达状态以Webhook回执为准。"
          : errorMessage || "发送请求未执行。"
    }, { status: status === "draft" ? 201 : status === "sent" ? 200 : 202 });
  } catch (error) {
    console.error("CRM message permission gateway failed:", error);
    return jsonError(error instanceof Error ? error.message : "消息处理失败。", 500);
  }
}
