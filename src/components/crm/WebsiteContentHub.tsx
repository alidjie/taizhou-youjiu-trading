"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import BlogManager from "../admin/BlogManager";
import FAQManager from "../admin/FAQManager";
import ImageMigrationManager from "../admin/ImageMigrationManager";
import VisitorMonitor from "../admin/VisitorMonitor";
import TranslationManager from "./TranslationManager";
import WebsiteInquiryInbox from "./WebsiteInquiryInbox";
import CRMMediaPicker from "./CRMMediaPicker";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type Tab = "content" | "blog" | "faqs" | "translations" | "inquiries" | "images" | "visitors";
type ContentBlock = { key:string; page:string; label:string; content:Record<string,unknown>; published:boolean; sort_order:number; updated_at?:string };

const contentLabels:Record<string,string> = {
  eyebrow:"Eyebrow / 小标题", headline_before:"主标题第一行", headline_accent:"主标题强调行",
  headline_after:"主标题第三行", headline:"主标题", subtitle:"副标题", body:"正文",
  secondary_body:"补充正文", primary_label:"主按钮文字", primary_href:"主按钮链接",
  secondary_label:"次按钮文字", secondary_href:"次按钮链接", image_url:"图片 URL"
};

export default function WebsiteContentHub({accessToken,userId,onOpenProducts}:{accessToken:string;userId:string;onOpenProducts:()=>void}) {
  const [tab,setTab]=useState<Tab>("content");
  const [blocks,setBlocks]=useState<ContentBlock[]>([]);
  const [selectedKey,setSelectedKey]=useState("");
  const [draft,setDraft]=useState("");
  const [published,setPublished]=useState(true);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [mediaPickerOpen,setMediaPickerOpen]=useState(false);
  const [rawMode,setRawMode]=useState(false);
  const [emailTestBusy,setEmailTestBusy]=useState(false);
  const [emailTestMessage,setEmailTestMessage]=useState("");
  const [emailTestError,setEmailTestError]=useState("");

  async function sendEmailTest(){
    setEmailTestBusy(true);setEmailTestMessage("");setEmailTestError("");
    try{
      const response=await fetch("/api/crm/admin/test-email",{
        method:"POST",
        headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
        body:JSON.stringify({confirm:"SEND_TEST_EMAIL"}),
        cache:"no-store"
      });
      const result=await response.json() as {success?:boolean;messageId?:string;recipient?:string;from?:string;error?:string;note?:string};
      if(!response.ok||!result.success)throw new Error(result.error||"测试邮件提交失败。");
      setEmailTestMessage("Resend 已接受邮件。收件人："+(result.recipient||"alidjie@gmail.com")+"；发件人："+(result.from||"配置值未返回")+"；Message ID："+(result.messageId||"未返回")+"。请检查收件箱和垃圾邮件。");
    }catch(error){setEmailTestError(error instanceof Error?error.message:"测试邮件提交失败。");}
    finally{setEmailTestBusy(false);}
  }

  const headers=useMemo(()=>({apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"}),[accessToken]);
  const load=useCallback(async()=>{
    if(!accessToken)return;
    setLoading(true);setError("");
    try{
      const response=await fetch(API+"/rest/v1/site_content?select=key,page,label,content,published,sort_order,updated_at&order=page.asc,sort_order.asc",{headers,cache:"no-store"});
      if(!response.ok)throw new Error(await response.text()||"读取网站文案失败。");
      const rows=await response.json() as ContentBlock[];
      setBlocks(rows);
      const current=rows.find(x=>x.key===selectedKey)||rows[0];
      if(current){setSelectedKey(current.key);setDraft(JSON.stringify(current.content,null,2));setPublished(current.published);}
    }catch(e){setError(e instanceof Error?e.message:"读取网站文案失败。");}
    finally{setLoading(false);}
  },[accessToken,headers,selectedKey]);

  useEffect(()=>{void load();},[load]);

  const selected=blocks.find(x=>x.key===selectedKey)||null;
  const parsedDraft=useMemo(()=>{try{return JSON.parse(draft) as Record<string,unknown>;}catch{return null;}},[draft]);
  function updateContentField(key:string,value:unknown){
    if(!parsedDraft)return;
    setDraft(JSON.stringify({...parsedDraft,[key]:value},null,2));
  }
  function choose(block:ContentBlock){setSelectedKey(block.key);setDraft(JSON.stringify(block.content,null,2));setPublished(block.published);setError("");setNotice("");}
  async function save(){
    if(!selected)return;
    setSaving(true);setError("");setNotice("");
    try{
      let content:Record<string,unknown>;
      try{content=JSON.parse(draft) as Record<string,unknown>;}catch{throw new Error("文案必须是有效的 JSON 格式。");}
      const response=await fetch(API+"/rest/v1/site_content?key=eq."+encodeURIComponent(selected.key),{
        method:"PATCH",headers:{...headers,Prefer:"return=representation"},
        body:JSON.stringify({content,published,updated_at:new Date().toISOString()})
      });
      if(!response.ok)throw new Error(await response.text()||"保存网站文案失败。");
      const rows=await response.json() as ContentBlock[];
      setBlocks(current=>current.map(item=>item.key===selected.key?{...item,...(rows[0]||{}),content,published}:item));
      setNotice(published?"网站文案已保存并发布。":"文案已保存为未发布状态。");
    }catch(e){setError(e instanceof Error?e.message:"保存网站文案失败。");}
    finally{setSaving(false);}
  }

  const tabs:Array<{id:Tab;label:string;desc:string}>=[
    {id:"content",label:"页面文案",desc:"首页、About、Contact 等网站页面文案"},
    {id:"blog",label:"Blog",desc:"文章编辑、图片、SEO 与发布"},
    {id:"faqs",label:"FAQ",desc:"常见问题、来源核实与审核发布"},
    {id:"translations",label:"多语言",desc:"AI 翻译、人工校对与多语言发布"},
    {id:"inquiries",label:"网站询盘",desc:"询盘处理、状态跟进与转入 CRM 客户"},
    {id:"images",label:"图片迁移",desc:"旧图片迁移与整理工具"},
    {id:"visitors",label:"网站访客",desc:"访问行为与实时访客监控"}
  ];

  return <section className="space-y-5">
    <div className="rounded-xl border border-slate-700 bg-[#07111F] p-5 text-white sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="text-[10px] font-black tracking-[.22em] text-[#A3E635]">WEBSITE ADMINISTRATION</div><h2 className="mt-2 text-2xl font-black">网站内容与发布中心</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">网站内容统一由 CRM 管理。产品继续使用产品库维护，页面文案、Blog、FAQ、图片迁移和访客数据在此集中处理。</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>void sendEmailTest()} disabled={emailTestBusy} className="rounded-lg border border-[#A3E635] px-4 py-2.5 text-sm font-bold text-[#A3E635] disabled:opacity-50">{emailTestBusy?"正在发送测试邮件…":"发送测试邮件至 alidjie@gmail.com"}</button><button type="button" onClick={onOpenProducts} className="rounded-lg bg-[#A3E635] px-4 py-2.5 text-sm font-black text-[#07111F]">打开产品管理</button></div>
      </div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">{tabs.map(item=><button key={item.id} type="button" onClick={()=>setTab(item.id)} className={"rounded-lg border p-3 text-left transition "+(tab===item.id?"border-[#A3E635] bg-[#A3E635]/10":"border-white/10 bg-white/5 hover:bg-white/10")}><div className={"text-sm font-bold "+(tab===item.id?"text-[#A3E635]":"text-white")}>{item.label}</div><div className="mt-1 text-[11px] leading-4 text-slate-400">{item.desc}</div></button>)}</div>
    </div>
    {emailTestError&&<div role="alert" className="whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">邮件测试失败：{emailTestError}</div>}
    {emailTestMessage&&<div role="status" className="whitespace-pre-wrap rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{emailTestMessage}</div>}
    {error&&<div role="alert" className="whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    {tab==="content"&&<div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-200 p-4"><h3 className="font-black">网站文案模块</h3><p className="mt-1 text-xs text-slate-500">{blocks.length} 个可编辑模块</p></div><div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">{blocks.map(block=><button key={block.key} type="button" onClick={()=>choose(block)} className={"w-full p-4 text-left hover:bg-slate-50 "+(selectedKey===block.key?"bg-lime-50":"")}><div className="text-sm font-bold">{block.label||block.key}</div><div className="mt-1 text-[11px] text-slate-500">{block.page} / {block.key}</div><div className="mt-2 text-[10px]">{block.published?<span className="font-semibold text-emerald-700">网站展示中</span>:<span className="text-slate-400">未发布</span>}</div></button>)}{!blocks.length&&!loading&&<div className="p-6 text-sm text-slate-500">暂无文案模块。</div>}</div></section>
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{selected?.label||"选择文案模块"}</h3><p className="mt-1 text-xs text-slate-500">{selected?selected.page+" / "+selected.key:"从左侧选择需要编辑的页面模块"}</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">重新加载</button></div>
        {selected&&<><div className="mt-5 flex flex-wrap items-center justify-between gap-3"><span className="text-xs font-bold text-slate-600">内容 JSON</span><button type="button" onClick={()=>setMediaPickerOpen(true)} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold">从 R2 图片库选择图片</button><label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> 发布到网站</label></div><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="text-xs font-semibold text-slate-500">{rawMode?"高级 JSON 编辑":"结构化字段编辑"}</span><button type="button" onClick={()=>setRawMode(v=>!v)} className="text-xs font-bold text-slate-600 underline">{rawMode?"返回可视化编辑":"切换高级 JSON"}</button></div>
        {rawMode?<textarea value={draft} onChange={e=>setDraft(e.target.value)} spellCheck={false} rows={22} className="mt-3 w-full rounded-lg border border-slate-300 bg-slate-50 p-4 font-mono text-xs leading-6 outline-none focus:border-lime-600"/>:parsedDraft?<div className="mt-3 grid gap-5 xl:grid-cols-2"><div className="space-y-4">{Object.entries(parsedDraft).map(([key,value])=><label key={key} className="block text-xs font-bold text-slate-700">{contentLabels[key]||key}{key==="image_url"?<div className="mt-2 space-y-2"><input value={String(value??"")} onChange={e=>updateContentField(key,e.target.value)} className="w-full rounded border border-slate-300 px-3 py-3 text-sm font-normal"/>{String(value||"")&&<img src={String(value)} alt="页面图片预览" className="max-h-48 w-full border border-slate-200 bg-slate-50 object-contain"/>}</div>:typeof value==="string"&&["body","secondary_body","headline","subtitle"].includes(key)?<textarea rows={key==="body"?5:3} value={value} onChange={e=>updateContentField(key,e.target.value)} className="mt-2 w-full rounded border border-slate-300 px-3 py-3 text-sm font-normal"/>:typeof value==="string"||typeof value==="number"?<input value={String(value??"")} onChange={e=>updateContentField(key,e.target.value)} className="mt-2 w-full rounded border border-slate-300 px-3 py-3 text-sm font-normal"/>:<textarea rows={5} value={JSON.stringify(value,null,2)} onChange={e=>{try{updateContentField(key,JSON.parse(e.target.value));}catch{}}} className="mt-2 w-full rounded border border-slate-300 bg-slate-50 px-3 py-3 font-mono text-xs font-normal"/>}</label>)}</div><div className="xl:sticky xl:top-5"><div className="rounded-xl bg-[#07111F] p-6 text-white"><div className="text-[10px] font-black tracking-[.2em] text-[#A3E635]">{String(parsedDraft.eyebrow||"WEBSITE COPY PREVIEW")}</div><h4 className="mt-4 whitespace-pre-line text-2xl font-black sm:text-3xl">{parsedDraft.headline_before?<>{String(parsedDraft.headline_before)}<br/><span className="text-[#A3E635]">{String(parsedDraft.headline_accent||"")}</span><br/>{String(parsedDraft.headline_after||"")}</>:String(parsedDraft.headline||parsedDraft.subtitle||selected.label)}</h4><p className="mt-4 whitespace-pre-line text-sm leading-7 text-slate-300">{String(parsedDraft.body||parsedDraft.secondary_body||"Preview of the selected website copy.")}</p>{String(parsedDraft.image_url||"")&&<img src={String(parsedDraft.image_url)} alt="" className="mt-5 max-h-48 w-full object-contain"/>}<div className="mt-5 flex flex-wrap gap-2">{String(parsedDraft.primary_label||"")&&<span className="rounded bg-[#A3E635] px-4 py-2 text-xs font-black text-[#07111F]">{String(parsedDraft.primary_label)}</span>}{String(parsedDraft.secondary_label||"")&&<span className="rounded border border-white/30 px-4 py-2 text-xs font-bold">{String(parsedDraft.secondary_label)}</span>}</div></div><p className="mt-2 text-[11px] text-slate-500">预览用于检查文案层级；最终布局仍由公共网站页面组件控制。</p></div></div>:<div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">当前 JSON 格式无效。请切换到高级 JSON 编辑并修复格式。</div>}<div className="mt-3 text-[11px] text-slate-500">常见字段：{Object.entries(contentLabels).map(([key,label])=>key+"（"+label+"）").join("、")}</div><div className="mt-5 flex flex-wrap gap-3"><button type="button" disabled={saving} onClick={()=>void save()} className="rounded-lg bg-[#07111F] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving?"保存中…":"保存文案"}</button><button type="button" onClick={()=>{if(selected){setDraft(JSON.stringify(selected.content,null,2));setPublished(selected.published);setError("");setNotice("");}}} className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-bold">撤销未保存修改</button></div></>}
      </section>
    </div>}
    {tab==="blog"&&<BlogManager accessToken={accessToken}/>}
    {tab==="faqs"&&<FAQManager accessToken={accessToken}/>}
    {tab==="translations"&&<TranslationManager accessToken={accessToken}/> }
    {tab==="inquiries"&&<WebsiteInquiryInbox accessToken={accessToken} userId={userId}/> }
    {tab==="images"&&<ImageMigrationManager accessToken={accessToken}/>}
    {tab==="visitors"&&<VisitorMonitor accessToken={accessToken}/>}
    {mediaPickerOpen&&<div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><CRMMediaPicker accessToken={accessToken} onClose={()=>setMediaPickerOpen(false)} onSelect={asset=>{try{const parsed=JSON.parse(draft) as Record<string,unknown>;parsed.image_url=asset.public_url;setDraft(JSON.stringify(parsed,null,2));setNotice("已将 R2 图片 URL 写入当前页面文案的 image_url 字段。请确认该模块使用此字段后再保存。");}catch{setError("当前文案 JSON 格式无效，请先修复 JSON 后再选择图片。");}setMediaPickerOpen(false);}}/></div>}
  </section>;
}
