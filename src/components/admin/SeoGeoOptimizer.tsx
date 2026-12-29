"use client";

import { useState } from "react";

type Result = {
  seo_title: string;
  meta_description: string;
  primary_keyword: string;
  secondary_keywords: string[];
  search_intents: string[];
  answer_summary: string;
  key_facts: string[];
  entities: string[];
  faq_suggestions: string[];\n  faq_items: Array<{ question: string; answer: string }>;
  internal_link_topics: string[];
  citation_requirements: string[];
  improvement_actions: string[];
  schema_recommendation: string;
  quality_review: {
    score: number;
    keyword_intent: number;
    content_depth: number;
    citability: number;
    factual_accuracy_sources: number;
    seo_schema: number;
    internal_linking: number;
    image_readability: number;
    freshness: number;
    blocking_issues: string[];
    notes: string;
  };
};

type Props = {
  accessToken: string;
  contentType: "blog" | "faq";
  source: Record<string, unknown>;
  onApply: (result: Result) => void;
};

export default function SeoGeoOptimizer({ accessToken, contentType, source, onApply }: Props) {
  const [market, setMarket] = useState("Pakistan and African markets");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [applied, setApplied] = useState(false);
  const [qualityGate, setQualityGate] = useState<{status:string;can_apply:boolean;reason:string}|null>(null);

  async function optimize() {
    setBusy(true);
    setError("");
    setResult(null);
    setApplied(false);
    setQualityGate(null);
    try {
      const response = await fetch("/api/crm/seo-geo/optimize", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...source, content_type: contentType, market, locale: typeof source.locale === "string" ? source.locale : "en" }),
      });
      const payload = await response.json() as { generated?: Result; quality_gate?: {status:string;can_apply:boolean;reason:string}; error?: string };
      if (!response.ok || !payload.generated || !payload.quality_gate) throw new Error(payload.error || "SEO/GEO optimization failed.");
      setResult(payload.generated);
      setQualityGate(payload.quality_gate);
    } catch (e) {
      setError(e instanceof Error ? e.message : "SEO/GEO optimization failed.");
    } finally {
      setBusy(false);
    }
  }

  const scoreColor = result && result.quality_review.score >= 85 ? "text-emerald-700" : result && result.quality_review.score >= 70 ? "text-amber-700" : "text-red-700";

  return <section className="border border-[#a3e635]/50 bg-[#f8fbea] p-4 md:p-5 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="text-[10px] font-black tracking-widest text-[#668b16]">AI SEARCH VISIBILITY</div><h3 className="font-black text-base mt-1">SEO & GEO 智能优化</h3><p className="text-xs text-slate-600 mt-1">生成建议预览，不会自动保存或发布。</p></div>
      <button type="button" onClick={() => void optimize()} disabled={busy} className="bg-[#101923] text-white px-4 py-3 text-xs font-bold disabled:opacity-50">{busy ? "AI 分析中…" : "AI SEO/GEO 优化"}</button>
    </div>
    <label className="block text-xs font-bold">目标市场<input value={market} onChange={e => setMarket(e.target.value)} className="block w-full mt-2 border border-slate-300 bg-white px-3 py-2 text-sm font-normal" /></label>
    {error && <p role="alert" className="text-sm text-red-700 whitespace-pre-wrap">{error}</p>}
    {result && <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#d8e5b4] pb-3"><div><div className="text-xs font-bold">内容质量评估（非排名预测）</div><p className="text-[11px] text-slate-500 mt-1">{result.quality_review.notes}</p><p className="text-[11px] font-bold mt-2">{qualityGate?.status==="review_ready"?"达到内部预审门槛":qualityGate?.status==="admin_review"?"需要管理员人工复核":qualityGate?.status==="revision_required"?"必须修改后重新评估":"存在阻断问题"}</p><p className="text-[11px] text-slate-600 mt-1">{qualityGate?.reason}</p></div><div className={`text-3xl font-black tabular-nums ${scoreColor}`}>{result.quality_review.score}<span className="text-xs text-slate-500">/100</span></div></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">{[{label:"关键词/意图",value:result.quality_review.keyword_intent,max:15},{label:"内容深度",value:result.quality_review.content_depth,max:15},{label:"可引用性",value:result.quality_review.citability,max:15},{label:"事实与来源",value:result.quality_review.factual_accuracy_sources,max:20},{label:"SEO/Schema",value:result.quality_review.seo_schema,max:15},{label:"内链价值",value:result.quality_review.internal_linking,max:10},{label:"图片/可读性",value:result.quality_review.image_readability,max:5},{label:"更新维护",value:result.quality_review.freshness,max:5}].map(item=><div key={item.label} className="bg-white border border-slate-200 p-2"><div className="text-slate-500">{item.label}</div><div className="font-black mt-1 tabular-nums">{item.value}<span className="font-normal text-slate-400">/{item.max}</span></div></div>)}</div>
      <div className="grid md:grid-cols-2 gap-3 text-xs">
        <div className="bg-white border border-slate-200 p-3"><b>SEO Title</b><p className="mt-2">{result.seo_title}</p></div>
        <div className="bg-white border border-slate-200 p-3"><b>Meta Description</b><p className="mt-2">{result.meta_description}</p></div>
        <div className="bg-white border border-slate-200 p-3"><b>核心关键词</b><p className="mt-2">{result.primary_keyword}</p><p className="mt-1 text-slate-500">{result.secondary_keywords.join(" · ")}</p></div>
        <div className="bg-white border border-slate-200 p-3"><b>搜索意图</b><p className="mt-2">{result.search_intents.join(" · ")}</p></div>
      </div>
      <div className="bg-white border border-slate-200 p-3 text-xs"><b>AI 可引用摘要 / Direct Answer</b><p className="mt-2 leading-6">{result.answer_summary}</p></div>
      {result.key_facts.length > 0 && <div className="text-xs"><b>提取的事实</b><ul className="list-disc pl-5 mt-2 space-y-1">{result.key_facts.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
      {result.citation_requirements.length > 0 && <div className="border-l-2 border-amber-500 bg-amber-50 p-3 text-xs"><b>需要核实的来源与事实</b><ul className="list-disc pl-5 mt-2 space-y-1">{result.citation_requirements.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
      {result.quality_review.blocking_issues.length > 0 && <div className="border-l-2 border-red-500 bg-red-50 p-3 text-xs"><b>阻断问题</b><ul className="list-disc pl-5 mt-2 space-y-1">{result.quality_review.blocking_issues.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
      {result.improvement_actions.length > 0 && <div className="text-xs"><b>建议修改</b><ul className="list-disc pl-5 mt-2 space-y-1">{result.improvement_actions.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
      {result.faq_items?.length > 0 && <div className="bg-white border border-slate-200 p-3 text-xs"><b>可加入正文的 FAQ（答案须人工核对）</b><ul className="list-disc pl-5 mt-2 space-y-2">{result.faq_items.map((item,i)=><li key={i}><b>{item.question}</b><p className="mt-1 text-slate-600">{item.answer}</p></li>)}</ul></div>}\n      {result.faq_suggestions.length > 0 && <div className="text-xs"><b>相关 FAQ 问题建议</b><ul className="list-disc pl-5 mt-2 space-y-1">{result.faq_suggestions.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
      {result.internal_link_topics.length > 0 && <div className="text-xs"><b>建议内链主题</b><p className="mt-2 text-slate-600">{result.internal_link_topics.join(" · ")}</p></div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#d8e5b4] pt-3"><p className="text-[10px] text-slate-500">Schema 建议：{result.schema_recommendation}</p><button type="button" disabled={!qualityGate?.can_apply || applied} onClick={() => { try { onApply(result); setApplied(true); } catch (e) { setError(e instanceof Error ? e.message : "应用建议失败，请重试。"); } }} className="bg-[#a3e635] text-[#101923] px-4 py-3 text-xs font-black disabled:opacity-40 disabled:cursor-not-allowed">{!qualityGate?.can_apply?"质量门禁未通过，暂不可应用":applied?"已应用到当前草稿":"应用建议到当前草稿"}</button></div>
      {applied && <p role="status" aria-live="polite" className="border border-emerald-200 bg-emerald-50 px-3 py-3 text-xs font-bold text-emerald-800">应用成功：SEO 元数据已填入草稿；Direct Answer、Key Facts 和 FAQ 已作为可见正文内容追加。请人工核对事实与来源，再点击“保存文章”。</p>}
    </div>}
  </section>;
}
