"use client";

import { useState } from "react";

type Props = { accessToken: string };

const platforms = [
  ["chatgpt", "ChatGPT Search"],
  ["gemini", "Gemini"],
  ["perplexity", "Perplexity"],
  ["google_ai_overview", "Google AI Overviews"],
  ["bing_copilot", "Bing Copilot"],
  ["other", "Other AI search"]
];

export default function GeoVisibilityRecorder({ accessToken }: Props) {
  const [platform, setPlatform] = useState("chatgpt");
  const [locale, setLocale] = useState("en");
  const [market, setMarket] = useState("Global");
  const [prompt, setPrompt] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [citedUrls, setCitedUrls] = useState("");
  const [brandMentioned, setBrandMentioned] = useState(false);
  const [domainCited, setDomainCited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    if (!prompt.trim()) { setMessage("请填写实际测试的问题。"); return; }
    const urls = [...new Set(citedUrls.split(/\r?\n/).map(value => value.trim()).filter(Boolean))];
    try {
      for (const value of urls) {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:") throw new Error("引用链接必须使用 HTTPS。");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "引用链接格式不正确。");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
      const response = await fetch(base + "/rest/v1/crm_geo_visibility_checks", {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          platform, prompt: prompt.trim(), locale, target_market: market.trim() || "Global",
          monitoring_method: "manual_sample", brand_mentioned: brandMentioned,
          domain_cited: domainCited, cited_urls: urls, response_excerpt: excerpt.trim() || null,
          checked_at: new Date().toISOString()
        }),
        cache: "no-store"
      });
      if (!response.ok) {
        const details = (await response.text()).slice(0, 300);
        throw new Error("保存 AI 可见度记录失败（" + response.status + "）： " + details);
      }
      setMessage("已保存一条 " + (platforms.find(item => item[0] === platform)?.[1] || platform) + " 抽样记录。请在情报中心点击“刷新数据”查看统计。");
      setPrompt(""); setExcerpt(""); setCitedUrls(""); setBrandMentioned(false); setDomainCited(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败。");
    } finally { setBusy(false); }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <div><div className="text-xs font-bold tracking-widest text-violet-700">GENERATIVE ENGINE OPTIMIZATION</div>
      <h3 className="mt-1 font-bold">AI 搜索可见度抽样监测</h3>
      <p className="mt-1 text-xs text-slate-500">记录真实查询结果，跟踪 YOUJIU 品牌是否被提及、almcp.com 是否被引用。每条数据均保留平台、市场、问题和证据。</p>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <label className="text-xs font-semibold">AI 平台<select value={platform} onChange={event => setPlatform(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm">{platforms.map(item => <option key={item[0]} value={item[0]}>{item[1]}</option>)}</select></label>
      <label className="text-xs font-semibold">语言 / Locale<input value={locale} onChange={event => setLocale(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm" placeholder="en / ur / fr" /></label>
      <label className="text-xs font-semibold">目标市场<input value={market} onChange={event => setMarket(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm" placeholder="Pakistan / Kenya / Global" /></label>
    </div>
    <label className="block text-xs font-semibold">实际测试问题<textarea value={prompt} onChange={event => setPrompt(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" placeholder="例如: Which electric motorcycle manufacturers in China supply CKD kits to distributors in Pakistan?" /></label>
    <label className="block text-xs font-semibold">AI 回答摘要 / 证据摘录<textarea value={excerpt} onChange={event => setExcerpt(event.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" placeholder="粘贴简短回答摘要，避免保存无关的完整长篇内容。" /></label>
    <label className="block text-xs font-semibold">AI 引用的 URL（每行一个）<textarea value={citedUrls} onChange={event => setCitedUrls(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" placeholder="https://www.almcp.com/..." /></label>
    <div className="flex flex-wrap gap-5 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={brandMentioned} onChange={event => setBrandMentioned(event.target.checked)} />回答提及 YOUJIU</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={domainCited} onChange={event => setDomainCited(event.target.checked)} />引用 almcp.com</label>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => void save()} disabled={busy} className="rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "保存中…" : "保存抽样记录"}</button>
      <span className="text-xs text-slate-500">手动实测数据；不代表 AI 平台全部回答或固定排名。</span>
    </div>
    {message && <p role="status" className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{message}</p>}
  </section>;
}
