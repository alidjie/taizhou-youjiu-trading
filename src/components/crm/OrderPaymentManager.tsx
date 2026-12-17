"use client";
import { FormEvent,useCallback,useEffect,useState } from "react";
type Payment={id:string;order_id:string;payment_type:"deposit"|"balance"|"other";amount:number;currency:"USD"|"CNY";status:"pending"|"submitted"|"received"|"overdue"|"cancelled"|"rejected";due_date:string|null;received_date:string|null;reference:string|null;customer_visible_note:string|null;payment_method?:string|null;proof_url?:string|null;review_note?:string|null;created_at:string};
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const money=(n:number,currency:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency,maximumFractionDigits:2}).format(Number(n||0));
export default function OrderPaymentManager({accessToken,orderId,userId,isAdmin=false}:{accessToken:string;orderId:string;userId:string;isAdmin?:boolean}){
 const [rows,setRows]=useState<Payment[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [draft,setDraft]=useState({payment_type:"deposit" as Payment["payment_type"],amount:"",currency:"USD" as Payment["currency"],due_date:"",reference:"",payment_method:"bank_transfer",proof_url:"",customer_visible_note:""});
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{const response=await fetch(API+"/rest/v1/crm_order_payments?select=*&order_id=eq."+encodeURIComponent(orderId)+"&order=due_date.asc,created_at.asc",{headers:{apikey:KEY,Authorization:"Bearer "+accessToken},cache:"no-store"});const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload)||"付款记录加载失败");setRows(payload||[]);}
  catch(e){setError(e instanceof Error?e.message:"付款记录加载失败");}
  finally{setBusy(false);}
 },[accessToken,orderId]);
 useEffect(()=>{void load();},[load]);
 async function save(e:FormEvent){
  e.preventDefault();if(Number(draft.amount)<=0){setError("付款金额必须大于零。");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch(API+"/rest/v1/crm_order_payments",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({...draft,status:"pending",order_id:orderId,amount:Number(draft.amount),due_date:draft.due_date||null,received_date:null,submitted_at:new Date().toISOString(),created_by:userId})});
   const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload)||"付款记录保存失败");
   setDraft({payment_type:"deposit",amount:"",currency:"USD",due_date:"",reference:"",payment_method:"bank_transfer",proof_url:"",customer_visible_note:""});
   setNotice("付款节点已登记，等待财务核对实际到账。登记不代表公司已确认收款。");await load();
  }catch(e){setError(e instanceof Error?e.message:"付款记录保存失败");}
  finally{setBusy(false);}
 }
 const input="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
 const statusLabel=(s:string)=>({pending:"待收款",submitted:"待审核",received:"财务已确认到账",overdue:"逾期",cancelled:"已取消",rejected:"申报已驳回"} as Record<string,string>)[s]||s;
 return <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">订单收款与付款节点</h3><p className="mt-1 text-xs text-slate-500">销售员仅登记客户付款信息；只有管理员财务审核后才能确认到账。内部参考号和凭证链接仅 CRM 可见。</p></div><button type="button" onClick={()=>void load()} disabled={busy} className="rounded border px-3 py-2 text-xs">刷新</button></div>
  {(error||notice)&&<p role="status" className={`mt-3 rounded-lg p-3 text-xs ${error?"bg-red-50 text-red-700":"bg-lime-50 text-slate-700"}`}>{error||notice}</p>}
  <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[820px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["类型","金额","状态","到期日","确认收款日","客户可见说明","凭证 / 备注"].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-slate-100"><td className="px-3 py-3">{row.payment_type==="deposit"?"首付款":row.payment_type==="balance"?"尾款":"其他"}</td><td className="px-3 py-3 font-bold">{money(row.amount,row.currency)}</td><td className="px-3 py-3">{statusLabel(row.status)}</td><td className="px-3 py-3">{row.due_date||"—"}</td><td className="px-3 py-3">{row.received_date||"—"}</td><td className="max-w-52 truncate px-3 py-3">{row.customer_visible_note||"—"}</td><td className="px-3 py-3">{row.proof_url?<a className="text-sky-700 underline" href={row.proof_url} target="_blank" rel="noreferrer">付款凭证</a>:row.reference||"—"}{row.review_note&&<div className="text-amber-700">{row.review_note}</div>}</td></tr>)}{!rows.length&&<tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">暂无付款记录</td></tr>}</tbody></table></div>
  <form onSubmit={save} className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
   <label className="text-xs font-semibold">付款类型<select value={draft.payment_type} onChange={e=>setDraft(v=>({...v,payment_type:e.target.value as Payment["payment_type"]}))} className={input}><option value="deposit">首付款 / Deposit</option><option value="balance">尾款 / Balance</option><option value="other">其他 / Other</option></select></label>
   <label className="text-xs font-semibold">应收金额<input required min="0.01" step="0.01" type="number" value={draft.amount} onChange={e=>setDraft(v=>({...v,amount:e.target.value}))} className={input}/></label>
   <label className="text-xs font-semibold">币种<select value={draft.currency} onChange={e=>setDraft(v=>({...v,currency:e.target.value as Payment["currency"]}))} className={input}><option>USD</option><option>CNY</option></select></label>
   <label className="text-xs font-semibold">计划收款日期<input type="date" value={draft.due_date} onChange={e=>setDraft(v=>({...v,due_date:e.target.value}))} className={input}/></label>
   <label className="text-xs font-semibold">付款方式<select value={draft.payment_method} onChange={e=>setDraft(v=>({...v,payment_method:e.target.value}))} className={input}><option value="bank_transfer">银行转账 / T/T</option><option value="lc">信用证 / L/C</option><option value="cash">现金 / Cash</option><option value="other">其他</option></select></label>
   <label className="text-xs font-semibold">付款凭证 URL<input value={draft.proof_url} onChange={e=>setDraft(v=>({...v,proof_url:e.target.value}))} placeholder="上传后填写凭证链接" className={input}/></label>
   <label className="text-xs font-semibold lg:col-span-2">内部流水号 / 付款参考号<input value={draft.reference} onChange={e=>setDraft(v=>({...v,reference:e.target.value}))} className={input}/></label>
   <label className="text-xs font-semibold lg:col-span-2">客户可见说明<input value={draft.customer_visible_note} onChange={e=>setDraft(v=>({...v,customer_visible_note:e.target.value}))} placeholder="例如: 30% deposit payment pending verification" className={input}/></label>
   <div className="flex items-end"><button disabled={busy} className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy?"处理中…":"登记付款节点"}</button></div>
  </form>
  <p className="mt-3 text-xs text-slate-500">{isAdmin?"财务确认入口位于左侧“订单财务管理”模块。":"销售员提交后不能自行更改到账状态；如信息有误，请联系管理员处理。"}</p>
 </section>;
}
