"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Asset = {
  id: string; public_url: string; original_name: string; collection: string;
  image_title: string | null; alt_text: string | null; caption: string | null;
  description: string | null; seo_keywords: string[]; is_decorative: boolean;
  focal_point_x: number | null; focal_point_y: number | null;
  seo_review_status: "needs_review" | "optimized" | "not_applicable";
  width: number | null; height: number | null; mime_type: string; file_size: number;
};

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-600";

export default function MediaSeoManager({ token }: { token: string }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [targetMarket, setTargetMarket] = useState("Global B2B");
  const [extraContext, setExtraContext] = useState("");
  const [draft, setDraft] = useState({
    image_title: "", alt_text: "", caption: "", description: "", seo_keywords: "",
    is_decorative: false, focal_point_x: "", focal_point_y: "", seo_review_status: "needs_review" as Asset["seo_review_status"]
  });

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const query = new URLSearchParams({
        select: "id,public_url,original_name,collection,image_title,alt_text,caption,description,seo_keywords,is_decorative,focal_point_x,focal_point_y,seo_review_status,width,height,mime_type,file_size",
        status: "eq.active", order: "created_at.desc", limit: "300"
      });
      const response = await fetch(SUPABASE_URL + "/rest/v1/crm_media_assets?" + query.toString(), {
        headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token }, cache: "no-store"
      });
      if (!response.ok) throw new Error("图片资产读取失败：" + response.status);
      const rows = await response.json() as Asset[];
      setAssets(rows);
    } catch (e) { setError(e instanceof Error ? e.message : "读取图片失败"); }
    finally { setBusy(false); }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const open = (asset: Asset) => {
    setSelected(asset);
    setDraft({
      image_title: asset.image_title || "", alt_text: asset.alt_text || "", caption: asset.caption || "",
      description: asset.description || "", seo_keywords: (asset.seo_keywords || []).join(", "),
      is_decorative: asset.is_decorative, focal_point_x: asset.focal_point_x == null ? "" : String(asset.focal_point_x),
      focal_point_y: asset.focal_point_y == null ? "" : String(asset.focal_point_y),
      seo_review_status: asset.seo_review_status || "needs_review"
    });
    setError(""); setNotice("");
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/crm/media/seo", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({
          asset_id: selected.id, ...draft,
          seo_keywords: draft.seo_keywords.split(/[,，]/).map(x => x.trim()).filter(Boolean).slice(0, 12),
          focal_point_x: draft.focal_point_x === "" ? null : Number(draft.focal_point_x),
          focal_point_y: draft.focal_point_y === "" ? null : Number(draft.focal_point_y)
        })
      });
      const result = await response.json() as { error?: string; asset?: Partial<Asset> };
      if (!response.ok) throw new Error(result.error || "SEO 保存失败");
      setNotice("图片 SEO 信息已保存。");
      await load();
      if (result.asset) setSelected({ ...selected, ...result.asset });
    } catch (e) { setError(e instanceof Error ? e.message : "保存失败"); }
    finally { setBusy(false); }
  };

  const generateWithAI = async () => {
    if (!selected) return;
    setAiBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/crm/media/seo/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ asset_id: selected.id, language: targetLanguage, market: targetMarket, extra_context: extraContext })
      });
      const result = await response.json() as { error?: string; generated?: { image_title: string; alt_text: string; caption: string; description: string; seo_keywords: string[]; is_decorative: boolean }; model?: string };
      if (!response.ok || !result.generated) throw new Error(result.error || "AI SEO/GEO 生成失败");
      setDraft(v => ({
        ...v,
        image_title: result.generated!.image_title || "",
        alt_text: result.generated!.alt_text || "",
        caption: result.generated!.caption || "",
        description: result.generated!.description || "",
        seo_keywords: (result.generated!.seo_keywords || []).slice(0, 12).join(", "),
        is_decorative: result.generated!.is_decorative === true,
        seo_review_status: "needs_review"
      }));
      setNotice("AI 已根据图片及可用产品资料生成 SEO/GEO 草稿（" + (result.model || "Gemini") + "）。请检查事实和关键词，可直接手动修改；草稿尚未保存。");
    } catch (e) { setError(e instanceof Error ? e.message : "AI SEO/GEO 生成失败"); }
    finally { setAiBusy(false); }
  };

  const filtered = assets.filter(asset =>
    (filter === "all" || asset.seo_review_status === filter) &&
    (!search || [asset.original_name, asset.image_title, asset.alt_text, asset.collection, ...(asset.seo_keywords || [])].join(" ").toLowerCase().includes(search.toLowerCase()))
  );
  const missing = assets.filter(x => x.seo_review_status === "needs_review").length;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-black">图片 SEO 管理</h2><p className="mt-1 text-sm text-slate-500">管理图片 ALT、标题、说明、关键词与焦点位置；不自动堆砌关键词。</p></div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm"><b>{missing}</b> 张图片待优化 / 共 {assets.length} 张</div>
    </div>
    {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {notice && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,.8fr)]">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-2">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索文件名、标题、ALT 或关键词" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
          <select value={filter} onChange={e => setFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="all">全部状态</option><option value="needs_review">待优化</option><option value="optimized">已优化</option><option value="not_applicable">不适用</option>
          </select>
          <button onClick={() => void load()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">刷新</button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {filtered.map(asset => <button key={asset.id} onClick={() => open(asset)} className={"overflow-hidden rounded-lg border text-left "+(selected?.id === asset.id ? "border-emerald-600 ring-2 ring-emerald-100" : "border-slate-200")}>
            <div className="aspect-[4/3] bg-slate-100"><img src={asset.public_url} alt={asset.is_decorative ? "" : (asset.alt_text || asset.original_name)} className="h-full w-full object-contain" loading="lazy"/></div>
            <div className="p-2"><div className="truncate text-xs font-semibold">{asset.image_title || asset.original_name}</div><div className="mt-1 text-[11px] text-slate-500">{asset.seo_review_status === "optimized" ? "已优化" : asset.seo_review_status === "not_applicable" ? "不适用" : "待优化"} · {asset.collection}</div></div>
          </button>)}
          {!filtered.length && <p className="col-span-full py-10 text-center text-sm text-slate-400">{busy ? "正在加载…" : "暂无图片资产；请先在图片资产库上传图片。"}</p>}
        </div>
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        {!selected ? <div className="py-16 text-center text-sm text-slate-400">选择一张图片，编辑 SEO 信息</div> : <form onSubmit={save} className="space-y-3">
          <div className="rounded-xl border border-lime-200 bg-lime-50/60 p-3 space-y-3">
            <div><div className="text-sm font-bold text-slate-900">AI 图片 SEO + GEO 优化</div><p className="mt-1 text-xs leading-5 text-slate-600">识别图片主体，并结合已关联的产品型号资料生成五项文案。AI 只生成草稿，不会覆盖数据库；确认后再保存。</p></div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-semibold">文案语言<select value={targetLanguage} onChange={e => setTargetLanguage(e.target.value)} className={input}><option>English</option><option>Chinese</option><option>Spanish</option><option>French</option><option>Arabic</option><option>Portuguese</option></select></label>
              <label className="text-xs font-semibold">目标市场<input value={targetMarket} onChange={e => setTargetMarket(e.target.value)} maxLength={100} className={input} placeholder="Global B2B / Africa / Pakistan"/></label>
            </div>
            <label className="block text-xs font-semibold">补充上下文（可选）<input value={extraContext} onChange={e => setExtraContext(e.target.value)} maxLength={500} className={input} placeholder="例如：用于产品详情页，突出 OEM/ODM 采购场景"/></label>
            <button type="button" onClick={() => void generateWithAI()} disabled={aiBusy || busy} className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{aiBusy ? "AI 正在识别图片并生成文案…" : "✦ AI 生成 / 重新优化 SEO + GEO"}</button>
          </div>
          <div className="flex items-center gap-3"><img src={selected.public_url} alt="" className="h-16 w-20 rounded-lg bg-slate-100 object-contain"/><div className="min-w-0"><div className="truncate text-sm font-bold">{selected.original_name}</div><div className="text-xs text-slate-500">{selected.width || "?"} × {selected.height || "?"} · {selected.mime_type} · {Math.round(selected.file_size / 1024)} KB</div></div></div>
          <label className="block text-sm font-semibold">图片 SEO 标题<input value={draft.image_title} onChange={e => setDraft(v => ({...v, image_title:e.target.value}))} maxLength={160} className={input} placeholder="例如 YOUJIU 72V Electric Motorcycle Side View"/></label>
          <label className="block text-sm font-semibold">ALT 替代文本<input value={draft.alt_text} onChange={e => setDraft(v => ({...v, alt_text:e.target.value}))} maxLength={500} disabled={draft.is_decorative} className={input} placeholder="客观描述图片中可见的产品、角度和关键特征"/></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_decorative} onChange={e => setDraft(v => ({...v, is_decorative:e.target.checked, alt_text:e.target.checked ? "" : v.alt_text}))}/>这是纯装饰图片（ALT 留空）</label>
          <label className="block text-sm font-semibold">图片说明 / Caption<textarea value={draft.caption} onChange={e => setDraft(v => ({...v, caption:e.target.value}))} maxLength={300} rows={2} className={input}/></label>
          <label className="block text-sm font-semibold">图片描述<textarea value={draft.description} onChange={e => setDraft(v => ({...v, description:e.target.value}))} maxLength={1000} rows={3} className={input}/></label>
          <label className="block text-sm font-semibold">SEO 关键词（逗号分隔，最多 12 个）<input value={draft.seo_keywords} onChange={e => setDraft(v => ({...v, seo_keywords:e.target.value}))} className={input} placeholder="electric motorcycle, 72V electric bike"/></label>
          <div className="grid grid-cols-2 gap-3"><label className="text-sm font-semibold">焦点 X（0–100）<input type="number" min="0" max="100" step="0.1" value={draft.focal_point_x} onChange={e => setDraft(v => ({...v, focal_point_x:e.target.value}))} className={input}/></label><label className="text-sm font-semibold">焦点 Y（0–100）<input type="number" min="0" max="100" step="0.1" value={draft.focal_point_y} onChange={e => setDraft(v => ({...v, focal_point_y:e.target.value}))} className={input}/></label></div>
          <label className="block text-sm font-semibold">审核状态<select value={draft.seo_review_status} onChange={e => setDraft(v => ({...v, seo_review_status:e.target.value as Asset["seo_review_status"]}))} className={input}><option value="needs_review">待优化</option><option value="optimized">已优化</option><option value="not_applicable">不适用</option></select></label>
          <button disabled={busy || aiBusy} className="w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? "保存中…" : "保存图片 SEO 信息"}</button>
        </form>}
      </section>
    </div>
  </div>;
}
