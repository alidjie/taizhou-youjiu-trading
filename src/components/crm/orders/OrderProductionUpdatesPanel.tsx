"use client";
import {useCallback,useEffect,useState} from "react";
import {useCRMAuth} from "../auth/CRMAuthProvider";
type Item={id:string;line_no:number;model_code:string|null;product_name:string};
type Update={id:string;order_item_id:string;update_type:string;description:string;planned_completion_date:string|null;actual_completion_date:string|null;created_at:string};
const label:Record<string,string>={progress:"生产进度",quality:"质量检验",issue:"异常反馈",completion:"完工反馈"};
export default function OrderProductionUpdatesPanel({orderId}:{orderId:string}){
 const {profile,req}=useCRMAuth();const [items,setItems]=useState<Item[]>([]);const [updates,setUpdates]=useState<Update[]>([]);const [error,setError]=useState("");
 const load=useCallback(async()=>{const i=await req<Item[]>("crm_order_items?select=id,line_no,model_code,product_name&order_id=eq."+encodeURIComponent(orderId)+"&order=line_no.asc");setItems(i);if(!i.length){setUpdates([]);return;}const ids="("+i.map(x=>x.id).join(",")+")";const u=await req<Update[]>("crm_factory_production_updates?select=id,order_item_id,update_type,description,planned_completion_date,actual_completion_date,created_at&order_item_id=in."+encodeURIComponent(ids)+"&order=created_at.desc&limit=300");setUpdates(u);},[orderId,req]);
 useEffect(()=>{if(profile&&profile.role!=="factory")void load().catch(e=>setError(e instanceof Error?e.message:"生产反馈加载失败"));},[profile,load]);
 if(profile?.role==="factory")return null;
 const itemMap=new Map(items.map(x=>[x.id,x]));
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h3 className="font-bold">工厂生产反馈</h3><button onClick={()=>void load()} className="text-sm font-semibold text-emerald-700">刷新</button></div>{error&&<p className="mt-3 text-sm text-red-600">{error}</p>}{updates.map(u=><article key={u.id} className="mt-3 border-t border-slate-100 pt-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{label[u.update_type]||u.update_type} · {itemMap.get(u.order_item_id)?.model_code||itemMap.get(u.order_item_id)?.product_name||"订单产品"}</b><span className="text-xs text-slate-500">{new Date(u.created_at).toLocaleString()}</span></div><p className="mt-2 whitespace-pre-wrap">{u.description}</p>{(u.planned_completion_date||u.actual_completion_date)&&<p className="mt-1 text-xs text-slate-500">计划完成：{u.planned_completion_date||"—"} · 实际完成：{u.actual_completion_date||"—"}</p>}</article>)}{!updates.length&&!error&&<p className="mt-3 text-sm text-slate-500">尚无工厂生产反馈。</p>}</section>;
}
