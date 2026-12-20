"use client";

import { useCallback, useEffect, useState } from "react";

type Knowledge = { id:string; title:string; content:string; category:string; product_categories:string[]; keywords:string[]; locale:string; source_type:string; source_ref:string|null; status:"draft"|"approved"|"archived"; updated_at:string };
type Settings = { auto_reply_enabled:boolean; min_confidence:number; acknowledgement_enabled:boolean; allowed_locales:string[] };

export default function InquiryAIKnowledgeManager({accessToken}:{accessToken:string}) {
 const [items,setItems]=useState<Knowledge[]>([]);
 const [settings,setSettings]=useState<Settings>({auto_reply_enabled:false,min_confidence:85,acknowledgement_enabled:true,allowed_locales:["en"]});
 const [draft,setDraft]=useState({id:"",title:"",content:"",category:"general",product_categories:"",keywords:"",locale:"en",status:"draft" as "draft"|"approved"});
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const headers={"Content-Type":"application/json",Authorization:"Bearer "+accessToken};
 const api=useCallback(async(method:"GET"|"POST",body?:Record<string,unknown>)=>{
   const response=await fetch("/api/crm/inquiries/ai",{method,headers,cache:"no-store",...(body?{body:JSON.stringify(body)}:{})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"AI知识库请求失败");
   return data;
 },[accessToken]);
 const load=useCallback(async()=>{setBusy(true);setError("");try{const data=await api("GET");setItems(data.knowledge||[]);setSettings(data.settings||{auto_reply_enabled:false,min_confidence:85,acknowledgement_enabled:true,allowed_locales:["en"]});}catch(e){setError(e instanceof Error?e.message:"加载失败");}finally{setBusy(false);}},[api]);
 useEffect(()=>{void load();},[load]);
 async function saveKnowledge(status:"draft"|"approved") {
  setBusy(true);setError("");setNotice("");
  try{await api("POST",{action:"save_knowledge",...draft,status,product_categories:draft.product_categories.split(",").map(x=>x.trim()).filter(Boolean),keywords:draft.keywords.split(",").map(x=>x.trim()).filter(Boolean)});setDraft({id:"",title:"",content:"",category:"general",product_categories:"",keywords:"",locale:"en",status:"draft"});setNotice(status==="approved"?"知识已审核并启用。":"知识草稿已保存。");await load();}
  catch(e){setError(e instanceof Error?e.message:"保存失败");}finally{setBusy(false);}
 }
 async function saveSettings(next:Settings){setBusy(true);setError("");setNotice("");try{const data=await api("POST",{action:"save_settings",...next});setSettings(data.settings||next);setNotice("AI自动回复设置已保存。");}catch(e){setError(e instanceof Error?e.message:"设置保存失败");}finally{setBusy(false);}}
 async function importFaqs(){setBusy(true);setError("");setNotice("");try{const data=await api("POST",{action:"import_published_faqs"});setNotice(data.message+" 新导入："+data.imported+" 条。");await load();}catch(e){setError(e instanceof Error?e.message:"FAQ导入失败");}finally{setBusy(false);}}
 async function remove(id:string){if(!window.confirm("确定删除这条知识吗？"))return;setBusy(true);try{await api("POST",{action:"delete_knowledge",id});await load();setNotice("知识条目已删除。");}catch(e){setError(e instanceof Error?e.message:"删除失败");}finally{setBusy(false);}}
 function edit(item:Knowledge){setDraft({id:item.id,title:item.title,content:item.content,category:item.category,product_categories:(item.product_categories||[]).join(", "),keywords:(item.keywords||[]).join(", "),locale:item.locale,status:item.status==="approved"?"approved":"draft"});}
 return <section className="space-y-4">
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">AI询盘知识库</h2><p className="mt-1 text-xs text-slate-500">AI只使用已审核知识生成业务答复；未审核内容不会进入自动回复上下文。</p></div><button disabled={busy} onClick={()=>void importFaqs()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">导入已发布 FAQ（作为草稿）</button></div>
   <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={settings.auto_reply_enabled} onChange={e=>void saveSettings({...settings,auto_reply_enabled:e.target.checked})}/>启用AI自动回复</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.acknowledgement_enabled} onChange={e=>void saveSettings({...settings,acknowledgement_enabled:e.target.checked})}/>AI失败时发送固定收件确认邮件</label><label className="text-xs text-slate-600">最低置信度：{settings.min_confidence}%<input className="mt-2 block w-full" type="range" min="75" max="98" step="1" value={settings.min_confidence} onChange={e=>setSettings(s=>({...s,min_confidence:Number(e.target.value)}))} onMouseUp={()=>void saveSettings(settings)} onTouchEnd={()=>void saveSettings(settings)}/></label><div className="text-xs text-slate-500">AI服务：Cloudflare Workers AI。额度耗尽或模型失败时停止生成，不自动切换 OpenAI。</div></div>
  </div>
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <h3 className="font-black">{draft.id?"编辑知识条目":"新增知识条目"}</h3>
   <div className="mt-3 grid gap-3 sm:grid-cols-2"><input value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value}))} placeholder="知识标题，例如：72V电池续航说明" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))} placeholder="分类：产品/付款/交付/售后" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input value={draft.product_categories} onChange={e=>setDraft(d=>({...d,product_categories:e.target.value}))} placeholder="适用产品分类，逗号分隔" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input value={draft.keywords} onChange={e=>setDraft(d=>({...d,keywords:e.target.value}))} placeholder="关键词，逗号分隔" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/><input value={draft.locale} onChange={e=>setDraft(d=>({...d,locale:e.target.value}))} placeholder="语言代码，例如 en" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"/><textarea value={draft.content} onChange={e=>setDraft(d=>({...d,content:e.target.value}))} rows={6} placeholder="填写经过核实的业务知识、产品参数、贸易条款说明。不要填写未经确认的价格或承诺。" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"/></div>
   <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void saveKnowledge("draft")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold">保存草稿</button><button disabled={busy} onClick={()=>void saveKnowledge("approved")} className="rounded-lg bg-lime-400 px-4 py-2 text-sm font-black text-slate-950">审核并启用</button><button disabled={busy} onClick={()=>setDraft({id:"",title:"",content:"",category:"general",product_categories:"",keywords:"",locale:"en",status:"draft"})} className="rounded-lg px-3 py-2 text-sm">清空</button></div>
  </div>
  {error&&<div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}{notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b p-4 font-bold">知识条目（{items.length}）</div>{items.map(item=><article key={item.id} className="border-b p-4 last:border-0"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="font-bold">{item.title}</div><div className="mt-1 text-xs text-slate-500">{item.category} · {item.locale} · {item.source_type} · {item.status}</div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{item.content.slice(0,360)}{item.content.length>360?"…":""}</p></div><div className="flex gap-2"><button onClick={()=>edit(item)} className="rounded border px-3 py-1.5 text-xs">编辑</button><button onClick={()=>void remove(item.id)} className="rounded border border-red-200 px-3 py-1.5 text-xs text-red-700">删除</button></div></div></article>)}{!items.length&&<p className="p-5 text-sm text-slate-500">暂无知识。可先导入已发布 FAQ，再审核准确性。</p>}</div>
 </section>;
}
