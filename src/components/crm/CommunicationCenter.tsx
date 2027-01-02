"use client";

import { useCallback, useEffect, useState } from "react";

const API = "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type Channel = {
  channel: "wecom" | "whatsapp" | "email";
  account_label: string;
  account_identifier: string | null;
  connection_status: "disconnected" | "pending" | "connected" | "manual" | "error";
  is_enabled: boolean;
  is_default: boolean;
  last_verified_at: string | null;
  last_error: string | null;
};
type Mailbox = { email_address:string; inbound_protocol:"imap"|"pop3"; inbound_host:string; inbound_port:number; outbound_host:string; outbound_port:number; connection_status:string; last_verified_at:string|null; last_error:string|null } | null;
type MessageLog = {
  id: string;
  channel: "wecom" | "whatsapp" | "email";
  direction: "inbound" | "outbound";
  recipient: string;
  subject: string | null;
  body_text: string;
  status: string;
  created_at: string;
  sent_at: string | null;
  customer_id: string | null;
  prospect_lead_id: string | null;
  order_id: string | null;
};
type WhatsAppInboxMessage = { id: string; provider_message_id: string; customer_phone: string; profile_name: string | null; body_text: string; message_type: string; provider_timestamp: string; customer_id: string | null; received_at: string };
type EmailInboxMessage = { id:string; provider_message_id:string; prospect_lead_id:string; sender:string; recipient:string; subject:string; body_text:string; received_at:string; intent:string|null; intent_confidence:string|null; reply_subject:string|null; reply_body:string|null; reply_status:string|null };
type Props = { token: string; role: "admin" | "finance" | "sales" | "factory" };
const channelLabels: Record<Channel["channel"], string> = {
  wecom: "企业微信 WeCom",
  whatsapp: "WhatsApp Business",
  email: "现有业务邮件"
};
const statusLabels: Record<Channel["connection_status"], string> = {
  disconnected: "尚未连接",
  pending: "等待授权",
  connected: "已连接",
  manual: "人工邮件客户端",
  error: "连接异常"
};
const messageStatus: Record<string, string> = {
  draft: "草稿", queued: "待发送", sending: "发送中", sent: "已发送",
  delivered: "已送达", read: "已读", failed: "失败", blocked: "权限拦截", received: "已收到"
};
const fmt = (value: string | null) => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "—";

export default function CommunicationCenter({ token, role }: Props) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [logs, setLogs] = useState<MessageLog[]>([]);
  const [whatsappInbox, setWhatsappInbox] = useState<WhatsAppInboxMessage[]>([]);
  const [emailInbox, setEmailInbox] = useState<EmailInboxMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [providerAction, setProviderAction] = useState("");
  const [filter, setFilter] = useState("all");
  const [mailbox, setMailbox] = useState<Mailbox>(null);
  const [emailAddress, setEmailAddress] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [activePage, setActivePage] = useState<"overview"|"email"|"wecom"|"whatsapp">("overview");
  const [emailEnableBusy, setEmailEnableBusy] = useState(false);

  const request = useCallback(async <T,>(path: string): Promise<T> => {
    const response = await fetch(API + "/rest/v1/" + path, {
      headers: { apikey: KEY, Authorization: "Bearer " + token },
      cache: "no-store"
    });
    const body = await response.text();
    if (!response.ok) throw new Error(body || "读取消息中心数据失败");
    return body ? JSON.parse(body) as T : [] as T;
  }, [token]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [accountRows, logRows] = await Promise.all([
        request<Channel[]>("crm_channel_accounts?select=*&order=channel.asc"),
        request<MessageLog[]>("crm_message_logs?select=id,channel,direction,recipient,subject,body_text,status,created_at,sent_at,customer_id,prospect_lead_id,order_id&order=created_at.desc&limit=100")
      ]);
      const inboxResponse = await fetch("/api/crm/whatsapp/inbox", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const inboxResult = await inboxResponse.json() as { ok?: boolean; messages?: WhatsAppInboxMessage[] };
      if (!inboxResponse.ok || !inboxResult.ok) throw new Error("读取WhatsApp收件箱失败");
      const emailInboxResponse = await fetch("/api/crm/email/inbox", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const emailInboxResult = await emailInboxResponse.json() as { ok?:boolean; messages?:EmailInboxMessage[] };
      if (!emailInboxResponse.ok || !emailInboxResult.ok) throw new Error("读取邮件收件箱失败");
      setChannels(accountRows);
      setLogs(logRows);
      setWhatsappInbox(inboxResult.messages || []);
      setEmailInbox(emailInboxResult.messages || []);
      if (role === "admin") {
        const mailboxResponse = await fetch("/api/crm/email/connect", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
        const mailboxResult = await mailboxResponse.json() as { ok?:boolean; account?:Mailbox; error?:string };
        if (mailboxResponse.ok && mailboxResult.ok) {
          setMailbox(mailboxResult.account || null);
          if (mailboxResult.account?.email_address) setEmailAddress(mailboxResult.account.email_address);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "消息中心加载失败");
    } finally {
      setLoading(false);
    }
  }, [request, token, role]);

  useEffect(() => { if (token) void load(); }, [load, token]);

  const visibleLogs = logs.filter(log => activePage === "overview" ? (filter === "all" || log.channel === filter) : log.channel === activePage);
  const connectedCount = channels.filter(row => row.connection_status === "connected" && row.is_enabled).length;
  const runWhatsAppAction = useCallback(async (action: "verify" | "enable" | "templates/sync" | "subscribe") => {
    setProviderAction(action);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/crm/whatsapp/" + action, {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: "{}"
      });
      const result = await response.json() as { ok?: boolean; message?: string; error?: string; total?: number; approved?: number };
      if (!response.ok || !result.ok) throw new Error(result.error || "WhatsApp操作失败。");
      setNotice(result.message || `已同步 ${result.total || 0} 个模板，其中 ${result.approved || 0} 个已获Meta批准。`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "WhatsApp操作失败。");
    } finally {
      setProviderAction("");
    }
  }, [load, token]);


  const connectNetEase = useCallback(async () => {
    setEmailBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/crm/email/connect", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailAddress, password: emailPassword })
      });
      const result = await response.json() as { ok?:boolean; message?:string; error?:string; account?:Mailbox; imap_fallback_reason?:string|null };
      if (!response.ok || !result.ok) throw new Error(result.error || "网易邮箱验证失败。");
      setMailbox(result.account || null);
      setEmailPassword("");
      setNotice((result.message || "网易邮箱授权验证通过。") + (result.account?.inbound_protocol === "pop3" ? " 当前账号未通过IMAP验证，已回退为POP3；后续同步能力会受限。" : " 已通过IMAP验证。"));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "网易邮箱验证失败。");
    } finally {
      setEmailBusy(false);
    }
  }, [emailAddress, emailPassword, load, token]);
  const enableEmailSending = useCallback(async () => {
    setEmailEnableBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/crm/email/enable", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: "{}"
      });
      const result = await response.json() as { ok?:boolean; message?:string; error?:string };
      if (!response.ok || !result.ok) throw new Error(result.error || "启用邮件发送失败。");
      setNotice(result.message || "网易企业邮发送渠道已启用。");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "启用邮件发送失败。");
    } finally {
      setEmailEnableBusy(false);
    }
  }, [load, token]);


  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-black">{activePage === "overview" ? "多渠道消息中心" : activePage === "email" ? "邮件消息" : activePage === "wecom" ? "企业微信消息" : "WhatsApp 消息"}</h2>
        <p className="mt-1 text-sm text-slate-500">统一管理客户沟通渠道、消息记录和后续自动化通知。WhatsApp Cloud API 服务端已接入；只有完成 Meta 账号验证并经管理员启用后才允许真实发送。</p>
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50">
        {loading ? "刷新中…" : "刷新"}
      </button>
    </div>

    {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

    <nav className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
      {([{id:"overview",label:"渠道总览"},{id:"email",label:"邮件"},{id:"wecom",label:"企业微信"},{id:"whatsapp",label:"WhatsApp"}] as const).map(item => <button key={item.id} type="button" onClick={() => setActivePage(item.id)} className={"rounded-lg px-4 py-2 text-sm font-semibold " + (activePage === item.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>{item.label}</button>)}
    </nav>

    <div className="grid gap-3 md:grid-cols-3">
      {channels.filter(channel => activePage === "overview" || channel.channel === activePage).map(channel => <article key={channel.channel} className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold">{channelLabels[channel.channel]}</h3>
          <span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (channel.connection_status === "connected" && channel.is_enabled ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800")}>
            {channel.channel === "email" && mailbox?.connection_status === "verified" ? (channel.is_enabled ? "网易邮箱已连接 · 发送已启用" : "邮箱协议已验证 · 发送未启用") : statusLabels[channel.connection_status]}
          </span>
        </div>
        <p className="mt-3 text-sm text-slate-600">{channel.account_label}</p>
        <p className="mt-1 break-all text-xs text-slate-400">{channel.account_identifier || "尚未绑定账号标识"}</p>
        <div className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
          {channel.channel === "wecom" && "待接入企业微信自建应用及客户联系/消息 API。正式发送必须使用已核验的 external_userid，不能把客户个人 WeChat ID 当作企业微信收件人。"}
          {channel.channel === "whatsapp" && "Meta WhatsApp Cloud API 服务端接口已开发；等待配置账号凭证、验证号码、订阅 Webhook 并完成真实收发验收。WhatsApp 号码与普通电话字段严格分开。"}
          {channel.channel === "email" && "使用已验证的网易企业邮箱 SMTP；发送由业务员在 CRM 中明确提交，并写入服务端审计记录。"}
        </div>
        {channel.channel === "email" && role === "admin" && <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-sm font-bold text-slate-800">网易企业邮免费版 · 首期连接验证</div>
          <p className="mt-1 text-xs leading-5 text-slate-500">只验证SMTP授权及IMAP/POP3收件协议，不发送邮件、不读取邮件正文、不导入历史邮件。凭据仅在服务端加密保存，浏览器不会读取已保存密码。</p>
          {mailbox && <div className="mt-2 rounded-md bg-white p-2 text-xs text-slate-700">
            <div>验证账号：{mailbox.email_address}</div>
            <div>收件协议：{mailbox.inbound_protocol.toUpperCase()} · {mailbox.inbound_host}:{mailbox.inbound_port}</div>
            <div>发件协议：SMTP · {mailbox.outbound_host}:{mailbox.outbound_port}</div>
            <div>验证状态：{mailbox.connection_status === "verified" ? "协议与授权验证通过" : mailbox.connection_status}</div>
            <div>最近验证：{fmt(mailbox.last_verified_at)}</div>
          </div>}
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            <input type="email" autoComplete="username" value={emailAddress} onChange={event => setEmailAddress(event.target.value)} placeholder="网易企业邮箱完整地址" className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            <input type="password" autoComplete="new-password" value={emailPassword} onChange={event => setEmailPassword(event.target.value)} placeholder="客户端授权码 / 邮箱密码" className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void connectNetEase()} disabled={emailBusy || !emailAddress || !emailPassword} className="rounded-lg bg-lime-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">{emailBusy ? "正在验证协议…" : "验证并安全保存邮箱授权"}</button>
            <span className="text-xs text-slate-500">不会触发真实客户邮件发送。</span>
          </div>
        </div>}
        {channel.channel === "email" && role === "admin" && mailbox?.connection_status === "verified" && !channel.is_enabled && <button type="button" onClick={() => void enableEmailSending()} disabled={emailEnableBusy} className="mt-3 rounded-lg bg-lime-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">{emailEnableBusy ? "正在启用…" : "管理员启用邮件发送"}</button>}
        {channel.channel === "email" && channel.is_enabled && <div className="mt-3 rounded-md bg-emerald-50 p-2 text-xs text-emerald-800">网易 SMTP 已启用。CRM 中由业务员明确提交的邮件将通过此邮箱发送；不会后台自动群发。</div>}
        <div className="mt-3 text-xs text-slate-400">
          {channel.channel === "whatsapp" && role === "admin" && <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void runWhatsAppAction("verify")} disabled={Boolean(providerAction)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {providerAction === "verify" ? "验证中…" : "验证 Meta 账号"}
          </button>
          <button type="button" onClick={() => void runWhatsAppAction("subscribe")} disabled={Boolean(providerAction)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {providerAction === "subscribe" ? "订阅中…" : "订阅 Webhook"}
          </button>
          <button type="button" onClick={() => void runWhatsAppAction("templates/sync")} disabled={Boolean(providerAction)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">
            {providerAction === "templates/sync" ? "同步中…" : "同步已批准模板"}
          </button>
          {channel.connection_status === "connected" && !channel.is_enabled && <button type="button" onClick={() => void runWhatsAppAction("enable")} disabled={Boolean(providerAction)} className="rounded-lg bg-lime-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">
            {providerAction === "enable" ? "启用中…" : "管理员启用发送"}
          </button>}
        </div>}
        {channel.is_enabled ? "管理员已启用" : "发送功能未启用"}
          {channel.last_verified_at ? " · 最近验证：" + fmt(channel.last_verified_at) : ""}
        </div>
      </article>)}
      {!channels.length && !loading && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">尚未初始化渠道配置，请检查数据库迁移是否已部署。</div>}
    </div>

    {activePage === "overview" && <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">消息发送权限状态</h3>
          <p className="mt-1 text-sm text-slate-500">已连接且经管理员启用的渠道数：{connectedCount} / 3</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">权限网关已启用；发送需人工提交</span>
      </div>
      <ul className="mt-3 grid gap-2 text-sm text-slate-600 md:grid-cols-2">
        <li>• AI 线索必须审核通过、可信度达标并由当前销售人员认领。</li>
        <li>• 已拒绝、待审核、未认领或认领过期线索禁止开发消息。</li>
        <li>• 客户消息必须验证客户归属、CRM 角色及收件人有效性。</li>
        <li>• 黑名单和 WhatsApp 授权证据、24小时服务窗口、Meta批准模板均在发送前校验。</li>
        <li>• 订单、物流、单据和财务通知需按事件配置授权规则。</li>
        <li>• WhatsApp 仅在 Meta 账号验证、管理员启用、客户权限及会话/模板规则全部通过后调用官方 API；其他未验收渠道仍会拦截。</li><li>• 所有未来真实发送必须取得服务端回执并写入审计记录。</li>
      </ul>
    </div>}

    {(activePage === "overview" || activePage === "email") && <div className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 p-4">
        <h3 className="font-bold">邮件收件箱</h3>
        <p className="mt-1 text-xs text-slate-500">显示已进入 CRM 邮件收件记录的客户回复；网易 IMAP 新邮件自动同步将在下一阶段接入。当前不会导入绑定前的历史邮件。</p>
      </div>
      <div className="divide-y divide-slate-100">
        {emailInbox.map(message => <article key={message.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold">{message.subject || "（无主题）"}</div>
            <span className="text-xs text-slate-400">{fmt(message.received_at)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">发件人：{message.sender} · 收件人：{message.recipient}</div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">{message.body_text.slice(0,3000)}</p>
          <div className="mt-2 text-xs text-slate-400">AI意图：{message.intent || "待分析"}{message.intent_confidence ? " · 可信度：" + message.intent_confidence : ""} · 回复状态：{message.reply_status || "未生成"}</div>
          {message.reply_body && <div className="mt-3 rounded-lg bg-slate-50 p-3"><div className="text-xs font-semibold text-slate-500">{message.reply_subject || "AI回复草稿"}</div><p className="mt-1 whitespace-pre-wrap text-sm">{message.reply_body.slice(0,2000)}</p></div>}
        </article>)}
        {!emailInbox.length && <div className="p-8 text-center text-sm text-slate-400">暂无已同步的客户邮件。完成网易 IMAP 新邮件同步后，这里将显示收件内容与 AI 回复草稿。</div>}
      </div>
    </div>}

    {(activePage === "overview" || activePage === "whatsapp") && <div className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 p-4">
        <h3 className="font-bold">WhatsApp 入站消息</h3>
        <p className="mt-1 text-xs text-slate-500">通过 Meta Webhook 接收；未匹配 CRM 客户的消息仅管理员可见，不会自动变成已审核销售线索。</p>
      </div>
      <div className="divide-y divide-slate-100">
        {whatsappInbox.map(message => <article key={message.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold">{message.profile_name || "WhatsApp 客户"} · {message.customer_phone}</div>
            <span className="text-xs text-slate-400">{fmt(message.provider_timestamp)}</span>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">{message.body_text}</p>
          <div className="mt-2 text-xs text-slate-400">{message.customer_id ? "已匹配 CRM 客户" : "尚未匹配 CRM 客户"} · {message.message_type}</div>
        </article>)}
        {!whatsappInbox.length && <div className="p-8 text-center text-sm text-slate-400">暂无入站 WhatsApp 消息。</div>}
      </div>
    </div>}

    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div><h3 className="font-bold">统一消息记录</h3><p className="mt-1 text-xs text-slate-500">仅显示当前账号按 CRM 数据权限可查看的记录。</p></div>
        <select value={filter} onChange={event => setFilter(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="all">全部渠道</option><option value="wecom">企业微信</option><option value="whatsapp">WhatsApp</option><option value="email">邮件</option>
        </select>
      </div>
      <div className="divide-y divide-slate-100">
        {visibleLogs.map(log => <article key={log.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold">{channelLabels[log.channel]} · {log.direction === "outbound" ? "发出" : "收到"}</div>
            <div className="text-xs text-slate-400">{fmt(log.created_at)}</div>
          </div>
          <div className="mt-1 text-sm text-slate-600">收件人：{log.recipient} · 状态：{messageStatus[log.status] || log.status}</div>
          {log.subject && <div className="mt-1 text-sm font-medium">{log.subject}</div>}
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-500">{log.body_text.slice(0, 500)}</p>
          <div className="mt-2 text-xs text-slate-400">{log.order_id ? "关联订单" : log.prospect_lead_id ? "关联 AI 线索" : log.customer_id ? "关联客户" : "未关联业务对象"}{log.sent_at ? " · 服务端确认时间：" + fmt(log.sent_at) : ""}</div>
        </article>)}
        {!visibleLogs.length && <div className="p-10 text-center text-sm text-slate-400">暂无消息记录。各渠道消息会分别显示在对应页面，并保留统一审计记录。</div>}
      </div>
    </div>

    {role === "admin" && <p className="text-xs leading-5 text-slate-400">账号凭证（企业微信 Secret、Meta App Secret、Access Token、Webhook Token）不会存入 CRM 业务表，也不会显示在浏览器。后续通过服务端环境变量或 Vault 管理。</p>}
  </div>;
}
