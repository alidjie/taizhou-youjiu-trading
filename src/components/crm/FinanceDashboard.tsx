"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type OrderRow = { id:string; order_no:string; owner_id:string; total_usd:number|null; total_cny:number|null; buyer_snapshot:{company_name?:string}|null };
type Installment = { id:string; order_id:string; payment_type:string; amount:number; currency:"USD"|"CNY"; status:string; due_date:string|null; received_date:string|null };
type Receipt = { id:string; order_payment_id:string; amount:number; currency:"USD"|"CNY"; payment_method:string; bank_reference:string|null; remittance_reference:string|null; payer_name:string|null; payer_date:string|null; status:"submitted"|"verified"|"rejected"; submitted_by:string; created_at:string; rejection_reason:string|null };
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const money=(v:number,c:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency:c,maximumFractionDigits:2}).format(Number(v||0));

export default function FinanceDashboard({accessToken,userId}:{accessToken:string;userId:string}){
 const [orders,setOrders]=useState<OrderRow[]>([]);
 const [installments,setInstallments]=useState<Installment[]>([]);
 const [receipts,setReceipts]=useState<Receipt[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [filter,setFilter]=useState("all");
 const headers=useMemo(()=>({apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"}),[accessToken]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [o,p,r]=await Promise.all([
    fetch(API+"/rest/v1/crm_orders?select=id,order_no,owner_id,total_usd,total_cny,buyer_snapshot&order=created_at.desc",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_order_payments?select=*&order=due_date.asc",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_finance_receipts?select=*&order=created_at.desc",{headers,cache:"no-store"})
   ]);
   const [oj,pj,rj]=await Promise.all([o.json(),p.json(),r.json()]);
   if(!o.ok||!p.ok||!r.ok)throw new Error("财务数据读取失败："+JSON.stringify(!o.ok?oj:!p.ok?pj:rj));
   setOrders(oj||[]);setInstallments(pj||[]);setReceipts(rj||[]);
  }catch(e){setError(e instanceof Error?e.message:"财务数据读取失败");}
  finally{setLoading(false);}
 },[headers]);
 useEffect(()=>{void load();},[load]);
 const verified=useMemo(()=>receipts.filter(x=>x.status==="verified"),[receipts]);
 const submitted=useMemo(()=>receipts.filter(x=>x.status==="submitted"),[receipts]);
 const totals=(currency:"USD"|"CNY")=>{
  const due=installments.filter(x=>x.currency===currency&&x.status!=="cancelled").reduce((s,x)=>s+Number(x.amount||0),0);
  const received=verified.filter(x=>x.currency===currency).reduce((s,x)=>s+Number(x.amount||0),0);
  const overdue=installments.filter(x=>x.currency===currency&&x.status!=="received"&&x.status!=="cancelled"&&x.due_date&&x.due_date<new Date().toISOString().slice(0,10)).reduce((s,x)=>s+Number(x.amount||0),0);
  return {due,received,open:Math.max(0,due-received),overdue};
 };
 async function review(row:Receipt,status:"verified"|"rejected"){
  const reason=status==="rejected"?window.prompt("请填写拒绝原因（必填）：")||"": "";
  if(status==="rejected"&&!reason.trim())return;
  setLoading(true);setError("");setNotice("");
  try{
   const response=await fetch(API+"/rest/v1/crm_finance_receipts?id=eq."+encodeURIComponent(row.id),{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({status,reviewed_by:userId,reviewed_at:new Date().toISOString(),rejection_reason:reason||null})});
   const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload)||"审核失败");
   setNotice(status==="verified"?"到账已确认，系统已自动核销对应应收节点。":"已退回该笔到账申报。");await load();
  }catch(e){setError(e instanceof Error?e.message:"审核失败");}
  finally{setLoading(false);}
 }
 const usd=totals("USD"),cny=totals("CNY");
 const depositTotals=(currency:"USD"|"CNY")=>{const rows=installments.filter(x=>x.payment_type==="deposit"&&x.currency===currency&&x.status!=="cancelled");const due=rows.reduce((n,x)=>n+Number(x.amount||0),0);const ids=new Set(rows.map(x=>x.id));const received=verified.filter(x=>ids.has(x.order_payment_id)&&x.currency===currency).reduce((n,x)=>n+Number(x.amount||0),0);const overdue=rows.filter(x=>x.status!=="received"&&x.due_date&&x.due_date<new Date().toISOString().slice(0,10)).reduce((n,x)=>n+Number(x.amount||0),0);return {open:Math.max(0,due-received),overdue};};
 const depUsd=depositTotals("USD"),depCny=depositTotals("CNY");
 const visible=receipts.filter(x=>filter==="all"||x.status===filter);
 const orderMap=new Map(orders.map(o=>[o.id,o]));
 const installmentMap=new Map(installments.map(p=>[p.id,p]));
 return <div className="space-y-4">
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">外贸财务管理</h2><p className="mt-1 text-sm text-slate-500">应收计划、客户到账申报、财务审核与自动核销。USD / CNY 分币种统计，不混合加总。</p></div><button onClick={()=>void load()} disabled={loading} className="rounded-lg border px-3 py-2 text-sm">刷新数据</button></div>
   {(error||notice)&&<p role="status" className={`mt-3 rounded-lg p-3 text-sm ${error?"bg-red-50 text-red-700":"bg-lime-50 text-slate-700"}`}>{error||notice}</p>}
   <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {[["应收总额 USD",money(usd.due,"USD")],["已确认收款 USD",money(usd.received,"USD")],["未收余额 USD",money(usd.open,"USD")],["逾期应收 USD",money(usd.overdue,"USD")],["应收总额 CNY",money(cny.due,"CNY")],["已确认收款 CNY",money(cny.received,"CNY")],["未收余额 CNY",money(cny.open,"CNY")],["逾期应收 CNY",money(cny.overdue,"CNY")],["首付款未收 USD",money(depUsd.open,"USD")],["首付款逾期 USD",money(depUsd.overdue,"USD")],["首付款未收 CNY",money(depCny.open,"CNY")],["首付款逾期 CNY",money(depCny.overdue,"CNY")]].map(([label,value])=><div key={label} className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">{label}</div><div className="mt-2 text-lg font-black tabular-nums">{value}</div></div>)}
   </div>
   <div className="mt-4 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">待审核到账：{submitted.length}</span><span className="rounded-full bg-red-50 px-3 py-1.5 text-red-800">逾期应收：{installments.filter(x=>x.status!=="received"&&x.status!=="cancelled"&&x.due_date&&x.due_date<new Date().toISOString().slice(0,10)).length} 个节点</span></div>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">客户到账申报与审核</h3><p className="mt-1 text-xs text-slate-500">只有财务或管理员可以确认到账；销售提交的汇款信息不会直接计入实收。</p></div><select value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border px-3 py-2 text-sm"><option value="all">全部状态</option><option value="submitted">待审核</option><option value="verified">已确认</option><option value="rejected">已退回</option></select></div>
   <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单","付款节点","申报金额","付款人 / 日期","银行参考号","状态","审核操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>
    {visible.map(r=>{const p=installmentMap.get(r.order_payment_id);const o=p?orderMap.get(p.order_id):undefined;return <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{o?.order_no||"—"}<div className="text-xs text-slate-400">{o?.buyer_snapshot?.company_name||""}</div></td><td className="px-3 py-3">{p?.payment_type||"—"}</td><td className="px-3 py-3 font-bold">{money(r.amount,r.currency)}</td><td className="px-3 py-3">{r.payer_name||"—"}<div className="text-xs text-slate-400">{r.payer_date||"—"}</div></td><td className="px-3 py-3">{r.bank_reference||r.remittance_reference||"—"}</td><td className="px-3 py-3">{r.status==="submitted"?"待审核":r.status==="verified"?"已确认":"已退回"}</td><td className="px-3 py-3">{r.status==="submitted"?<div className="flex gap-3"><button disabled={loading} onClick={()=>void review(r,"verified")} className="font-bold text-emerald-700">确认到账</button><button disabled={loading} onClick={()=>void review(r,"rejected")} className="font-bold text-red-700">退回</button></div>:"—"}</td></tr>})}
    {!visible.length&&<tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">暂无到账申报记录。</td></tr>}
   </tbody></table></div>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="font-bold">逾期应收节点</h3><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单","付款类型","应收金额","到期日","当前状态"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{installments.filter(p=>p.status!=="received"&&p.status!=="cancelled"&&p.due_date&&p.due_date<new Date().toISOString().slice(0,10)).map(p=><tr key={p.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{orderMap.get(p.order_id)?.order_no||"—"}</td><td className="px-3 py-3">{p.payment_type}</td><td className="px-3 py-3">{money(p.amount,p.currency)}</td><td className="px-3 py-3">{p.due_date}</td><td className="px-3 py-3 text-red-700">逾期未结清</td></tr>)}{!installments.some(p=>p.status!=="received"&&p.status!=="cancelled"&&p.due_date&&p.due_date<new Date().toISOString().slice(0,10))&&<tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">暂无逾期节点</td></tr>}</tbody></table></div></section>
 </div>;
}
