"use client";
import { FormEvent,useCallback,useEffect,useState } from "react";
type Payment={id:string;order_id:string;payment_type:"deposit"|"balance"|"other";amount:number;currency:"USD"|"CNY";status:"pending"|"received"|"overdue"|"cancelled";due_date:string|null;received_date:string|null;reference:string|null;customer_visible_note:string|null;created_at:string};
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const money=(n:number,currency:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency,maximumFractionDigits:2}).format(Number(n||0));
export default function OrderPaymentManager({accessToken,orderId,userId}:{accessToken:string;orderId:string;userId:string}){
 const [rows,setRows]=useState<Payment[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [draft,setDraft]=useState({payment_type:"deposit" as Payment["payment_type"],amount:"",currency:"USD" as Payment["currency"],status:"pending" as Payment["status"],due_date:"",received_date:"",reference:"",customer_visible_note:""});
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{const response=await fetch(API+"/rest/v1/crm_order_payments?select=*&order_id=eq."+encodeURIComponent(orderId)+"&order=due_date.asc,created_at.asc",{headers:{apikey:KEY,Authorization:"Bearer "+accessToken},cache:"no-store"});const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload)||"付款记录加载失败");setRows(payload||[]);}
  catch(e){setError(e instanceof Error?e.message:"付款记录加载失败");}
  finally{setBusy(false);}
 },[accessToken,orderId]);
 useEffect(()=>{void load();},[load]);
 async function save(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch(API+"/rest/v1/crm_order_payments",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({...draft,order_id:orderId,amount:Number(draft.amount),due_date:draft.due_date||null,received_date:draft.status==="received"?(draft.received_date||new Date().toISOString().slice(0,10)):null,created_by:userId})});
   const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload)||"付款记录保存失败");
   setDraft({payment_type:"deposit",amount:"",currency:"USD",status:"pending",due_date:"",received_date:"",reference:"",customer_visible_note:""});
   setNotice("付款节点已保存。");await load();
  }catch(e){setError(e instanceof Error?e.message:"付款记录保存失败");}
  finally{setBusy(false);}
 }
 async function updateStatus(row:Payment,status:Payment["status"]){
  setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch(API+"/rest/v1/crm_order_payments?id=eq."+encodeURIComponent(row.id)+"&order_id=eq."+encodeURIComponent(orderId),{method:"PATCH",headers:{apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({status,due_date:row.due_date,received_date:status==="received"?(row.received_date||new Date().toISOString().slice(0,10)):null,reference:row.reference,customer_visible_note:row.customer_visible_note,updated_at:new Date().toISOString()})});
   const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload)||"付款状态更新失败");
   setNotice("付款状态已更新。");await load();
  }catch(e){setError(e instanceof Error?e.message:"付款状态更新失败");}
  finally{setBusy(false);}
 }
 const input="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
 return <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">订单收款与付款节点</h3><p className="mt-1 text-xs text-slate-500">这里维护的付款状态会同步显示在客户 Track Order 页面；内部参考号不会向客户公开。</p></div><button type="button" onClick={()=>void load()} disabled={busy} className="rounded border px-3 py-2 text-xs">刷新</button></div>
  {(error||notice)&&<p role="status" className={`mt-3 rounded-lg p-3 text-xs ${error?"bg-red-50 text-red-700":"bg-lime-50 text-slate-700"}`}>{error||notice}</p>}
  <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["类型","金额","状态","到期日","收款日","客户可见说明","操作"].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-slate-100"><td className="px-3 py-3">{row.payment_type}</td><td className="px-3 py-3 font-bold">{money(row.amount,row.currency)}</td><td className="px-3 py-3">{row.status}</td><td className="px-3 py-3">{row.due_date||"—"}</td><td className="px-3 py-3">{row.received_date||"—"}</td><td className="max-w-52 truncate px-3 py-3">{row.customer_visible_note||"—"}</td><td className="px-3 py-3">{row.status!=="received"&&row.status!=="cancelled"&&<button type="button" disabled={busy} onClick={()=>void updateStatus(row,"received")} className="font-bold text-emerald-700">标记已收款</button>}{row.status==="received"&&<button type="button" disabled={busy} onClick={()=>void updateStatus(row,"pending")} className="font-bold text-amber-700">恢复待收款</button>}</td></tr>)}{!rows.length&&<tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">暂无付款记录</td></tr>}</tbody></table></div>
  <form onSubmit={save} className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
   <label className="text-xs font-semibold">付款类型<select value={draft.payment_type} onChange={e=>setDraft(v=>({...v,payment_type:e.target.value as Payment["payment_type"]}))} className={input}><option value="deposit">定金 / Deposit</option><option value="balance">尾款 / Balance</option><option value="other">其他 / Other</option></select></label>
   <label className="text-xs font-semibold">金额<input required min="0.01" step="0.01" type="number" value={draft.amount} onChange={e=>setDraft(v=>({...v,amount:e.target.value}))} className={input}/></label>
   <label className="text-xs font-semibold">币种<select value={draft.currency} onChange={e=>setDraft(v=>({...v,currency:e.target.value as Payment["currency"]}))} className={input}><option>USD</option><option>CNY</option></select></label>
   <label className="text-xs font-semibold">付款状态<select value={draft.status} onChange={e=>setDraft(v=>({...v,status:e.target.value as Payment["status"]}))} className={input}><option value="pending">待收款</option><option value="received">已收款</option><option value="overdue">逾期</option><option value="cancelled">已取消</option></select></label>
   <label className="text-xs font-semibold">到期日期<input type="date" value={draft.due_date} onChange={e=>setDraft(v=>({...v,due_date:e.target.value}))} className={input}/></label>
   <label className="text-xs font-semibold">收款日期<input type="date" value={draft.received_date} onChange={e=>setDraft(v=>({...v,received_date:e.target.value}))} className={input}/></label>
   <label className="text-xs font-semibold lg:col-span-2">客户可见说明<input value={draft.customer_visible_note} onChange={e=>setDraft(v=>({...v,customer_visible_note:e.target.value}))} placeholder="例如: 30% deposit received" className={input}/></label>
   <label className="text-xs font-semibold lg:col-span-3">内部收款参考号（仅 CRM 可见）<input value={draft.reference} onChange={e=>setDraft(v=>({...v,reference:e.target.value}))} className={input}/></label>
   <div className="flex items-end"><button disabled={busy} className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy?"处理中…":"新增付款节点"}</button></div>
  </form>
 </section>;
}
