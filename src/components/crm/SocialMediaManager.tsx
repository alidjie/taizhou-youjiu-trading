"use client";

import { useCallback, useEffect, useState } from "react";
import { useCRMAuth } from "./auth/CRMAuthProvider";

const PLATFORMS = [
  { id: "facebook", label: "Facebook Page", detail: "企业Page作为官方发布主体" },
  { id: "instagram", label: "Instagram Business", detail: "私人账号转换为公开Business专业账号后才能申请发布授权" },
  { id: "linkedin", label: "LinkedIn Company Page", detail: "组织主页作为官方发布主体" },
] as const;
type Platform = typeof PLATFORMS[number]["id"];
type LinkRow = { platform: Platform; url: string | null; enabled: boolean };
type Account = { platform: Platform; display_name: string | null; external_account_id: string | null; profile_url: string | null; connection_status: string; granted_scopes: string[]; token_expires_at: string | null; last_checked_at: string | null; last_error: string | null };
type Publication = { id: string; platform: Platform; source_type: string; source_title: string; source_url: string | null; copy_text: string; image_urls: string[]; status: string; scheduled_at: string | null; created_at: string; published_url: string | null; last_error: string | null };
const statusLabels: Record<string,string> = { draft:"草稿",pending_review:"待审核",approved:"审核通过",scheduled:"已排期",publishing:"发布中",published:"已发布",failed:"发布失败",cancelled:"已取消" };

export default function SocialMediaManager() {
  const { token, userId, profile, authReady, req } = useCRMAuth();
  const [links,setLinks]=useState<LinkRow[]>([]);
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [posts,setPosts]=useState<Publication[]>([]);
  const [draft,setDraft]=useState({platform:"facebook" as Platform,source_type:"blog",source_title:"",source_url:"",copy_text:"",image_urls:""});
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const load=useCallback(async()=>{
    const [l,a,p]=await Promise.all([
      req<LinkRow[]>("site_social_links?select=platform,url,enabled&order=platform"),
      req<Account[]>("crm_social_accounts?select=platform,display_name,external_account_id,profile_url,connection_status,granted_scopes,token_expires_at,last_checked_at,last_error&order=platform"),
      req<Publication[]>("crm_social_publications?select=id,platform,source_type,source_title,source_url,copy_text,image_urls,status,scheduled_at,created_at,published_url,last_error&order=created_at.desc&limit=100")
    ]);
    setLinks(PLATFORMS.map(x=>l.find(y=>y.platform===x.id)||{platform:x.id,url:null,enabled:false}));
    setAccounts(PLATFORMS.map(x=>a.find(y=>y.platform===x.id)||{platform:x.id,display_name:null,external_account_id:null,profile_url:null,connection_status:"not_connected",granted_scopes:[],token_expires_at:null,last_checked_at:null,last_error:null}));
    setPosts(p);
  },[req]);
  useEffect(()=>{if(profile?.role==="admin")void load().catch(e=>setError(e instanceof Error?e.message:"社媒数据加载失败。"));},[profile?.role,load]);
  async function saveLink(row:LinkRow){
    setBusy(true);setError("");setNotice("");
    try{
      await req("site_social_links?on_conflict=platform",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({...row,updated_by:userId,updated_at:new Date().toISOString()})});
      await load();setNotice(PLATFORMS.find(x=>x.id===row.platform)?.label+"官网链接已保存。");
    }catch(e){setError(e instanceof Error?e.message:"社媒链接保存失败。");}finally{setBusy(false);}
  }
  async function createDraft(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      await req("crm_social_publications",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({
        platform:draft.platform,source_type:draft.source_type,source_title:draft.source_title.trim(),source_url:draft.source_url.trim()||null,
        copy_text:draft.copy_text.trim(),image_urls:draft.image_urls.split(/\n|,/).map(x=>x.trim()).filter(Boolean),
        status:"pending_review",created_by:userId
      })});
      setDraft(v=>({...v,source_title:"",source_url:"",copy_text:"",image_urls:""}));
      await load();setNotice("社媒内容已提交人工审核。当前不会自动发布。");
    }catch(e){setError(e instanceof Error?e.message:"社媒内容保存失败。");}finally{setBusy(false);}
  }
  async function approve(post:Publication){
    setBusy(true);setError("");setNotice("");
    try{
      await req("crm_social_publications?id=eq."+encodeURIComponent(post.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"approved",approved_by:userId,approved_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
      await load();setNotice("内容已审核通过。平台API尚未授权，当前仅保存批准状态，不会发布。");
    }catch(e){setError(e instanceof Error?e.message:"审核操作失败。");}finally{setBusy(false);}
  }
  async function remove(post:Publication){
    if(!window.confirm("确定删除这条尚未发布的社媒草稿吗？"))return;
    setBusy(true);try{await req("crm_social_publications?id=eq."+encodeURIComponent(post.id),{method:"DELETE"});await load();setNotice("草稿已删除。");}catch(e){setError(e instanceof Error?e.message:"删除失败。");}finally{setBusy(false);}
  }
  if(!authReady)return <div className="rounded-xl bg-white p-6 text-sm text-slate-500">正在检查登录状态…</div>;
  if(!profile)return <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">请先登录CRM，再打开社媒管理。</div>;
  if(profile.role!=="admin")return <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">社媒账号授权、官网社媒链接和发布审核仅限CRM管理员访问。</div>;
  const panel="rounded-xl border border-slate-200 bg-white p-4 sm:p-5",input="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600";
  return <div className="space-y-5">
    <div><div className="text-xs font-bold tracking-[.18em] text-emerald-700">YOUJIU SOCIAL PUBLISHING</div><h1 className="mt-2 text-2xl font-black">社媒管理中心</h1><p className="mt-1 text-sm text-slate-500">统一管理官网社媒入口、账号准备状态和三平台内容审核。当前为人工审核阶段，尚未连接平台发布API。</p></div>
    {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}{notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}
    <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">官网页头 / 页尾社媒链接</h2><p className="mt-1 text-xs text-slate-500">保存后，已启用的平台会自动显示在官网页头及页尾。未填写真实地址的平台不会显示。</p></div><button onClick={()=>void load()} className="rounded-lg border px-3 py-2 text-xs">刷新</button></div>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">{links.map(row=><div key={row.platform} className="rounded-lg border border-slate-200 p-3"><div className="font-semibold capitalize">{PLATFORMS.find(x=>x.id===row.platform)?.label}</div><input className={input+" mt-3"} type="url" placeholder="https://..." value={row.url||""} onChange={e=>setLinks(v=>v.map(x=>x.platform===row.platform?{...x,url:e.target.value||null}:x))}/><label className="mt-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={row.enabled} onChange={e=>setLinks(v=>v.map(x=>x.platform===row.platform?{...x,enabled:e.target.checked}:x))}/>在官网显示</label><button disabled={busy} onClick={()=>void saveLink(row)} className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">保存链接</button></div>)}</div>
    </section>
    <section className={panel}><h2 className="font-bold">平台账号连接状态</h2><p className="mt-1 text-xs text-slate-500">这里先登记账号资产。OAuth授权完成后才会显示connected。严禁在此填写个人账号密码或Access Token。</p><div className="mt-4 grid gap-3 lg:grid-cols-3">{accounts.map(a=><div key={a.platform} className="rounded-lg border border-slate-200 p-3"><div className="flex items-center justify-between gap-2"><strong>{PLATFORMS.find(x=>x.id===a.platform)?.label}</strong><span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-700">{a.connection_status==="connected"?"已连接":a.connection_status==="needs_reauth"?"需要重新授权":"待授权"}</span></div><p className="mt-2 text-xs leading-5 text-slate-500">{PLATFORMS.find(x=>x.id===a.platform)?.detail}</p><p className="mt-3 text-xs text-slate-400">官方API：未授权 · 应用：待创建</p></div>)}</div></section>
    <section className={panel}><h2 className="font-bold">社媒内容草稿与人工审核</h2><p className="mt-1 text-xs text-slate-500">当前支持建立平台独立的内容草稿、提交审核和批准。正式自动抓取网站内容、AI生成、排期和API发布将在下一阶段接入。</p>
      <form onSubmit={createDraft} className="mt-4 grid gap-3 lg:grid-cols-2">
        <label className="text-xs font-semibold">发布平台<select className={input+" mt-1"} value={draft.platform} onChange={e=>setDraft(v=>({...v,platform:e.target.value as Platform}))}>{PLATFORMS.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label className="text-xs font-semibold">内容来源<select className={input+" mt-1"} value={draft.source_type} onChange={e=>setDraft(v=>({...v,source_type:e.target.value}))}><option value="blog">Blog</option><option value="product">产品</option><option value="brand">品牌</option><option value="industry">行业内容</option></select></label>
        <label className="text-xs font-semibold lg:col-span-2">内容标题<input required className={input+" mt-1"} value={draft.source_title} onChange={e=>setDraft(v=>({...v,source_title:e.target.value}))}/></label>
        <label className="text-xs font-semibold lg:col-span-2">官网原文链接<input type="url" className={input+" mt-1"} value={draft.source_url} onChange={e=>setDraft(v=>({...v,source_url:e.target.value}))} placeholder="https://www.almcp.com/blog/..."/></label>
        <label className="text-xs font-semibold lg:col-span-2">平台专属英文文案<textarea required rows={5} className={input+" mt-1"} value={draft.copy_text} onChange={e=>setDraft(v=>({...v,copy_text:e.target.value}))} placeholder="为所选平台撰写适配文案，不要直接复制其他平台的内容。"/></label>
        <label className="text-xs font-semibold lg:col-span-2">图片URL（每行一张）<textarea rows={2} className={input+" mt-1"} value={draft.image_urls} onChange={e=>setDraft(v=>({...v,image_urls:e.target.value}))} placeholder="https://img.almcp.com/..."/></label>
        <div className="lg:col-span-2"><button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">提交人工审核</button></div>
      </form>
      <div className="mt-5 space-y-3">{posts.map(post=><article key={post.id} className="rounded-lg border border-slate-200 p-3"><div className="flex flex-wrap items-center gap-2"><strong>{PLATFORMS.find(x=>x.id===post.platform)?.label}</strong><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">{statusLabels[post.status]||post.status}</span><span className="ml-auto text-xs text-slate-400">{new Date(post.created_at).toLocaleString("zh-CN")}</span></div><h3 className="mt-2 text-sm font-semibold">{post.source_title}</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{post.copy_text}</p>{post.image_urls?.length>0&&<div className="mt-2 flex flex-wrap gap-2">{post.image_urls.map(url=><img key={url} src={url} alt="" className="h-20 w-20 rounded object-cover"/>)}</div>}{post.last_error&&<p className="mt-2 text-xs text-red-600">{post.last_error}</p>}<div className="mt-3 flex flex-wrap gap-2">{post.status==="pending_review"&&<button disabled={busy} onClick={()=>void approve(post)} className="rounded bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">审核通过</button>}{["draft","pending_review","approved"].includes(post.status)&&<button disabled={busy} onClick={()=>void remove(post)} className="rounded border border-red-200 px-3 py-2 text-xs text-red-700">删除草稿</button>}</div></article>)}{!posts.length&&<p className="py-6 text-center text-xs text-slate-400">暂无社媒内容草稿。</p>}</div>
    </section>
  </div>;
}
