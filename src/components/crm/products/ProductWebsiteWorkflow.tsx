"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { CmsMarketingBlock } from "../../../lib/cms";
import type { CRMProfile } from "../auth/CRMAuthProvider";
import ProductMarketingSections from "../../../components/ProductMarketingSections";

type Draft = {
  name:string; model_code:string; category:string; factory_id:string; short_description:string; description:string;
  hero_image:string; gallery_text:string; specifications_text:string; features_text:string;
  certifications_text:string; seo_title:string; seo_description:string; skd_price_usd:string; skd_price_cny:string;
  ckd_price_usd:string; ckd_price_cny:string; packing_quantity_40hq:string; featured:boolean; sort_order:string;
  custom_attributes_text:string;
};
type ReviewLog = { id:string; action?:string; from_status?:string|null; to_status?:string|null; created_at?:string; note?:string|null; notes?:string|null };
type Workflow = {
  status?:string; score_total?:number; score_breakdown?:Record<string,number>;
  risk_flags?:Array<string|Record<string,unknown>>; updated_at?:string;
};
type Props = {
  productId?:string; token:string; profile:CRMProfile; req:<T>(path:string,init?:RequestInit)=>Promise<T>;
  draft:Draft; setDraft:Dispatch<SetStateAction<Draft>>;
  blocks:CmsMarketingBlock[]; setBlocks:React.Dispatch<React.SetStateAction<CmsMarketingBlock[]>>; onPickImage:(blockId:string)=>void;
};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const options:Array<{value:CmsMarketingBlock["type"];label:string;hint:string}>= [
 {value:"story",label:"产品故事 / 技术介绍",hint:"产品定位、设计理念、技术路线"},
 {value:"image_text",label:"图文介绍",hint:"结构细节、工艺、材料与功能"},
 {value:"feature_grid",label:"核心优势卡片",hint:"每行填写：优势标题 | 具体说明"},
 {value:"spec_grid",label:"扩展参数卡片",hint:"每行填写：参数名称 | 参数值"},
 {value:"configuration",label:"可选配置方案",hint:"每行填写：配置项目 | 说明"},
 {value:"applications",label:"应用场景",hint:"每行填写：场景标题 | 使用价值"},
 {value:"comparison_table",label:"对比参数表",hint:"表头：参数 | 本产品 | 对比项"},
 {value:"supply_capability",label:"供应与交付能力",hint:"供应链、MOQ、交期、检验与装柜量"},
 {value:"faq",label:"采购 FAQ",hint:"每行填写：采购问题 | 已核实回答"},
 {value:"video",label:"产品视频",hint:"YouTube / Vimeo 链接"},
 {value:"gallery",label:"产品图库",hint:"每行填写：图片说明 | Cloudflare R2 图片 URL"},
 {value:"downloads",label:"下载资料",hint:"每行填写：文件名称 | 文件 URL"},
 {value:"cta",label:"询盘行动区",hint:"产品专属询盘入口"}
];
const lines=(value:string)=>value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const makeContent=(draft:Draft,blocks:CmsMarketingBlock[])=>({
 name:draft.name,model_code:draft.model_code,short_description:draft.short_description,description:draft.description,
 hero_image:draft.hero_image,specifications:Object.fromEntries(lines(draft.specifications_text).map(line=>{const i=line.indexOf(":");return i<0?[line,""]:[line.slice(0,i).trim(),line.slice(i+1).trim()]})),
 features:lines(draft.features_text),certifications:lines(draft.certifications_text),seo_title:draft.seo_title,
 seo_description:draft.seo_description,marketing_blocks:blocks
});

export default function ProductWebsiteWorkflow({productId,token,profile,req,draft,setDraft,blocks,setBlocks,onPickImage}:Props){
 const [workflow,setWorkflow]=useState<Workflow|null>(null),[logs,setLogs]=useState<ReviewLog[]>([]);
 const [keywords,setKeywords]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[aiBusy,setAiBusy]=useState(false),[message,setMessage]=useState("");
 const [blockType,setBlockType]=useState<CmsMarketingBlock["type"]>("story");
 const [preview,setPreview]=useState(false);
 const canReview=profile.role==="admin";
 const reload=useCallback(async()=>{
  if(!productId||profile.role!=="admin")return;
  try{
   const [rows,history]=await Promise.all([
    req<Workflow[]>("product_content_workflow?select=*&product_id=eq."+encodeURIComponent(productId)+"&limit=1"),
    req<ReviewLog[]>("product_content_review_log?select=*&product_id=eq."+encodeURIComponent(productId)+"&order=created_at.desc&limit=30")
   ]);
   setWorkflow(rows[0]||null);setLogs(history);
  }catch(e){setMessage(e instanceof Error?e.message:"审核记录读取失败。");}
 },[productId,profile.role,req]);
 useEffect(()=>{void reload();},[reload]);
 async function generate(target:"all"|"description"|"seo"|"faq"){
  if(!draft.name.trim()){setMessage("请先填写产品名称。");return;}
  setAiBusy(true);setMessage("");
  try{
   const response=await fetch("/api/products/generate-copy",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({product:{...draft,specifications:lines(draft.specifications_text),features:lines(draft.features_text),certifications:lines(draft.certifications_text),gallery:lines(draft.gallery_text)},target,keywords:lines(keywords.replace(/,/g,"\n"))})});
   const data=await response.json() as {generated?:{short_description?:string;description?:string;features?:string[];seo_title?:string;seo_description?:string;marketing_blocks?:CmsMarketingBlock[]};error?:string};
   if(!response.ok||!data.generated)throw new Error(data.error||"AI 内容生成失败。");
   const g=data.generated;
   if(target==="all"||target==="description")setDraft(v=>({...v,short_description:g.short_description||v.short_description,description:g.description||v.description,...(target==="all"&&Array.isArray(g.features)?{features_text:g.features.join("\n")}:{})}));
   if(target==="all"||target==="seo")setDraft(v=>({...v,seo_title:g.seo_title||v.seo_title,seo_description:g.seo_description||v.seo_description}));
   if(Array.isArray(g.marketing_blocks)){
    if(target==="faq"){const faq=g.marketing_blocks.find(x=>x.type==="faq");if(faq)setBlocks(rows=>[...rows.filter(x=>x.type!=="faq"),faq]);}
    else if(target==="all")setBlocks(g.marketing_blocks);
   }
   setMessage("AI 草稿已生成。请核实所有技术参数、认证、性能和交付声明后保存。");
  }catch(e){setMessage(e instanceof Error?e.message:"AI 内容生成失败。");}finally{setAiBusy(false);}
 }
 async function review(action:"score"|"review"|"revision"|"approve"){
  if(!productId){setMessage("请先保存产品资料和官网草稿，再进行审核。");return;}
  if(action==="approve"&&!canReview){setMessage("只有管理员可以批准内容。");return;}
  setBusy(true);setMessage("");
  try{
   if(action==="approve"){
    const result=await req<{approved?:boolean;error?:string}>("rpc/crm_approve_product_content",{method:"POST",body:JSON.stringify({p_product_id:productId,p_score:workflow?.score_total||0,p_breakdown:workflow?.score_breakdown||{},p_risks:workflow?.risk_flags||[],p_keywords:lines(keywords.replace(/,/g,"\n")),p_note:note})});
    if(result?.approved===false)throw new Error(result.error||"批准失败。");
    setMessage("批准请求已提交；请检查工作流状态和审核记录确认数据库结果。");
   }else{
    const response=await fetch("/api/products/review-workflow",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({product_id:productId,action,content:makeContent(draft,blocks),keywords:lines(keywords.replace(/,/g,"\n")),notes:note})});
    const data=await response.json() as {workflow?:Workflow;error?:string};
    if(!response.ok)throw new Error(data.error||"审核操作失败。");
    if(data.workflow)setWorkflow(data.workflow);
    setMessage(action==="score"?"AI 评分已更新。":action==="review"?"已提交审核。":"已退回修改。");
   }
   await reload();
  }catch(e){setMessage(e instanceof Error?e.message:"审核操作失败。");}finally{setBusy(false);}
 }
 function addBlock(){
  const title=options.find(x=>x.value===blockType)?.label||"";
  const content:Record<string,string>={title,eyebrow:"",body:"",items:"",image_url:"",image_alt:"",image_position:"left",headers:"Parameter | This model | Alternative",video_url:"",button_label:"Request a Quote",button_url:"/inquiry"};
  setBlocks(rows=>[...rows,{id:crypto.randomUUID(),type:blockType,enabled:true,sort_order:rows.length,content}]);
 }
 function updateBlock(id:string,key:string,value:string){setBlocks(rows=>rows.map(b=>b.id===id?{...b,content:{...b.content,[key]:value}}:b));}
 function move(index:number,direction:-1|1){setBlocks(rows=>{const next=[...rows],to=index+direction;if(to<0||to>=next.length)return rows;[next[index],next[to]]=[next[to],next[index]];return next.map((b,i)=>({...b,sort_order:i}));});}
 function remove(id:string){setBlocks(rows=>rows.filter(b=>b.id!==id).map((b,i)=>({...b,sort_order:i})));}

 return <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
  <div><h2 className="font-bold">官网内容与 AI 审核工作流</h2><p className="mt-1 text-xs text-slate-500">官网内容先保存为草稿；审核通过后由管理员发布。AI 评分不能替代人工核实。</p></div>
  {canReview?<div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">AI 文案与 SEO 辅助</h3><span className="text-xs text-slate-500">不自动发布</span></div>
   <label className="mt-3 block text-sm">目标关键词（逗号或换行分隔）<textarea value={keywords} onChange={e=>setKeywords(e.target.value)} rows={2} className={input+" mt-1"}/></label>
   <div className="mt-3 flex flex-wrap gap-2">{([["all","生成整套内容"],["description","重写产品简介"],["seo","生成 SEO"],["faq","生成采购 FAQ"]] as const).map(([target,label])=><button key={target} type="button" disabled={aiBusy} onClick={()=>void generate(target)} className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{aiBusy?"生成中…":label}</button>)}</div>
  </div>:<div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">AI 文案生成、评分和内容审批仅对 CMS 管理员开放。工厂账号可维护产品技术资料；官网草稿由管理员统一审核。</div>}
  <div className="rounded-lg border border-slate-200 p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">官网营销内容模块</h3><p className="mt-1 text-xs text-slate-500">支持添加、编辑、启用、停用、排序和删除。请先保存产品资料，再进行 AI 评分；评分针对数据库中已保存的官网草稿版本。</p></div><div className="flex gap-2"><select value={blockType} onChange={e=>setBlockType(e.target.value as CmsMarketingBlock["type"])} className="rounded-lg border px-2 py-2 text-xs">{options.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select><button type="button" onClick={addBlock} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">添加模块</button><button type="button" onClick={()=>setPreview(true)} className="rounded-lg border px-3 py-2 text-xs">预览官网内容</button></div></div>
   <div className="mt-4 space-y-3">{blocks.map((block,index)=><article key={block.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{index+1}. {options.find(x=>x.value===block.type)?.label||block.type}</b><div className="flex flex-wrap items-center gap-3 text-xs"><label className="flex items-center gap-1"><input type="checkbox" checked={block.enabled!==false} onChange={e=>setBlocks(rows=>rows.map(x=>x.id===block.id?{...x,enabled:e.target.checked}:x))}/>启用</label><button type="button" disabled={index===0} onClick={()=>move(index,-1)}>上移</button><button type="button" disabled={index===blocks.length-1} onClick={()=>move(index,1)}>下移</button><button type="button" onClick={()=>remove(block.id)} className="text-red-700">删除</button></div></div>
    <p className="mt-1 text-xs text-slate-500">{options.find(x=>x.value===block.type)?.hint}</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
     <label className="text-xs font-semibold">模块标题<input value={block.content.title||""} onChange={e=>updateBlock(block.id,"title",e.target.value)} className={input+" mt-1"}/></label>
     <label className="text-xs">眉题<input value={block.content.eyebrow||""} onChange={e=>updateBlock(block.id,"eyebrow",e.target.value)} className={input+" mt-1"}/></label>
     {block.type!=="video"&&<label className="text-xs sm:col-span-2">正文<textarea rows={3} value={block.content.body||""} onChange={e=>updateBlock(block.id,"body",e.target.value)} className={input+" mt-1"}/></label>}
     <label className="text-xs sm:col-span-2">条目 / 表格 / FAQ 内容<textarea rows={4} value={block.content.items||""} onChange={e=>updateBlock(block.id,"items",e.target.value)} placeholder="每行一项；复杂条目用 | 分隔字段" className={input+" mt-1"}/></label>
     {["image_text","supply_capability","gallery"].includes(block.type)&&<><div className="sm:col-span-2"><label className="text-xs">图片 URL<input value={block.content.image_url||""} onChange={e=>updateBlock(block.id,"image_url",e.target.value)} className={input+" mt-1"}/></label><button type="button" onClick={()=>onPickImage(block.id)} className="mt-2 rounded border border-slate-300 bg-white px-3 py-2 text-xs">从 R2 图片资产库选择</button></div><label className="text-xs">图片 ALT<input value={block.content.image_alt||""} onChange={e=>updateBlock(block.id,"image_alt",e.target.value)} className={input+" mt-1"}/></label><label className="text-xs">图片位置<select value={block.content.image_position||"left"} onChange={e=>updateBlock(block.id,"image_position",e.target.value)} className={input+" mt-1"}><option value="left">左侧</option><option value="right">右侧</option></select></label></>}
     {block.type==="comparison_table"&&<label className="text-xs sm:col-span-2">表头<input value={block.content.headers||""} onChange={e=>updateBlock(block.id,"headers",e.target.value)} className={input+" mt-1"}/></label>}
     {block.type==="video"&&<label className="text-xs sm:col-span-2">视频链接<input value={block.content.video_url||""} onChange={e=>updateBlock(block.id,"video_url",e.target.value)} className={input+" mt-1"}/></label>}
     {block.type==="cta"&&<><label className="text-xs">按钮文字<input value={block.content.button_label||""} onChange={e=>updateBlock(block.id,"button_label",e.target.value)} className={input+" mt-1"}/></label><label className="text-xs">按钮链接<input value={block.content.button_url||""} onChange={e=>updateBlock(block.id,"button_url",e.target.value)} className={input+" mt-1"}/></label></>}
    </div>
   </article>)}
   {!blocks.length&&<p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-400">尚无营销模块，可从上方添加或使用 AI 生成整套内容。</p>}</div>
  </div>
  {canReview&&<div className="rounded-lg border border-emerald-200 p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">AI 评分与审核闭环</h3><button type="button" onClick={()=>void reload()} className="rounded border px-2 py-1 text-xs">刷新审核记录</button></div>
   <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">{(["seo","keywords","completeness","content_quality","risk"] as const).map(k=><div key={k} className="rounded bg-slate-50 p-3"><p className="text-xs text-slate-500">{({seo:"SEO",keywords:"关键词",completeness:"资料完整度",content_quality:"内容质量",risk:"风险"} as const)[k]}</p><b>{workflow?.score_breakdown?.[k]??"—"}</b></div>)}</div>
   <div className="mt-3 text-sm font-bold">总分：{workflow?.score_total??"尚未评分"} / 100 · 状态：{workflow?.status||"未提交"}</div>
   {workflow?.risk_flags?.length? <div className="mt-2 rounded bg-amber-50 p-3 text-sm text-amber-800"><b>风险提示</b><ul className="list-disc pl-5">{workflow.risk_flags.map((r,i)=><li key={i}>{typeof r==="string"?r:JSON.stringify(r)}</li>)}</ul></div>:null}
   <label className="mt-3 block text-sm">审核备注<textarea value={note} onChange={e=>setNote(e.target.value)} rows={2} className={input+" mt-1"}/></label>
   <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy||!productId} onClick={()=>void review("score")} className="rounded border px-3 py-2 text-xs disabled:opacity-40">评分 / 保存审核</button><button type="button" disabled={busy||!productId} onClick={()=>void review("review")} className="rounded border px-3 py-2 text-xs disabled:opacity-40">提交审核</button><button type="button" disabled={busy||!productId} onClick={()=>void review("revision")} className="rounded border px-3 py-2 text-xs disabled:opacity-40">退回修改</button><button type="button" disabled={busy||!productId||!canReview} onClick={()=>void review("approve")} className="rounded bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">管理员批准</button></div>
   <div className="mt-4 max-h-56 overflow-auto border-t pt-3"><b className="text-sm">审核历史</b>{logs.map(row=><div key={row.id} className="border-b py-2 text-xs"><b>{row.action}</b> · {row.from_status||"—"} → {row.to_status||"—"} · {row.created_at?new Date(row.created_at).toLocaleString("zh-CN"):""}<p className="mt-1 text-slate-500">{row.note||row.notes||""}</p></div>)}{!logs.length&&<p className="mt-2 text-xs text-slate-400">暂无审核记录。</p>}</div>
  </div>}
  {message&&<p role="status" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{message}</p>}
  {preview&&<div className="fixed inset-0 z-[90] overflow-y-auto bg-slate-950/80 p-3 sm:p-8" role="dialog" aria-modal="true" aria-label="官网产品内容预览"><div className="mx-auto max-w-6xl rounded-xl bg-[#07111F] p-4 text-white sm:p-7"><div className="mb-5 flex items-center justify-between"><div><p className="text-xs tracking-widest text-lime-300">YOUJIU WEBSITE PREVIEW</p><h3 className="mt-1 text-xl font-bold">{draft.name||"产品名称"}</h3></div><button type="button" onClick={()=>setPreview(false)} className="rounded border border-white/20 px-3 py-2 text-sm">关闭预览</button></div><div className="grid gap-5 md:grid-cols-2"><div className="flex min-h-64 items-center justify-center rounded-xl bg-white/5">{draft.hero_image?<img src={draft.hero_image} alt={draft.name} className="max-h-96 w-full object-contain"/>:<span className="text-sm text-slate-400">尚未设置产品主图</span>}</div><div className="self-center"><p className="text-xs text-lime-300">{draft.model_code}</p><h4 className="mt-2 text-3xl font-black">{draft.name||"Product Name"}</h4><p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-300">{draft.short_description||draft.description||"产品简介将在此处显示。"}</p></div></div><div className="mt-8"><ProductMarketingSections blocks={blocks} inquiryHref={"/inquiry?product="+encodeURIComponent(draft.model_code||draft.name)}/></div></div></div>}
 </section>;
}
