"use client";

import { useEffect, useMemo, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type Asset = { id:string; public_url:string; original_name:string|null; image_role:string|null; collection:string|null; alt_text:string|null; tags:string[]|null; created_at:string };

export default function CRMMediaPicker({ accessToken, onSelect, onClose }: { accessToken:string; onSelect:(asset:Asset)=>void; onClose:()=>void }) {
  const [assets,setAssets]=useState<Asset[]>([]);
  const [search,setSearch]=useState("");
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    let alive=true;
    async function load(){
      setBusy(true);setError("");
      try{
        const response=await fetch(API+"/rest/v1/crm_media_assets?select=id,public_url,original_name,image_role,collection,alt_text,tags,created_at&status=eq.active&order=created_at.desc&limit=300",{
          headers:{apikey:KEY,Authorization:"Bearer "+accessToken},cache:"no-store"
        });
        if(!response.ok)throw new Error(await response.text()||"读取 R2 图片库失败。");
        const rows=await response.json() as Asset[];
        if(alive)setAssets(rows);
      }catch(e){if(alive)setError(e instanceof Error?e.message:"读取图片库失败。");}
      finally{if(alive)setBusy(false);}
    }
    if(accessToken)void load();else{setBusy(false);setError("CRM 登录凭证不可用。");}
    return()=>{alive=false;};
  },[accessToken]);
  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    if(!q)return assets;
    return assets.filter(a=>[a.original_name,a.image_role,a.collection,a.alt_text,...(a.tags||[])].some(v=>(v||"").toLowerCase().includes(q))||a.public_url.toLowerCase().includes(q));
  },[assets,search]);
  return <div className="rounded-xl border border-slate-300 bg-white p-4 shadow-xl">
    <div className="flex items-center justify-between gap-3"><div><h3 className="font-black">R2 共享图片库</h3><p className="mt-1 text-xs text-slate-500">从 CRM 已登记的 Cloudflare R2 图片中选择，不重复上传。</p></div><button type="button" onClick={onClose} className="rounded border px-3 py-2 text-xs">关闭</button></div>
    <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索文件名、图片用途、标签或 URL" className="mt-4 w-full rounded border px-3 py-2 text-sm"/>
    {error&&<p role="alert" className="mt-3 whitespace-pre-wrap text-sm text-red-700">{error}</p>}
    {busy?<p className="py-8 text-center text-sm text-slate-500">正在读取图片库…</p>:<div className="mt-4 grid max-h-[420px] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
      {filtered.map(asset=><button type="button" key={asset.id} onClick={()=>onSelect(asset)} className="overflow-hidden rounded-lg border border-slate-200 text-left hover:border-lime-600">
        <img src={asset.public_url} alt={asset.alt_text||asset.original_name||""} loading="lazy" className="h-28 w-full bg-slate-100 object-cover"/>
        <span className="block truncate px-2 pt-2 text-xs font-semibold">{asset.original_name||asset.image_role||"R2 图片"}</span>
        <span className="block truncate px-2 pb-2 pt-1 text-[10px] text-slate-500">{asset.image_role||asset.collection||"content"}</span>
      </button>)}
      {!filtered.length&&<p className="col-span-full py-8 text-center text-sm text-slate-500">没有找到图片。请先通过 CRM 图片上传功能添加。</p>}
    </div>}
    <p className="mt-3 text-[11px] text-slate-500">显示最近登记的最多 300 张有效图片。选中后只写入图片 URL，不会移动或删除 R2 文件。</p>
  </div>;
}
