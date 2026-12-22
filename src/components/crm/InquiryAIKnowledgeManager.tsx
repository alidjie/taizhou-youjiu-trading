"use client";

import { useCallback, useEffect, useState } from "react";

type Knowledge = { id:string; title:string; content:string; category:string; product_categories:string[]; keywords:string[]; locale:string; source_type:string; source_ref:string|null; source_evidence?:string|null; extraction_confidence?:number|null; status:"draft"|"approved"|"archived"; updated_at:string };
type Settings = { auto_reply_enabled:boolean; min_confidence:number; acknowledgement_enabled:boolean; allowed_locales:string[] };
type KnowledgeOptions = { productCategories:Array<{value:string;label:string;products:string[]}>; keywords:string[]; locales:Array<{code:string;label:string}> };

export default function InquiryAIKnowledgeManager({accessToken}:{accessToken:string}) {
 const [items,setItems]=useState<Knowledge[]>([]);
 const [settings,setSettings]=useState<Settings>({auto_reply_enabled:false,min_confidence:85,acknowledgement_enabled:true,allowed_locales:["en"]});
 const [draft,setDraft]=useState({id:"",title:"",content:"",category:"general",product_categories:[] as string[],keywords:[] as string[],locales:["en"] as string[],source_locale:"en",status:"draft" as "draft"|"approved"});
 const [options,setOptions]=useState<KnowledgeOptions>({productCategories:[],keywords:[],locales:[{code:"en",label:"English"}]});
 const [keywordSearch,setKeywordSearch]=useState("");
 const [customKeyword,setCustomKeyword]=useState("");
 const [busy,setBusy]=useState(false),[extracting,setExtracting]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const headers={"Content-Type":"application/json",Authorization:"Bearer "+accessToken};
 const api=useCallback(async(method:"GET"|"POST",body?:Record<string,unknown>)=>{
   const response=await fetch("/api/crm/inquiries/ai",{method,headers,cache:"no-store",...(body?{body:JSON.stringify(body)}:{})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"AI知识库请求失败");
   return data;
 },[accessToken]);
 const load=useCallback(async()=>{setBusy(true);setError("");try{const data=await api("GET");setItems(data.knowledge||[]);setSettings(data.settings||{auto_reply_enabled:false,min_confidence:85,acknowledgement_enabled:true,allowed_locales:["en"]});setOptions(data.options||{productCategories:[],keywords:[],locales:[{code:"en",label:"English"}]});}catch(e){setError(e instanceof Error?e.message:"加载失败");}finally{setBusy(false);}},[api]);
 useEffect(()=>{void load();},[load]);
 async function saveKnowledge(status:"draft"|"approved") {
  setBusy(true);setError("");setNotice("");
  try{const result=await api("POST",{action:"save_knowledge",...draft,status,product_categories:draft.product_categories,keywords:draft.keywords,locales:draft.locales,source_locale:draft.source_locale});setDraft({id:"",title:"",content:"",category:"general",product_categories:[],keywords:[],locales:["en"],source_locale:"en",status:"draft"});setKeywordSearch("");setCustomKeyword("");setNotice(result.message || (status==="approved"?"知识已审核并启用。":"知识草稿已保存。"));await load();}
  catch(e){setError(e instanceof Error?e.message:"保存失败");}finally{setBusy(false);}
 }
 async function saveSettings(next:Settings){setBusy(true);setError("");setNotice("");try{const data=await api("POST",{action:"save_settings",...next});setSettings(data.settings||next);setNotice("AI自动回复设置已保存。");}catch(e){setError(e instanceof Error?e.message:"设置保存失败");}finally{setBusy(false);}}
 async function importFaqs(){setBusy(true);setError("");setNotice("");try{const data=await api("POST",{action:"import_published_faqs"});setNotice(data.message+" 新导入："+data.imported+" 条。");await load();}catch(e){setError(e instanceof Error?e.message:"FAQ导入失败");}finally{setBusy(false);}}
 async function extractFiles(fileList:FileList|null){
  const selected=Array.from(fileList||[]);if(!selected.length)return;
  if(selected.length>8){setError("一次最多选择8个文件。");return;}
  const allowed=[".txt",".md",".csv",".tsv",".json",".png",".jpg",".jpeg",".webp"];
  for(const file of selected){const ext="."+file.name.split(".").pop()?.toLowerCase();if(!allowed.includes(ext)){setError("暂不支持 "+file.name+"。当前支持 TXT、MD、CSV、TSV、JSON、PNG、JPG、WebP。PDF、Word和Excel原生文件解析将在下一阶段接入。");return;}if(file.size<=0||file.size>5*1024*1024){setError("单个文件不能超过5MB："+file.name);return;}}
  setExtracting(true);setError("");setNotice("");
  try{
   const files=await Promise.all(selected.map(async file=>{
    if(file.type.startsWith("image/")){const dataUrl=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(new Error("读取图片失败："+file.name));reader.readAsDataURL(file);});return {name:file.name,mimeType:file.type,dataUrl};}
    return {name:file.name,mimeType:file.type||"text/plain",text:(await file.text()).slice(0,24000)};
   }));
   const result=await api("POST",{action:"extract_documents",files});
   setNotice("AI资料提取完成：新增 "+(result.extracted||0)+" 条知识草稿。请核对原文依据、型号和参数；未批准内容不会用于询盘回复。");await load();
  }catch(e){setError(e instanceof Error?e.message:"AI资料提取失败。");}finally{setExtracting(false);}
 }
 async function remove(id:string){if(!window.confirm("确定删除这条知识吗？"))return;setBusy(true);try{await api("POST",{action:"delete_knowledge",id});await load();setNotice("知识条目已删除。");}catch(e){setError(e instanceof Error?e.message:"删除失败");}finally{setBusy(false);}}
 function edit(item:Knowledge){setDraft({id:item.id,title:item.title,content:item.content,category:item.category,product_categories:item.product_categories||[],keywords:item.keywords||[],locales:[item.locale],source_locale:item.locale,status:item.status==="approved"?"approved":"draft"});}
 return <section className="space-y-4">
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">AI询盘知识库</h2><p className="mt-1 text-xs text-slate-500">AI只使用已审核知识生成业务答复；未审核内容不会进入自动回复上下文。</p></div><button disabled={busy} onClick={()=>void importFaqs()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">导入已发布 FAQ（作为草稿）</button></div>
   <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={settings.auto_reply_enabled} onChange={e=>void saveSettings({...settings,auto_reply_enabled:e.target.checked})}/>启用AI自动回复</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.acknowledgement_enabled} onChange={e=>void saveSettings({...settings,acknowledgement_enabled:e.target.checked})}/>AI失败时发送固定收件确认邮件</label><label className="text-xs text-slate-600">最低置信度：{settings.min_confidence}%<input className="mt-2 block w-full" type="range" min="75" max="98" step="1" value={settings.min_confidence} onChange={e=>setSettings(s=>({...s,min_confidence:Number(e.target.value)}))} onMouseUp={()=>void saveSettings(settings)} onTouchEnd={()=>void saveSettings(settings)}/></label><div className="text-xs text-slate-500">AI服务：Cloudflare Workers AI。额度耗尽或模型失败时停止生成，不自动切换 OpenAI。</div></div>
  </div>
  <div className="rounded-xl border border-emerald-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-black">AI自动采集产品资料</h3><p className="mt-1 text-xs text-slate-500">上传产品资料文本、配置表（CSV/TSV）或认证/铭牌图片，AI自动提取知识条目并保存为草稿。</p></div><label className="cursor-pointer rounded-lg bg-[#07111F] px-4 py-2 text-sm font-bold text-white">{extracting?"AI提取中…":"选择资料并提取"}<input type="file" multiple disabled={extracting||busy} accept=".txt,.md,.csv,.tsv,.json,.png,.jpg,.jpeg,.webp" className="hidden" onChange={e=>{void extractFiles(e.target.files);e.currentTarget.value="";}}/></label></div>
   <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3"><b>文本资料</b><p className="mt-1">TXT、Markdown、JSON</p></div><div className="rounded-lg bg-slate-50 p-3"><b>配置表</b><p className="mt-1">CSV、TSV，保留型号、数值和单位</p></div><div className="rounded-lg bg-slate-50 p-3"><b>图片识别</b><p className="mt-1">PNG、JPG、WebP，识别铭牌、参数表和证书图</p></div></div>
   <p className="mt-3 text-[11px] text-amber-700">限制：每次最多8个文件、每个不超过5MB。当前版本暂不解析PDF、Word和Excel原生文件；请先导出为CSV/TSV或文本。资料内容会发送至Cloudflare Workers AI进行识别。所有提取结果均为草稿，不会自动批准。</p>
  </div>
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <h3 className="font-black">{draft.id?"编辑知识条目":"新增知识条目"}</h3>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <input value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value}))} placeholder="知识标题，例如：72V电池续航说明" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
    <input value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))} placeholder="知识分类：产品/付款/交付/售后" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
    <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
     <div className="text-xs font-bold text-slate-700">适用产品（多选，来自 CRM 产品库）</div>
     <div className="mt-2 grid max-h-44 gap-2 overflow-y-auto sm:grid-cols-2">{options.productCategories.map(option=><label key={option.value} className="flex items-start gap-2 rounded-md bg-slate-50 p-2 text-xs"><input type="checkbox" checked={draft.product_categories.includes(option.value)} onChange={e=>setDraft(d=>({...d,product_categories:e.target.checked?[...d.product_categories,option.value]:d.product_categories.filter(x=>x!==option.value)}))}/><span><b>{option.label}</b>{option.products.length>0&&<span className="mt-0.5 block text-slate-500">{option.products.slice(0,4).join("、")}{option.products.length>4?" 等 "+option.products.length+" 款":""}</span>}</span></label>)}</div>
     {!options.productCategories.length&&<p className="mt-2 text-xs text-amber-700">暂未读取到产品分类，请检查 CRM 产品库数据。</p>}
    </div>
    <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
     <div className="text-xs font-bold text-slate-700">关键词（可多选，也可自行添加）</div>
     <input value={keywordSearch} onChange={e=>setKeywordSearch(e.target.value)} placeholder="搜索产品名称、型号、FAQ关键词…" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"/>
     <div className="mt-2 grid max-h-36 gap-2 overflow-y-auto sm:grid-cols-3">{options.keywords.filter(x=>!keywordSearch||x.toLowerCase().includes(keywordSearch.toLowerCase())).slice(0,90).map(keyword=><label key={keyword} className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={draft.keywords.includes(keyword)} onChange={e=>setDraft(d=>({...d,keywords:e.target.checked?[...d.keywords,keyword]:d.keywords.filter(x=>x!==keyword)}))}/><span>{keyword}</span></label>)}</div>
     <div className="mt-2 flex gap-2"><input value={customKeyword} onChange={e=>setCustomKeyword(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();const value=customKeyword.trim();if(value&&!draft.keywords.includes(value))setDraft(d=>({...d,keywords:[...d.keywords,value]}));setCustomKeyword("");}}} placeholder="添加自定义关键词" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"/><button type="button" onClick={()=>{const value=customKeyword.trim();if(value&&!draft.keywords.includes(value))setDraft(d=>({...d,keywords:[...d.keywords,value]}));setCustomKeyword("");}} className="rounded-lg border px-3 py-2 text-xs font-bold">添加</button></div>
     <div className="mt-2 flex flex-wrap gap-1">{draft.keywords.map(keyword=><button type="button" key={keyword} onClick={()=>setDraft(d=>({...d,keywords:d.keywords.filter(x=>x!==keyword)}))} className="rounded-full bg-lime-100 px-2 py-1 text-[10px] text-slate-800">{keyword} ×</button>)}</div>
    </div>
    <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
     <div className="text-xs font-bold text-slate-700">原文语言</div>
     <select value={draft.source_locale} onChange={e=>setDraft(d=>({...d,source_locale:e.target.value}))} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{options.locales.map(language=><option key={language.code} value={language.code}>{language.label} ({language.code})</option>)}</select>
     <div className="mt-4 text-xs font-bold text-slate-700">知识语言（来自网站已启用语言，可多选）</div>
     <p className="mt-1 text-[11px] text-slate-500">系统将按所选语言分别生成知识记录；原文语言保留原文，其余语言由 Cloudflare Workers AI 翻译生成，并先保存为草稿供人工核对。</p>
     <div className="mt-3 grid gap-2 sm:grid-cols-3">{options.locales.map(language=><label key={language.code} className="flex items-center gap-2 rounded-md bg-slate-50 p-2 text-xs"><input type="checkbox" checked={draft.locales.includes(language.code)} onChange={e=>setDraft(d=>({...d,locales:e.target.checked?[...d.locales,language.code]:d.locales.filter(x=>x!==language.code)}))}/><span>{language.label} ({language.code})</span></label>)}</div>
     {!draft.locales.length&&<p className="mt-2 text-xs text-red-600">请至少选择一种知识语言。</p>}
    </div>
    <textarea value={draft.content} onChange={e=>setDraft(d=>({...d,content:e.target.value}))} rows={6} placeholder="填写经过核实的业务知识、产品参数、贸易条款说明。不要填写未经确认的价格或承诺。" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"/>
   </div>
   <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void saveKnowledge("draft")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold">保存草稿</button><button disabled={busy} onClick={()=>void saveKnowledge("approved")} className="rounded-lg bg-lime-400 px-4 py-2 text-sm font-black text-slate-950">审核并启用</button><button disabled={busy} onClick={()=>{setDraft({id:"",title:"",content:"",category:"general",product_categories:[],keywords:[],locales:["en"],source_locale:"en",status:"draft"});setKeywordSearch("");setCustomKeyword("");}} className="rounded-lg px-3 py-2 text-sm">清空</button></div>
  </div>
  {error&&<div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}{notice&&<div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b p-4 font-bold">知识条目（{items.length}）</div>{items.map(item=><article key={item.id} className="border-b p-4 last:border-0"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="font-bold">{item.title}</div><div className="mt-1 text-xs text-slate-500">{item.category} · {item.locale} · {item.source_type} · {item.status}{item.extraction_confidence!=null?" · 提取置信度 "+item.extraction_confidence+"%":""}{item.source_ref?" · 来源："+item.source_ref:""}</div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{item.content.slice(0,360)}{item.content.length>360?"…":""}</p>{item.source_evidence&&<p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-900">原文依据：{item.source_evidence}</p>}</div><div className="flex gap-2"><button onClick={()=>edit(item)} className="rounded border px-3 py-1.5 text-xs">编辑</button><button onClick={()=>void remove(item.id)} className="rounded border border-red-200 px-3 py-1.5 text-xs text-red-700">删除</button></div></div></article>)}{!items.length&&<p className="p-5 text-sm text-slate-500">暂无知识。可先导入已发布 FAQ，再审核准确性。</p>}</div>
 </section>;
}
