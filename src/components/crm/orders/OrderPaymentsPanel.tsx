"use client";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useCRMAuth } from "../auth/CRMAuthProvider";

type Payment = {
  id:string; order_id:string; stage:"deposit"|"balance"|"other"; currency:"USD"|"CNY";
  amount:number; payment_method:string; payment_reference:string|null; payment_date:string;
  proof_url:string|null; status:"pending"|"received"|"rejected"|"reversed"; notes:string|null;
  verification_note:string|null; created_at:string; verified_at:string|null;
};
type Plan={id:string;order_id:string;stage:"deposit"|"balance"|"other";currency:"USD"|"CNY";percentage:number;planned_amount:number;due_date:string|null;notes:string|null};
type PaymentEvent={id:string;payment_id:string;event_type:"submitted"|"received"|"rejected"|"reversed";previous_status:string|null;new_status:string;note:string|null;created_at:string};
type Props={orderId:string;totalUsd:number;totalCny:number;paymentTerms:string};
const field="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900";
const btn="rounded-xl bg-[#A3E635] px-3 py-2 text-sm font-bold text-[#07111F]";
const secondary="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700";
const stageLabel:Record<string,string>={deposit:"定金",balance:"尾款",other:"其他款项"};
const statusLabel:Record<string,string>={pending:"待审核",received:"已确认收款",rejected:"未通过",reversed:"已冲销"};
const methodLabel:Record<string,string>={tt:"T/T 电汇",lc:"L/C 信用证",bank_transfer:"银行转账",cash:"现金",other:"其他"};
const eventLabel:Record<string,string>={submitted:"提交付款凭证",received:"管理员确认收款",rejected:"管理员驳回付款",reversed:"管理员冲销收款"};
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
export default function OrderPaymentsPanel({orderId,totalUsd,totalCny,paymentTerms}:Props){
 const {profile,req}=useCRMAuth();
 const [rows,setRows]=useState<Payment[]>([]);
 const [plans,setPlans]=useState<Plan[]>([]);
 const [events,setEvents]=useState<PaymentEvent[]>([]);
 const [planStage,setPlanStage]=useState<Plan["stage"]>("deposit");
 const [planCurrency,setPlanCurrency]=useState<Plan["currency"]>(totalUsd>0?"USD":"CNY");
 const [planPercentage,setPlanPercentage]=useState("30");
 const [planDueDate,setPlanDueDate]=useState("");
 const [planNotes,setPlanNotes]=useState("");
 const [stage,setStage]=useState<Payment["stage"]>("deposit");
 const [currency,setCurrency]=useState<Payment["currency"]>("USD");
 const [amount,setAmount]=useState("");
 const [method,setMethod]=useState("tt");
 const [paymentDate,setPaymentDate]=useState(localDate());
 const [reference,setReference]=useState("");
 const [proofUrl,setProofUrl]=useState("");
 const [notes,setNotes]=useState("");
 const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  const [paymentRows,planRows,eventRows]=await Promise.all([
   req<Payment[]>("crm_order_payments?select=id,order_id,stage,currency,amount,payment_method,payment_reference,payment_date,proof_url,status,notes,verification_note,created_at,verified_at&order_id=eq."+encodeURIComponent(orderId)+"&order=created_at.desc&limit=500"),
   req<Plan[]>("crm_order_payment_plan?select=id,order_id,stage,currency,percentage,planned_amount,due_date,notes&order_id=eq."+encodeURIComponent(orderId)+"&order=currency.asc,due_date.asc"),
   req<PaymentEvent[]>("crm_order_payment_events?select=id,payment_id,event_type,previous_status,new_status,note,created_at&order_id=eq."+encodeURIComponent(orderId)+"&order=created_at.desc&limit=1000")
  ]);
  setRows(paymentRows);setPlans(planRows);setEvents(eventRows);
 },[orderId,req]);
 useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:"付款记录加载失败。"));},[load]);
 const totals=useMemo(()=>{
  const calc=(c:"USD"|"CNY")=>rows.filter(x=>x.currency===c&&x.status==="received").reduce((s,x)=>s+Number(x.amount||0),0);
  const pending=(c:"USD"|"CNY")=>rows.filter(x=>x.currency===c&&x.status==="pending").reduce((s,x)=>s+Number(x.amount||0),0);
  const usd=calc("USD"),cny=calc("CNY");
  return {usd,cny,pendingUsd:pending("USD"),pendingCny:pending("CNY"),outUsd:Math.max(0,totalUsd-usd),outCny:Math.max(0,totalCny-cny)};
 },[rows,totalUsd,totalCny]);
 async function savePlan(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   await req<number>("rpc/crm_upsert_order_payment_plan",{method:"POST",body:JSON.stringify({p_order_id:orderId,p_plan:[{
    stage:planStage,currency:planCurrency,percentage:Number(planPercentage),due_date:planDueDate||null,notes:planNotes||null
   }]})});
   await load();setNotice("付款计划已保存。计划金额根据订单对应币种总额自动计算。");
  }catch(e){setError(e instanceof Error?e.message:"付款计划保存失败。");}finally{setBusy(false);}
 }
 async function add(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   const id=await req<string>("rpc/crm_record_order_payment",{method:"POST",body:JSON.stringify({
    p_order_id:orderId,p_stage:stage,p_currency:currency,p_amount:Number(amount),p_payment_method:method,
    p_payment_date:paymentDate,p_payment_reference:reference||null,p_proof_url:proofUrl||null,p_notes:notes||null
   })});
   if(!id)throw new Error("付款记录未返回编号，请刷新检查。");
   setAmount("");setReference("");setProofUrl("");setNotes("");
   await load();setNotice("付款凭证已登记，当前状态为待管理员审核。");
  }catch(e){setError(e instanceof Error?e.message:"付款记录登记失败。");}finally{setBusy(false);}
 }
 async function review(paymentId:string,decision:"received"|"rejected"|"reversed"){
  setBusy(true);setError("");setNotice("");
  try{
   await req<string>("rpc/crm_review_order_payment",{method:"POST",body:JSON.stringify({
    p_payment_id:paymentId,p_decision:decision,p_verification_note:reviewNotes[paymentId]||null
   })});
   await load();setNotice(decision==="received"?"已确认收款，已计入已收金额。":decision==="reversed"?"已冲销该笔收款。":"已将该笔付款标记为未通过。");
  }catch(e){setError(e instanceof Error?e.message:"付款审核失败。");}finally{setBusy(false);}
 }
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
  <div><h3 className="text-lg font-bold">收款与付款凭证</h3><p className="mt-1 text-sm text-slate-500">登记定金、尾款及其他款项。销售提交后进入待审核；只有管理员确认后才计入已收金额。</p></div>
  {(error||notice)&&<p className={error?"text-sm text-red-600":"text-sm text-emerald-700"}>{error||notice}</p>}
  {/(before shipment|prior to shipment|balance before shipping|before dispatch|发货前|装运前|出货前)/i.test(paymentTerms)&&((totals.outUsd>0.005)||(totals.outCny>0.005))&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><b>发货收款条件未满足：</b>订单付款条款要求发货前付清。当前仍有 USD {totals.outUsd.toFixed(2)} / CNY {totals.outCny.toFixed(2)} 未确认到账。系统将阻止将订单状态改为“已发货”，直至管理员确认全部应收款。</div>}
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
   {[
    ["USD 已收",totals.usd,"USD"],["USD 待审核",totals.pendingUsd,"USD"],["USD 未收余额",totals.outUsd,"USD"],
    ["CNY 已收",totals.cny,"CNY"],["CNY 待审核",totals.pendingCny,"CNY"],["CNY 未收余额",totals.outCny,"CNY"]
   ].map(([label,value,c])=><div key={String(label)} className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-lg font-bold">{Number(value).toLocaleString("en-US",{style:"currency",currency:String(c)})}</p></div>)}
  </div>
  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
   <div><h4 className="font-bold">定金与尾款计划</h4><p className="mt-1 text-xs text-slate-500">按币种和款项阶段设定比例及到期日。计划金额由系统按订单总额计算；同一阶段已有确认收款后，不允许修改该阶段计划。</p></div>
   <form onSubmit={savePlan} className="grid gap-3 md:grid-cols-3">
    <label className="text-sm font-semibold">款项阶段<select className={field} value={planStage} onChange={e=>setPlanStage(e.target.value as Plan["stage"])}><option value="deposit">定金</option><option value="balance">尾款</option><option value="other">其他款项</option></select></label>
    <label className="text-sm font-semibold">币种<select className={field} value={planCurrency} onChange={e=>setPlanCurrency(e.target.value as Plan["currency"])}><option value="USD">USD</option><option value="CNY">CNY</option></select></label>
    <label className="text-sm font-semibold">订单金额比例 (%)<input className={field} type="number" min="0.01" max="100" step="0.01" required value={planPercentage} onChange={e=>setPlanPercentage(e.target.value)}/></label>
    <label className="text-sm font-semibold">付款到期日<input className={field} type="date" value={planDueDate} onChange={e=>setPlanDueDate(e.target.value)}/></label>
    <label className="text-sm font-semibold md:col-span-2">计划备注<input className={field} value={planNotes} onChange={e=>setPlanNotes(e.target.value)} placeholder="例如：合同生效后7日内支付30%定金"/></label>
    <div className="md:col-span-3"><button className={btn} disabled={busy}>保存 / 更新此阶段计划</button></div>
   </form>
   <div className="space-y-2">
    {plans.map(plan=>{
     const paid=rows.filter(x=>x.currency===plan.currency&&x.stage===plan.stage&&x.status==="received").reduce((sum,x)=>sum+Number(x.amount||0),0);
     const pending=rows.filter(x=>x.currency===plan.currency&&x.stage===plan.stage&&x.status==="pending").reduce((sum,x)=>sum+Number(x.amount||0),0);
     const remaining=Math.max(0,Number(plan.planned_amount)-paid);
     return <div key={plan.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
      <div><b>{stageLabel[plan.stage]} · {plan.currency}</b><p className="text-xs text-slate-500">{plan.percentage}% · 到期日：{plan.due_date||"未设置"}{plan.notes?" · "+plan.notes:""}</p></div>
      <div className="text-right"><b>{Number(plan.planned_amount).toLocaleString("en-US",{style:"currency",currency:plan.currency})}</b><p className="text-xs text-slate-500">已确认 {paid.toFixed(2)} · 待审核 {pending.toFixed(2)} · 计划未收 {remaining.toFixed(2)}</p></div>
     </div>;
    })}
    {!plans.length&&<p className="text-sm text-slate-500">尚未设置付款计划。</p>}
   </div>
  </div>
  <form onSubmit={add} className="rounded-xl bg-slate-50 p-4 space-y-3">
   <h4 className="font-bold">登记一笔付款</h4>
   <div className="grid gap-3 md:grid-cols-3">
    <label className="text-sm font-semibold">款项类型<select className={field} value={stage} onChange={e=>setStage(e.target.value as Payment["stage"])}><option value="deposit">定金</option><option value="balance">尾款</option><option value="other">其他款项</option></select></label>
    <label className="text-sm font-semibold">币种<select className={field} value={currency} onChange={e=>setCurrency(e.target.value as Payment["currency"])}><option value="USD">USD</option><option value="CNY">CNY</option></select></label>
    <label className="text-sm font-semibold">金额<input className={field} type="number" min="0.01" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="输入实际付款金额"/></label>
    <label className="text-sm font-semibold">付款方式<select className={field} value={method} onChange={e=>setMethod(e.target.value)}><option value="tt">T/T 电汇</option><option value="lc">L/C 信用证</option><option value="bank_transfer">银行转账</option><option value="cash">现金</option><option value="other">其他</option></select></label>
    <label className="text-sm font-semibold">付款日期<input className={field} type="date" required value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label>
    <label className="text-sm font-semibold">银行流水/交易编号<input className={field} value={reference} onChange={e=>setReference(e.target.value)} placeholder="可选"/></label>
   </div>
   <label className="block text-sm font-semibold">付款凭证 HTTPS 链接<input className={field} type="url" value={proofUrl} onChange={e=>setProofUrl(e.target.value)} placeholder="粘贴 Cloudflare R2 凭证文件链接"/></label>
   <label className="block text-sm font-semibold">备注<textarea className={field} rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="例如：30% 定金，银行到账日期等"/></label>
   <button className={btn} disabled={busy||!amount}>提交付款记录（待审核）</button>
  </form>
  <div className="space-y-3"><h4 className="font-bold">付款记录（{rows.length}）</h4>
   {rows.map(x=><div key={x.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{stageLabel[x.stage]} · {x.currency} {Number(x.amount).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</p><p className="mt-1 text-xs text-slate-500">{x.payment_date} · {methodLabel[x.payment_method]||x.payment_method} · {x.payment_reference||"无交易编号"}</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(x.status==="received"?"bg-emerald-100 text-emerald-800":x.status==="pending"?"bg-amber-100 text-amber-800":"bg-slate-100 text-slate-600")}>{statusLabel[x.status]}</span></div>
    {x.notes&&<p className="text-sm text-slate-600">{x.notes}</p>}
    {x.proof_url&&<a className="text-sm font-semibold text-blue-700 underline" href={x.proof_url} target="_blank" rel="noreferrer">查看付款凭证</a>}
    {x.verification_note&&<p className="text-xs text-slate-500">审核备注：{x.verification_note}</p>}
    {events.filter(event=>event.payment_id===x.id).length>0&&<div className="rounded-lg bg-slate-50 p-3"><p className="mb-2 text-xs font-bold text-slate-600">不可覆盖的付款审核历史</p>{events.filter(event=>event.payment_id===x.id).map(event=><div key={event.id} className="flex flex-wrap justify-between gap-2 border-t border-slate-200 py-2 text-xs"><div><b>{eventLabel[event.event_type]||event.event_type}</b>{event.note&&<p className="mt-1 text-slate-500">{event.note}</p>}</div><span className="text-slate-400">{new Date(event.created_at).toLocaleString()}</span></div>)}</div>}
    {profile?.role==="admin"&&(x.status==="pending"||x.status==="received")&&<div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3"><input className={field+" min-w-[220px] flex-1"} value={reviewNotes[x.id]||""} onChange={e=>setReviewNotes(v=>({...v,[x.id]:e.target.value}))} placeholder={x.status==="received"?"冲销时必须填写原因":"审核备注（驳回时建议填写）"}/>{x.status==="pending"?<><button className={btn} disabled={busy} onClick={()=>void review(x.id,"received")}>确认收款</button><button className={secondary} disabled={busy} onClick={()=>void review(x.id,"rejected")}>驳回</button></>:<button className={secondary} disabled={busy||!reviewNotes[x.id]?.trim()} onClick={()=>void review(x.id,"reversed")}>冲销收款</button>}</div>}
   </div>)}
   {!rows.length&&<p className="text-sm text-slate-500">暂无付款记录。</p>}
  </div>
 </section>;
}
