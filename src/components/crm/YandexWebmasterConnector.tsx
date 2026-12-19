"use client";

import { useEffect, useState } from "react";

type Props = { accessToken: string };
type Site = { host_id: string; url: string; verified: boolean };
type Status = { configured: boolean; connected: boolean; site: string | null; sites: Site[] };

export default function YandexWebmasterConnector({ accessToken }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [oauthToken, setOauthToken] = useState("");
  const [selectedHost, setSelectedHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/crm/seo/yandex", { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" });
      const result = await response.json() as Status & { error?: string };
      if (!response.ok) throw new Error(result.error || "Yandex Webmaster status check failed.");
      setStatus(result);
      const preferred = result.sites.find(site => site.url.toLowerCase().replace(/\/$/, "") === "https://www.almcp.com")
        || result.sites.find(site => site.url.toLowerCase().replace(/\/$/, "") === "https://almcp.com");
      setSelectedHost(result.sites.find(site => site.url === result.site)?.host_id || preferred?.host_id || "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Yandex Webmaster status check failed.");
    } finally { setBusy(false); }
  }

  useEffect(() => { if (accessToken) void load(); }, [accessToken]);

  async function post(body: Record<string, string>) {
    const response = await fetch("/api/crm/seo/yandex", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
      body: JSON.stringify(body), cache: "no-store"
    });
    const result = await response.json() as { error?: string; sites?: Site[]; suggested_host_id?: string; site?: string; rows_read?: number; rows_written?: number; date_from?: string; date_to?: string };
    if (!response.ok) throw new Error(result.error || "Yandex Webmaster request failed.");
    return result;
  }

  async function connect() {
    setBusy(true); setMessage("");
    try {
      const result = await post({ action: "connect", token: oauthToken });
      setOauthToken("");
      setStatus(current => ({ configured: true, connected: Boolean(current?.site), site: current?.site || null, sites: result.sites || [] }));
      setSelectedHost(result.suggested_host_id || result.sites?.find(site => site.url.toLowerCase().includes("almcp.com"))?.host_id || "");
      setMessage("Yandex OAuth Token 验证成功。请选择已验证的 almcp.com 站点并绑定。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Yandex token connection failed.");
    } finally { setBusy(false); }
  }

  async function bind() {
    setBusy(true); setMessage("");
    try {
      const result = await post({ action: "bind", hostId: selectedHost });
      setMessage("已绑定 Yandex Webmaster 站点：" + String(result.site || ""));
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Yandex site binding failed.");
    } finally { setBusy(false); }
  }

  async function sync() {
    setBusy(true); setMessage("");
    try {
      const result = await post({ action: "sync" });
      setMessage("同步完成：读取 " + String(result.rows_read || 0) + " 条，写入 " + String(result.rows_written || 0) + " 条；数据区间 " + String(result.date_from || "") + " 至 " + String(result.date_to || "") + "。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Yandex data sync failed.");
    } finally { setBusy(false); }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="text-xs font-bold tracking-widest text-red-700">YANDEX WEBMASTER · API V4</div>
        <h3 className="mt-1 font-bold">Yandex Webmaster 官方数据接入</h3>
        <p className="mt-1 text-xs text-slate-500">读取站点搜索展示、点击及平均展示位置；Token 在服务端使用 AES-256-GCM 加密保存。</p>
      </div>
      <span className={"rounded-full px-3 py-1 text-xs font-semibold " + (status?.connected ? "bg-emerald-50 text-emerald-700" : status?.configured ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500")}>
        {status?.connected ? "站点已绑定" : status?.configured ? "账号已连接 · 待绑定" : "待连接 OAuth Token"}
      </span>
    </div>
    {!status?.configured && <div className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
      请先在 Yandex OAuth 注册应用，并启用 Yandex Webmaster 的只读访问权限。获取 Token 后粘贴到下方。不要把 Token 发到聊天窗口或邮件。
    </div>}
    <div className="flex flex-col gap-2 sm:flex-row">
      <input type="password" autoComplete="off" value={oauthToken} onChange={event => setOauthToken(event.target.value)} placeholder="粘贴 Yandex OAuth Token（仅提交到 CRM 服务端）" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <button type="button" onClick={() => void connect()} disabled={busy || !oauthToken.trim()} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white">验证并安全保存 Token</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <select value={selectedHost} onChange={event => setSelectedHost(event.target.value)} disabled={!status?.sites.length || busy} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm">
        <option value="">选择 Yandex 已验证站点</option>
        {(status?.sites || []).map(site => <option key={site.host_id} value={site.host_id}>{site.url}{site.verified ? " · 已验证" : " · 未验证"}</option>)}
      </select>
      <button type="button" onClick={() => void load()} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">检查连接</button>
      <button type="button" onClick={() => void bind()} disabled={busy || !selectedHost} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white">绑定站点</button>
      <button type="button" onClick={() => void sync()} disabled={busy || !status?.connected} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white">同步官方数据</button>
    </div>
    <p className="text-xs text-slate-500">当前同步范围：最近 90 天全站每日搜索展示、点击及平均展示位置。查询词明细和页面明细将在完成账号实测后再扩展，不使用模拟数据。</p>
    {message && <p role="status" className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{message}</p>}
  </section>;
}
