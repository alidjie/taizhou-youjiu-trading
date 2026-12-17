"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

type PaymentRow = {
 id:string; order_id:string; payment_type:string; amount:number; currency:"USD"|"CNY";
 status:string; due_date:string|null; received_date:string|null; reference:string|null;
 payment_method:string|null; proof_url:string|null; submitted_at:string|null;
 reviewed_by:string|null; reviewed_at:string|null; review_note:string|null;
 crm_orders:{order_no:string;owner_id:string;total_usd:number;total_cny:number;buyer_snapshot:{company_name?:string}}|null;
};
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const money=(n:number,c:"USD"|"CNY")=>new Intl.NumberFormat("en-US",{style:"currency",currency:c,maximumFractionDigits:2}).format(Number(n||0));
const today=()=>new Date().toISOString().slice(0,10);
export default function FinanceDashboard({accessToken,userId}:{accessToken:string;userId:string}){
 const [rows,setRows]=useState<PaymentRow[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [filter,setFilter]=useState("all"),[search,setSearch]=useState(""),[reviewing,setReviewing]=useState<PaymentRow|null>(null),[reviewNote,setReviewNote]=useState("");
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{
   const r=await fetch(API+"/rest/v1/crm_order_payments?select=*,crm_orders!inner(order_no,owner_id,total_usd,total_cny,buyer_snapshot)&order=due_date.asc,created_at.asc&limit=2000",{headers:{apikey:KEY,Authorization:"Bearer "+accessToken},cache:"no-store"});
   const data=await r.json();if(!r.ok)throw new Error(JSON.stringify(data));setRows(data||[]);
  }catch(e){setError(e instanceof Error?e.message:"财务数据加载失败");}finally{setBusy(false);}
 },[accessToken]);
 useEffect(()=>{void load();},[load]);
 const enriched=useMemo(()=>rows.map(x=>({...x,isLate:x.status!=="received"&&x.status!=="cancelled"&&!!x.due_date&&x.due_date<today()})),[rows]);
 const visible=enriched.filter(x=>(filter==="all"||(filter==="review"&&["pending","submitted"].includes(x.status))||(filter==="overdue"&&x.isLate)||(filter==="received"&&x.status==="received")||(filter==="rejected"&&x.status==="rejected"))&&(!search||[x.crm_orders?.order_no,x.crm_orders?.buyer_snapshot?.company_name,x.reference,x.payment_type,x.status].join(" ").toLowerCase().includes(search.toLowerCase())));
 const sum=(currency:"USD"|"CNY",predicate:(x:typeof enriched[number])=>boolean)=>enriched.filter(x=>x.currency===currency&&predicate(x)).reduce((a,x)=>a+Number(x.amount||0),0);
 async function decide(row:PaymentRow,status:"received"|"rejected"){
  setBusy(true);setError("");setNotice("");
  try{
   const payload={status,reviewed_by:userId,reviewed_at:new Date().toISOString(),review_note:reviewNote.trim()||null,received_date:status==="received"?(row.received_date||today()):null,updated_at:new Date().toISOString()};
   const r=await fetch(API+"/rest/v1/crm_order_payments?id=eq."+encodeURIComponent(row.id),{method:"PATCH",headers:{apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(payload)});
   const data=await r.json();if(!r.ok)throw new Error(JSON.stringify(data));if(!data?.length)throw new Error("未更新记录：请检查财务管理员权限。");
   setReviewing(null);setReviewNote("");setNotice(status==="received"?"到账已确认，审计记录已生成。":"已驳回该笔到账申报。");await load();
  }catch(e){setError(e instanceof Error?e.message:"审核操作失败");}finally{setBusy(false);}
 }
 const card="rounded-xl border border-slate-200 bg-white p-4";
 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">订单财务管理</h2><p className="mt-1 text-sm text-slate-500">以订单付款节点为基础，分别统计 USD / CNY；到账必须经管理员审核，销售员提交的信息不等于公司确认收款。</p></div><button onClick={()=>void load()} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">刷新数据</button></div>
  {(error||notice)&&<div role="status" className={"whitespace-pre-wrap rounded-lg p-3 text-sm "+(error?"bg-red-50 text-red-700":"bg-emerald-50 text-emerald-700")}>{error||notice}</div>}
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {[["待审核 USD",sum("USD",x=>["pending","submitted"].includes(x.status)),"USD"],["待审核 CNY",sum("CNY",x=>["pending","submitted"].includes(x.status)),"CNY"],["已确认到账 USD",sum("USD",x=>x.status==="received"),"USD"],["已确认到账 CNY",sum("CNY",x=>x.status==="received"),"CNY"],["逾期未收 USD",sum("USD",x=>x.isLate),"USD"],["逾期未收 CNY",sum("CNY",x=>x.isLate),"CNY"],["首付款待收 USD",sum("USD",x=>x.payment_type==="deposit"&&x.status!=="received"&&x.status!=="cancelled"),"USD"],["尾款待收 USD",sum("USD",x=>x.payment_type==="balance"&&x.status!=="received"&&x.status!=="cancelled"),"USD"]].map(([label,value,currency])=><div key={String(label)} className={card}><div className="text-xs text-slate-500">{label}</div><div className="mt-2 text-xl font-black tabular-nums">{money(Number(value),String(currency) as "USD"|"CNY")}</div></div>)}
  </div>
  <div className={card}>
   <div className="mb-3 flex flex-wrap items-center gap-2"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索订单号、客户、参考号" className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"/><select value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="all">全部付款记录</option><option value="review">待审核</option><option value="overdue">逾期未收</option><option value="received">已确认到账</option><option value="rejected">已驳回</option></select><span className="text-xs text-slate-500">共 {visible.length} 笔</span></div>
   <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单 / 客户","负责人ID","款项","金额","计划到期","付款方式 / 凭证","状态","审核操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>
    {visible.map(x=><tr key={x.id} className="border-t border-slate-100"><td className="px-3 py-3"><div className="font-bold">{x.crm_orders?.order_no||x.order_id}</div><div className="text-xs text-slate-500">{x.crm_orders?.buyer_snapshot?.company_name||"客户名称未记录"}</div></td><td className="px-3 py-3 text-xs text-slate-500">{x.crm_orders?.owner_id||"—"}</td><td className="px-3 py-3">{x.payment_type==="deposit"?"首付款 / Deposit":x.payment_type==="balance"?"尾款 / Balance":"其他 / Other"}</td><td className="px-3 py-3 font-bold">{money(x.amount,x.currency)}</td><td className="px-3 py-3">{x.due_date||"—"}</td><td className="px-3 py-3">{x.payment_method||"—"}{x.proof_url&&<div><a className="text-sky-700 underline" href={x.proof_url} target="_blank" rel="noreferrer">查看凭证</a></div>}</td><td className="px-3 py-3"><span className={x.isLate?"font-bold text-red-700":x.status==="received"?"font-bold text-emerald-700":"text-amber-700"}>{x.isLate?"逾期未收":({pending:"待收款",submitted:"待审核",received:"已确认到账",rejected:"已驳回",cancelled:"已取消",overdue:"逾期"} as Record<string,string>)[x.status]||x.status}</span>{x.review_note&&<div className="max-w-48 text-xs text-slate-500">{x.review_note}</div>}</td><td className="px-3 py-3">{["pending","submitted"].includes(x.status)&&<button onClick={()=>{setReviewing(x);setReviewNote("");}} className="font-bold text-emerald-700">审核到账</button>}</td></tr>)}
    {!visible.length&&<tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">当前筛选条件下没有付款记录。</td></tr>}
   </tbody></table></div>
  </div>
  {reviewing&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4"><div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl"><h3 className="text-lg font-black">到账审核 · {reviewing.crm_orders?.order_no}</h3><p className="mt-2 text-sm">申报金额：<b>{money(reviewing.amount,reviewing.currency)}</b> · {reviewing.payment_method||"付款方式未填写"}</p><label className="mt-4 block text-sm font-semibold">审核备注 / 银行流水核对说明<textarea value={reviewNote} onChange={e=>setReviewNote(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="填写银行流水号、到账日期或驳回原因；建议必填"/></label><div className="mt-5 flex flex-wrap justify-end gap-2"><button disabled={busy} onClick={()=>void decide(reviewing,"rejected")} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700">驳回申报</button><button disabled={busy||!reviewNote.trim()} onClick={()=>void decide(reviewing,"received")} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">确认银行到账</button><button onClick={()=>setReviewing(null)} className="rounded-lg border px-4 py-2 text-sm">取消</button></div><p className="mt-3 text-xs text-slate-500">必须先核对公司银行账户实际入账，再点击确认。系统会记录审核人和审核时间。</p></div></div>}
 </div>;
}
