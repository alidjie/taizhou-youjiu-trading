"use client";

import { useEffect, useState } from "react";

type Props = { accessToken: string };
type Status = { configured: boolean; connected: boolean; site: string | null; sites: string[] };

export default function BingWebmasterConnector({ accessToken }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [selectedSite, setSelectedSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/crm/seo/bing", {
        headers: { Authorization: "Bearer " + accessToken }, cache: "no-store"
      });
      const result = await response.json() as Status & { error?: string };
      if (!response.ok) throw new Error(result.error || "Bing Webmaster status check failed.");
      setStatus(result);
      const preferred = result.sites.find(site => { try { return new URL(site).hostname === "www.almcp.com"; } catch { return false; } })
        || result.sites.find(site => { try { return new URL(site).hostname === "almcp.com"; } catch { return false; } });
      setSelectedSite(result.site || preferred || "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Bing Webmaster status check failed.");
    } finally { setBusy(false); }
  }

  useEffect(() => { if (accessToken) void load(); }, [accessToken]);

  async function act(action: "bind" | "sync") {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/crm/seo/bing", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ action, siteUrl: selectedSite }), cache: "no-store"
      });
      const result = await response.json() as { error?: string; rows_read?: number; rows_written?: number; site?: string };
      if (!response.ok) throw new Error(result.error || "Bing Webmaster operation failed.");
      if (action === "bind") {
        setMessage("已绑定 Bing Webmaster 站点：" + String(result.site || selectedSite));
        await load();
      } else {
        setMessage("Bing Webmaster 同步完成：读取 " + String(result.rows_read || 0) + " 条日统计，写入 " + String(result.rows_written || 0) + " 条。");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Bing Webmaster operation failed.");
    } finally { setBusy(false); }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="text-xs font-bold tracking-widest text-sky-700">BING WEBMASTER · JSON / HTTP REST</div>
        <h3 className="mt-1 font-bold">Bing Webmaster Tools 官方数据接入</h3>
        <p className="mt-1 text-xs text-slate-500">读取 Bing 官方每日搜索点击和曝光统计；API Key 仅在服务端使用，不写入浏览器或数据库。</p>
      </div>
      <span className={"rounded-full px-3 py-1 text-xs font-semibold " + (status?.connected ? "bg-emerald-50 text-emerald-700" : status?.configured ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500")}>
        {status?.connected ? "站点已绑定" : status?.configured ? "凭证已配置 · 待绑定" : "待配置 API Key"}
      </span>
    </div>
    <div className="flex flex-wrap gap-2">
      <select value={selectedSite} onChange={event => setSelectedSite(event.target.value)} disabled={!status?.sites.length || busy} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm">
        <option value="">选择 Bing 已验证站点</option>
        {(status?.sites || []).map(site => <option key={site} value={site}>{site}</option>)}
      </select>
      <button type="button" onClick={() => void load()} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">检查连接</button>
      <button type="button" onClick={() => void act("bind")} disabled={busy || !selectedSite || !status?.configured} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white">绑定站点</button>
      <button type="button" onClick={() => void act("sync")} disabled={busy || !status?.connected} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white">同步官方数据</button>
    </div>
    <p className="text-xs text-slate-500">当前同步范围：Bing 每日全站搜索流量统计。查询词、页面级报表将在接口结构核验后分阶段加入，不会用估算值填充。</p>
    {message && <p role="status" className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{message}</p>}
  </section>;
}
