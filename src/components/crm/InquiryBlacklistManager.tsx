"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

type Entry={id:string;entry_type:"email"|"phone"|"domain";normalized_value:string;is_active:boolean;is_permanent:boolean;expires_at:string|null;reason:string;created_at:string};
type BlockEvent={id:string;entry_type:string;blocked_at:string};
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

export default function InquiryBlacklistManager({accessToken}:{accessToken:string}){
 const [entries,setEntries]=useState<Entry[]>([]);
 const [events,setEvents]=useState<BlockEvent[]>([]);
 const [type,setType]=useState<"email"|"phone"|"domain">("email");
 const [value,setValue]=useState("");
 const [reason,setReason]=useState("");
 const [permanent,setPermanent]=useState(true);
 const [loading,setLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const headers=useMemo(()=>({apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"}),[accessToken]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [a,b]=await Promise.all([
    fetch(API+"/rest/v1/crm_inquiry_blacklist?select=id,entry_type,normalized_value,is_active,is_permanent,expires_at,reason,created_at&order=created_at.desc&limit=500",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_inquiry_block_events?select=id,entry_type,blocked_at&order=blocked_at.desc&limit=100",{headers,cache:"no-store"})
   ]);
   if(!a.ok)throw new Error(await a.text()||"读取黑名单失败");
   if(!b.ok)throw new Error(await b.text()||"读取拦截记录失败");
   setEntries(await a.json());setEvents(await b.json());
  }catch(e){setError(e instanceof Error?e.message:"读取黑名单失败");}
  finally{setLoading(false);}
 },[headers]);
 useEffect(()=>{void load();},[load]);
 function normalize(input:string){
  const raw=input.trim();
  if(type==="email")return raw.toLowerCase();
  if(type==="domain")return raw.toLowerCase().replace(/^@/,"");
  return (raw.startsWith("+")?"+":"")+raw.replace(/\D/g,"");
 }
 async function add(){
  const normalized=normalize(value);
  if(!normalized||!reason.trim()){setError("请填写有效的黑名单值和拉黑原因。");return;}
  if(type==="email"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)){setError("邮箱格式不正确。");return;}
  if(type==="domain"&&(!normalized.includes(".")||normalized.includes("@"))){setError("域名格式不正确。");return;}
  if(type==="phone"&&normalized.replace(/\D/g,"").length<7){setError("电话号码至少需要 7 位数字。");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const expiry=permanent?null:new Date(Date.now()+30*24*60*60*1000).toISOString();
   const existingResponse=await fetch(API+"/rest/v1/crm_inquiry_blacklist?select=id&entry_type=eq."+type+"&normalized_value=eq."+encodeURIComponent(normalized)+"&is_active=eq.true&limit=1",{headers,cache:"no-store"});
   if(!existingResponse.ok)throw new Error(await existingResponse.text()||"检查现有黑名单失败。");
   const existingRows=await existingResponse.json() as Array<{id:string}>;
   const response=existingRows[0]
    ? await fetch(API+"/rest/v1/crm_inquiry_blacklist?id=eq."+encodeURIComponent(existingRows[0].id),{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({is_active:true,is_permanent:permanent,expires_at:expiry,reason:reason.trim()})})
    : await fetch(API+"/rest/v1/crm_inquiry_blacklist",{method:"POST",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({entry_type:type,normalized_value:normalized,is_active:true,is_permanent:permanent,expires_at:expiry,reason:reason.trim()})});
   if(!response.ok)throw new Error(await response.text()||"加入黑名单失败。");
   setValue("");setReason("");setNotice("已加入黑名单，后续匹配到该来源的询盘将在服务端直接拦截。");await load();
  }catch(e){setError(e instanceof Error?e.message:"加入黑名单失败。");}
  finally{setBusy(false);}
 }
 async function deactivate(entry:Entry){
  if(!window.confirm("确定解除该黑名单吗？解除后该来源可以重新提交询盘。"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch(API+"/rest/v1/crm_inquiry_blacklist?id=eq."+encodeURIComponent(entry.id),{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({is_active:false})});
   if(!response.ok)throw new Error(await response.text()||"解除黑名单失败。");
   setNotice("黑名单已解除。");await load();
  }catch(e){setError(e instanceof Error?e.message:"解除黑名单失败。");}
  finally{setBusy(false);}
 }
 return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black">询盘黑名单</h2><p className="mt-1 text-xs text-slate-500">管理员维护邮箱、国际电话和域名；网站服务端在询盘入库前执行拦截。</p></div><button onClick={()=>void load()} disabled={loading} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">{loading?"刷新中…":"刷新"}</button></div>
  <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
   <select value={type} onChange={e=>setType(e.target.value as typeof type)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="email">邮箱</option><option value="phone">电话号码</option><option value="domain">邮箱域名</option></select>
   <input value={value} onChange={e=>setValue(e.target.value)} placeholder={type==="email"?"spam@example.com":type==="phone"?"+923001234567":"spam-domain.com"} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
   <input value={reason} onChange={e=>setReason(e.target.value)} placeholder="拉黑原因（必填）" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"/>
  </div>
  <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={permanent} onChange={e=>setPermanent(e.target.checked)}/>永久拉黑（取消勾选则临时拉黑 30 天）</label><button onClick={()=>void add()} disabled={busy} className="rounded-lg bg-[#07111F] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{busy?"处理中…":"加入黑名单"}</button></div>
  {error&&<div role="alert" className="whitespace-pre-wrap rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
  {notice&&<div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
  <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">生效黑名单</div><div className="text-2xl font-black">{entries.filter(x=>x.is_active).length}</div></div><div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">近期拦截记录（最多 100 条）</div><div className="text-2xl font-black">{events.length}</div></div></div>
  <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="p-2">类型</th><th className="p-2">黑名单值</th><th className="p-2">原因</th><th className="p-2">状态</th><th className="p-2">操作</th></tr></thead><tbody>{entries.map(entry=><tr key={entry.id} className="border-b border-slate-100"><td className="p-2">{entry.entry_type==="email"?"邮箱":entry.entry_type==="phone"?"电话":"域名"}</td><td className="p-2 font-semibold">{entry.normalized_value}</td><td className="p-2">{entry.reason}</td><td className="p-2">{entry.is_active?"生效":"已解除"}</td><td className="p-2">{entry.is_active&&<button disabled={busy} onClick={()=>void deactivate(entry)} className="rounded border border-red-300 px-2 py-1 text-red-700">解除</button>}</td></tr>)}{!entries.length&&<tr><td colSpan={5} className="p-5 text-center text-slate-500">暂无黑名单记录</td></tr>}</tbody></table></div>
  <div><h3 className="mb-2 text-sm font-bold">最近拦截记录</h3><div className="space-y-1 text-xs text-slate-500">{events.slice(0,10).map(event=><div key={event.id} className="flex justify-between border-b border-slate-100 py-2"><span>{event.entry_type==="email"?"邮箱":event.entry_type==="phone"?"电话":"域名"}命中黑名单（值已哈希保护）</span><span>{new Date(event.blocked_at).toLocaleString()}</span></div>)}{!events.length&&<p>暂无拦截记录。</p>}</div></div>
 </section>;
}
