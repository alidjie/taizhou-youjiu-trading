"use client";

import { useEffect, useState } from "react";

type Props = { accessToken: string };

export default function IndexNowSubmission({ accessToken }: Props) {
  const [urls, setUrls] = useState("");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [lastCount, setLastCount] = useState(0);

  useEffect(() => {
    let active = true;
    void fetch("/api/crm/seo/indexnow", {
      headers: { Authorization: "Bearer " + accessToken },
      cache: "no-store"
    }).then(async response => {
      const result = await response.json() as { configured?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || "IndexNow status unavailable.");
      if (active) setConfigured(Boolean(result.configured));
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "IndexNow status unavailable.");
    });
    return () => { active = false; };
  }, [accessToken]);

  async function submit() {
    const list = [...new Set(urls.split(/\r?\n/).map(value => value.trim()).filter(Boolean))];
    if (!list.length) { setMessage("请先填写需要通知搜索引擎的完整 URL，每行一个。"); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/crm/seo/indexnow", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ urls: list }),
        cache: "no-store"
      });
      const result = await response.json() as { error?: string; accepted?: number; submitted?: number; status_code?: number };
      if (!response.ok) throw new Error(result.error || "IndexNow submission failed.");
      setLastCount(Number(result.accepted || result.submitted || 0));
      setMessage("IndexNow 已接收提交请求（HTTP " + String(result.status_code || "—") + "），共 " + String(result.accepted || result.submitted || 0) + " 个 URL。注意：这不代表搜索引擎已经收录。");
      setUrls("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "IndexNow 提交失败。");
    } finally { setBusy(false); }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><div className="text-xs font-bold tracking-widest text-emerald-700">BING + INDEXNOW ECOSYSTEM</div>
        <h3 className="mt-1 font-bold">IndexNow URL 主动通知</h3>
        <p className="mt-1 text-xs text-slate-500">用于新发布、更新或删除的产品、Blog、FAQ 页面；通知参与 IndexNow 的搜索引擎及时重新抓取。</p>
      </div>
      <span className={"rounded-full px-3 py-1 text-xs font-semibold " + (configured ? "bg-emerald-50 text-emerald-700" : configured === false ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500")}>
        {configured ? "服务端密钥已配置" : configured === false ? "待配置服务端密钥" : "检查中"}
      </span>
    </div>
    {configured === false && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">需要在 Vercel Production 添加 INDEXNOW_API_KEY。系统会通过公开 key 文件验证域名所有权，密钥不会发送到浏览器。</p>}
    <label className="block text-xs font-semibold text-slate-700">待通知 URL（每行一个，仅允许 www.almcp.com）</label>
    <textarea value={urls} onChange={event => setUrls(event.target.value)} rows={5} placeholder={"https://www.almcp.com/products/electric-motorcycle/model-a\nhttps://www.almcp.com/blog/example"} className="w-full rounded-lg border border-slate-300 p-3 text-sm" />
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => void submit()} disabled={busy || !configured} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? "提交中…" : "通知搜索引擎"}</button>
      <span className="text-xs text-slate-500">最多 100 个 URL / 次；重复 URL 自动去重。</span>
      {lastCount > 0 && <span className="text-xs text-emerald-700">最近提交：{lastCount} 个</span>}
    </div>
    {message && <p role="status" className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{message}</p>}
  </section>;
}
