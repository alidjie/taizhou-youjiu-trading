"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCRMAuth } from "../auth/CRMAuthProvider";

type AssignedItem = { id:string; order_id:string; model_code:string|null; product_name:string; quantity:number; packing_quantity:number|null };
type Order = { id:string; order_no:string; status:string; expected_delivery_date:string|null; delivery_progress:string|null; buyer_snapshot:{company_name?:string}|null };
type Timeline = { id:string; order_id:string; status:string|null; progress_description:string; created_at:string };

const statusLabel:Record<string,string>={ordered:"已接单",production:"生产中",shipped:"已发货",completed:"已完成",cancelled:"已取消"};

export default function FactoryProductionPage(){
 const {profile,authReady,authError,login,logout,req}=useCRMAuth();
 const router=useRouter();
 const [items,setItems]=useState<AssignedItem[]>([]);
 const [orders,setOrders]=useState<Order[]>([]);
 const [history,setHistory]=useState<Timeline[]>([]);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(false);
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const load=useCallback(async()=>{
  if(!profile?.factory_id)return;
  setLoading(true);setError("");
  try{
   const assigned=await req<AssignedItem[]>("crm_order_items?select=id,order_id,model_code,product_name,quantity,packing_quantity&factory_id=eq."+encodeURIComponent(profile.factory_id)+"&order=created_at.desc&limit=1000");
   setItems(assigned);
   const ids=[...new Set(assigned.map(x=>x.order_id))];
   if(!ids.length){setOrders([]);setHistory([]);return;}
   const filter="("+ids.join(",")+")";
   const [orderRows,updates]=await Promise.all([
    req<Order[]>("crm_orders?select=id,order_no,status,expected_delivery_date,delivery_progress,buyer_snapshot&id=in."+encodeURIComponent(filter)+"&order=expected_delivery_date.asc.nullslast"),
    req<Timeline[]>("crm_order_updates?select=id,order_id,status,progress_description,created_at&order_id=in."+encodeURIComponent(filter)+"&order=created_at.desc&limit=500")
   ]);
   setOrders(orderRows);setHistory(updates);
  }catch(e){setError(e instanceof Error?e.message:"生产任务加载失败。");}
  finally{setLoading(false);}
 },[profile,req]);
 useEffect(()=>{if(profile?.role==="factory")void load();},[profile,load]);
 if(!authReady)return <main className="min-h-screen bg-[#07111F] p-8 text-[#A3E635]">正在恢复登录状态…</main>;
 if(!profile)return <main className="flex min-h-screen items-center justify-center bg-[#07111F] p-5"><form className="w-full max-w-md space-y-4 rounded-2xl bg-white p-7" onSubmit={async e=>{e.preventDefault();try{await login(email,password);}catch(x){setError(x instanceof Error?x.message:"登录失败");}}}><h1 className="text-xl font-black">YOUJIU 工厂工作台</h1><input className="w-full rounded-lg border p-3" value={email} onChange={e=>setEmail(e.target.value)} placeholder="用户名 / 邮箱"/><input className="w-full rounded-lg border p-3" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="密码"/><button className="w-full rounded-lg bg-[#07111F] p-3 font-bold text-white">登录</button>{(error||authError)&&<p className="text-sm text-red-600">{error||authError}</p>}</form></main>;
 if(profile.role!=="factory")return <main className="min-h-screen bg-[#07111F] p-8 text-white">此工作台仅供工厂账号使用。<button className="ml-3 underline" onClick={()=>router.replace("/crm")}>返回 CRM</button></main>;
 const orderMap=new Map(orders.map(o=>[o.id,o]));
 return <main className="min-h-screen bg-[#07111F] text-white">
  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-5"><div><p className="text-xs font-bold tracking-[.2em] text-[#A3E635]">YOUJIU FACTORY WORKSPACE</p><h1 className="mt-1 text-2xl font-black">生产订单工作台</h1><p className="mt-1 text-sm text-slate-400">{profile.full_name} · 仅显示分配给当前工厂的订单产品</p></div><div className="flex gap-2"><button onClick={()=>void load()} className="rounded-lg border border-white/20 px-4 py-2 text-sm">刷新</button><button onClick={()=>void logout()} className="rounded-lg bg-[#A3E635] px-4 py-2 text-sm font-bold text-[#07111F]">退出</button></div></header>
  <section className="mx-auto max-w-7xl space-y-5 p-5 md:p-8">
   {error&&<div className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>}
   <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-sm text-slate-400">分配产品行</p><p className="mt-2 text-3xl font-black">{items.length}</p></div><div className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-sm text-slate-400">涉及订单</p><p className="mt-2 text-3xl font-black">{orders.length}</p></div><div className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-sm text-slate-400">生产中订单</p><p className="mt-2 text-3xl font-black">{orders.filter(o=>o.status==="production").length}</p></div></div>
   <div className="overflow-hidden rounded-xl border border-white/10 bg-white/5"><div className="border-b border-white/10 px-5 py-4"><h2 className="font-bold">分配给本工厂的生产任务</h2><p className="mt-1 text-xs text-slate-400">只读工作台；订单状态、交付日期及财务信息由管理员管理。</p></div>
    {loading?<p className="p-6 text-sm text-slate-400">正在加载…</p>:!items.length?<p className="p-8 text-center text-sm text-slate-400">当前没有分配给本工厂的生产任务。</p>:<div className="divide-y divide-white/10">{items.map(item=>{const order=orderMap.get(item.order_id);return <article key={item.id} className="grid gap-3 p-5 md:grid-cols-[1fr_1fr_160px]"><div><p className="text-xs text-[#A3E635]">{order?.order_no||"订单"}</p><h3 className="mt-1 font-bold">{item.model_code||item.product_name}</h3><p className="mt-1 text-sm text-slate-400">{item.product_name}</p></div><div className="text-sm"><p>数量：<b>{Number(item.quantity).toLocaleString()}</b></p><p className="mt-1 text-slate-400">40HQ 装柜量：{item.packing_quantity??"—"}</p><p className="mt-1 text-slate-400">客户：{order?.buyer_snapshot?.company_name||"—"}</p></div><div><span className="inline-flex rounded-full bg-[#A3E635]/10 px-3 py-1 text-xs font-semibold text-[#A3E635]">{statusLabel[order?.status||""]||order?.status||"待同步"}</span><p className="mt-2 text-xs text-slate-400">预计交付：{order?.expected_delivery_date||"待安排"}</p></div><div className="md:col-span-3 rounded-lg bg-black/20 p-3 text-sm"><p className="text-xs text-slate-400">最新交付进度</p><p className="mt-1 whitespace-pre-wrap">{order?.delivery_progress||"暂无进度记录"}</p><div className="mt-3 space-y-2 border-t border-white/10 pt-3">{history.filter(h=>h.order_id===item.order_id).slice(0,3).map(h=><p key={h.id} className="text-xs text-slate-400">{new Date(h.created_at).toLocaleString()} · {statusLabel[h.status||""]||"进度"} · {h.progress_description}</p>)}</div></div></article>;})}</div>}
   </div>
  </section>
 </main>;
}
