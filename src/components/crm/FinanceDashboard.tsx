"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type OrderRow = { id:string; order_no:string; owner_id:string; total_usd:number|null; total_cny:number|null; buyer_snapshot:{company_name?:string}|null };
type Installment = { id:string; order_id:string; payment_type:string; amount:number; currency:"USD"|"CNY"; status:string; due_date:string|null; received_date:string|null };
type FinanceUser = {user_id:string;full_name:string|null;username:string|null};
type PlanStage = {payment_type:"deposit"|"other"|"balance";stage_label:string;amount_percent:string;due_date:string};
type Receipt = { id:string; order_payment_id:string; amount:number; currency:"USD"|"CNY"; payment_method:string; bank_reference:string|null; remittance_reference:string|null; payer_name:string|null; payer_date:string|null; proof_url:string|null; status:"submitted"|"verified"|"rejected"; submitted_by:string; created_at:string; rejection_reason:string|null };
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const money=(v:number,c:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency:c,maximumFractionDigits:2}).format(Number(v||0));

export default function FinanceDashboard({accessToken,userId}:{accessToken:string;userId:string}){
 const [orders,setOrders]=useState<OrderRow[]>([]);
 const [installments,setInstallments]=useState<Installment[]>([]);
 const [receipts,setReceipts]=useState<Receipt[]>([]);
 const [batchReceipts,setBatchReceipts]=useState<Array<{id:string;status:string;currency:string}>>([]);
 const [batchAllocations,setBatchAllocations]=useState<Array<{batch_id:string;order_payment_id:string;allocated_amount:number}>>([]);
 const [users,setUsers]=useState<FinanceUser[]>([]);
 const [planOrderId,setPlanOrderId]=useState("");
 const [planCurrency,setPlanCurrency]=useState<"USD"|"CNY">("USD");
 const [planStages,setPlanStages]=useState<PlanStage[]>([{payment_type:"deposit",stage_label:"Deposit / 首付款",amount_percent:"30",due_date:""},{payment_type:"other",stage_label:"Production / 生产款",amount_percent:"40",due_date:""},{payment_type:"balance",stage_label:"Balance / 尾款",amount_percent:"30",due_date:""}]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [filter,setFilter]=useState("all");
 const headers=useMemo(()=>({apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"}),[accessToken]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [o,p,r,b,a]=await Promise.all([
    fetch(API+"/rest/v1/crm_orders?select=id,order_no,owner_id,total_usd,total_cny,buyer_snapshot&order=created_at.desc",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_order_payments?select=*&order=due_date.asc",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_finance_receipts?select=*&order=created_at.desc",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_finance_receipt_batches?select=id,status,currency",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_finance_receipt_allocations?select=batch_id,order_payment_id,allocated_amount",{headers,cache:"no-store"})
   ]);
   const u=await fetch(API+"/rest/v1/crm_finance_sales_directory?select=user_id,full_name,username",{headers,cache:"no-store"});
   const [oj,pj,rj,bj,aj,uj]=await Promise.all([o.json(),p.json(),r.json(),b.json(),a.json(),u.json()]);
   const failedRequest = [
    { name: "订单", response: o, payload: oj },
    { name: "应收节点", response: p, payload: pj },
    { name: "旧版到账记录", response: r, payload: rj },
    { name: "汇款主记录", response: b, payload: bj },
    { name: "汇款分配明细", response: a, payload: aj },
    { name: "销售人员目录", response: u, payload: uj }
   ].find(item => !item.response.ok);
   if(failedRequest)throw new Error("财务数据读取失败（"+failedRequest.name+"，HTTP "+failedRequest.response.status+"）："+JSON.stringify(failedRequest.payload));
   setOrders(oj||[]);setInstallments(pj||[]);setReceipts(rj||[]);setBatchReceipts(bj||[]);setBatchAllocations(aj||[]);setUsers(uj||[]);
  }catch(e){setError(e instanceof Error?e.message:"财务数据读取失败");}
  finally{setLoading(false);}
 },[headers]);
 useEffect(()=>{void load();},[load]);
 const verified=useMemo(()=>receipts.filter(x=>x.status==="verified"),[receipts]);
 const verifiedBatchIds=useMemo(()=>new Set(batchReceipts.filter(x=>x.status==="verified").map(x=>x.id)),[batchReceipts]);
 const verifiedAllocations=useMemo(()=>batchAllocations.filter(x=>verifiedBatchIds.has(x.batch_id)),[batchAllocations,verifiedBatchIds]);
 const receivedForPayment=(id:string,currency:string)=>verified.filter(x=>x.order_payment_id===id&&x.currency===currency).reduce((n,x)=>n+Number(x.amount||0),0)+verifiedAllocations.filter(a=>a.order_payment_id===id).reduce((n,a)=>n+Number(a.allocated_amount||0),0);
 const submitted=useMemo(()=>receipts.filter(x=>x.status==="submitted"),[receipts]);
 const totals=(currency:"USD"|"CNY")=>{
  const due=installments.filter(x=>x.currency===currency&&x.status!=="cancelled").reduce((s,x)=>s+Number(x.amount||0),0);
  const received=verified.filter(x=>x.currency===currency).reduce((s,x)=>s+Number(x.amount||0),0)+verifiedAllocations.filter(a=>installments.find(p=>p.id===a.order_payment_id)?.currency===currency).reduce((s,a)=>s+Number(a.allocated_amount||0),0);
  const overdue=installments.filter(x=>x.currency===currency&&x.status!=="received"&&x.status!=="cancelled"&&x.due_date&&x.due_date<new Date().toISOString().slice(0,10)).reduce((s,x)=>s+Math.max(0,Number(x.amount||0)-receivedForPayment(x.id,currency)),0);
  return {due,received,open:Math.max(0,due-received),overdue};
 };
 async function createPaymentPlan(e:React.FormEvent){
  e.preventDefault();setError("");setNotice("");
  if(!planOrderId){setError("请先选择订单。");return;}
  const percentTotal=planStages.reduce((n,x)=>n+Number(x.amount_percent||0),0);
  if(planStages.length<2||planStages.some(x=>!x.stage_label.trim()||!x.due_date||!Number.isFinite(Number(x.amount_percent))||Number(x.amount_percent)<=0)||Math.abs(percentTotal-100)>0.01){setError("付款节点必须填写名称、到期日和正数比例，所有比例合计必须为 100%。");return;}
  setLoading(true);
  try{
   const response=await fetch(API+"/rest/v1/rpc/crm_finance_create_payment_plan",{method:"POST",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({p_order_id:planOrderId,p_currency:planCurrency,p_installments:planStages.map(x=>({...x,amount_percent:Number(x.amount_percent)}))})});
   const payload=await response.json();if(!response.ok)throw new Error(typeof payload==="string"?payload:payload.message||payload.details||JSON.stringify(payload));
   setNotice("合同付款计划已一次性创建，共 "+String(payload)+" 个付款节点。");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"付款计划创建失败");}
  finally{setLoading(false);}
 }
 async function openProof(row:Receipt){
  if(!row.proof_url)return;
  try{
   const response=await fetch(API+"/storage/v1/object/sign/crm-finance-proofs/"+row.proof_url.split("/").map(encodeURIComponent).join("/"),{method:"POST",headers,body:JSON.stringify({expiresIn:300})});
   const payload=await response.json();if(!response.ok)throw new Error(JSON.stringify(payload));
   const signed=payload.signedURL||payload.signedUrl;if(!signed)throw new Error("未取得凭证临时访问地址");
   const link=document.createElement("a");link.href=signed.startsWith("http")?signed:API+"/storage/v1"+signed;link.target="_blank";link.rel="noopener noreferrer";link.click();
  }catch(e){setError(e instanceof Error?e.message:"凭证打开失败");}
 }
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
 const depositTotals=(currency:"USD"|"CNY")=>{const rows=installments.filter(x=>x.payment_type==="deposit"&&x.currency===currency&&x.status!=="cancelled");const due=rows.reduce((n,x)=>n+Number(x.amount||0),0);const received=rows.reduce((n,x)=>n+receivedForPayment(x.id,currency),0);const overdue=rows.filter(x=>x.status!=="received"&&x.due_date&&x.due_date<new Date().toISOString().slice(0,10)).reduce((n,x)=>n+Math.max(0,Number(x.amount||0)-receivedForPayment(x.id,currency)),0);return {open:Math.max(0,due-received),overdue};};
 const depUsd=depositTotals("USD"),depCny=depositTotals("CNY");
 const visible=receipts.filter(x=>filter==="all"||x.status===filter);
 const salesRows=useMemo(()=>{
  const names=new Map(users.map(u=>[u.user_id,u.full_name||u.username||u.user_id]));
  const rows=new Map<string,{owner_id:string;name:string;usd_due:number;usd_received:number;usd_overdue:number;cny_due:number;cny_received:number;cny_overdue:number;overdue_count:number}>();
  const today=new Date().toISOString().slice(0,10);
  for(const order of orders){const owner=order.owner_id||"unassigned";if(!rows.has(owner))rows.set(owner,{owner_id:owner,name:names.get(owner)||"未分配",usd_due:0,usd_received:0,usd_overdue:0,cny_due:0,cny_received:0,cny_overdue:0,overdue_count:0});}
  const receivedByPayment=new Map<string,number>();
  for(const receipt of verified)receivedByPayment.set(receipt.order_payment_id,(receivedByPayment.get(receipt.order_payment_id)||0)+Number(receipt.amount||0));
  for(const allocation of verifiedAllocations)receivedByPayment.set(allocation.order_payment_id,(receivedByPayment.get(allocation.order_payment_id)||0)+Number(allocation.allocated_amount||0));
  for(const p of installments){const order=orders.find(o=>o.id===p.order_id);if(!order)continue;const row=rows.get(order.owner_id||"unassigned");if(!row)continue;const received=Math.min(Number(p.amount||0),receivedByPayment.get(p.id)||0);const outstanding=Math.max(0,Number(p.amount||0)-received);if(p.currency==="USD"){row.usd_due+=Number(p.amount||0);row.usd_received+=received;if(outstanding>0&&p.status!=="cancelled"&&p.due_date&&p.due_date<today)row.usd_overdue+=outstanding;}else{row.cny_due+=Number(p.amount||0);row.cny_received+=received;if(outstanding>0&&p.status!=="cancelled"&&p.due_date&&p.due_date<today)row.cny_overdue+=outstanding;}if(outstanding>0&&p.status!=="cancelled"&&p.due_date&&p.due_date<today)row.overdue_count++;}
  return [...rows.values()].sort((a,b)=>(b.usd_overdue+b.cny_overdue)-(a.usd_overdue+a.cny_overdue));
 },[users,orders,installments,verified,verifiedAllocations]);
 const upcoming=installments.filter(p=>p.status!=="received"&&p.status!=="cancelled"&&p.due_date&&p.due_date>=new Date().toISOString().slice(0,10)&&p.due_date<=new Date(Date.now()+7*86400000).toISOString().slice(0,10));
 function exportFinanceCsv(){
  const data=[["Order No","Sales Owner","Payment Type","Currency","Receivable Amount","Verified Received","Outstanding","Due Date","Status","Overdue Days"]];
  const today=new Date().toISOString().slice(0,10);
  for(const p of installments){const order=orders.find(o=>o.id===p.order_id);const received=Math.min(Number(p.amount||0),verified.filter(x=>x.order_payment_id===p.id&&x.currency===p.currency).reduce((n,x)=>n+Number(x.amount||0),0));const due=p.due_date||"";const overdue=p.status!=="received"&&due&&due<today?Math.floor((Date.parse(today)-Date.parse(due))/86400000):0;const owner=users.find(u=>u.user_id===order?.owner_id);data.push([order?.order_no||"",owner?.full_name||owner?.username||"",p.payment_type,p.currency,String(p.amount),String(received),String(Math.max(0,Number(p.amount)-received)),due,p.status,String(overdue)]);}
  const csv="\uFEFF"+data.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="YOUJIU_Finance_Receivables_"+today+".csv";a.click();URL.revokeObjectURL(url);
 }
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
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">销售员应收责任与账龄</h3><p className="mt-1 text-xs text-slate-500">按订单负责人汇总；USD / CNY 分开统计。未审核到账不计入实收。</p></div><button onClick={exportFinanceCsv} disabled={!installments.length} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">导出 Excel 可打开的 CSV</button></div>
   <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["销售负责人","USD 应收","USD 实收","USD 逾期","CNY 应收","CNY 实收","CNY 逾期","逾期节点"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{salesRows.map(row=><tr key={row.owner_id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{row.name}</td><td className="px-3 py-3">{money(row.usd_due,"USD")}</td><td className="px-3 py-3">{money(row.usd_received,"USD")}</td><td className="px-3 py-3 text-red-700">{money(row.usd_overdue,"USD")}</td><td className="px-3 py-3">{money(row.cny_due,"CNY")}</td><td className="px-3 py-3">{money(row.cny_received,"CNY")}</td><td className="px-3 py-3 text-red-700">{money(row.cny_overdue,"CNY")}</td><td className="px-3 py-3">{row.overdue_count}</td></tr>)}{!salesRows.length&&<tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">暂无销售应收数据</td></tr>}</tbody></table></div>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div><h3 className="font-bold">合同付款计划生成</h3><p className="mt-1 text-xs text-slate-500">根据已签合同 / PI 的实际付款条款填写各节点比例和到期日。系统不默认所有订单采用相同比例；只有财务或管理员可以创建。</p></div>
   <form onSubmit={createPaymentPlan} className="mt-4 space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="text-xs font-semibold">选择订单<select required value={planOrderId} onChange={e=>setPlanOrderId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">请选择订单</option>{orders.map(o=><option key={o.id} value={o.id}>{o.order_no} · {o.buyer_snapshot?.company_name||"客户"} · USD {Number(o.total_usd||0).toLocaleString("en-US")}</option>)}</select></label>
     <label className="text-xs font-semibold">合同结算币种<select value={planCurrency} onChange={e=>setPlanCurrency(e.target.value as "USD"|"CNY")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="USD">USD</option><option value="CNY">CNY</option></select></label>
    </div>
    {planOrderId&&<p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">订单金额：{money(Number(orders.find(o=>o.id===planOrderId)?.[planCurrency==="USD"?"total_usd":"total_cny"]||0),planCurrency)}。付款节点金额将按比例自动计算，最后一个节点自动调整分币误差，确保合计与订单金额一致。</p>}
    <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["付款节点名称","财务类型","比例 %","合同约定到期日"].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead><tbody>{planStages.map((stage,i)=><tr key={i} className="border-t border-slate-100"><td className="px-2 py-2"><input value={stage.stage_label} onChange={e=>setPlanStages(rows=>rows.map((x,j)=>j===i?{...x,stage_label:e.target.value}:x))} className="w-full rounded border px-2 py-2 text-sm"/></td><td className="px-2 py-2"><select value={stage.payment_type} onChange={e=>setPlanStages(rows=>rows.map((x,j)=>j===i?{...x,payment_type:e.target.value as PlanStage["payment_type"]}:x))} className="w-full rounded border px-2 py-2 text-sm"><option value="deposit">首付款 / Deposit</option><option value="other">生产或中期款 / Other</option><option value="balance">尾款 / Balance</option></select></td><td className="px-2 py-2"><input type="number" min="0.01" max="100" step="0.01" value={stage.amount_percent} onChange={e=>setPlanStages(rows=>rows.map((x,j)=>j===i?{...x,amount_percent:e.target.value}:x))} className="w-28 rounded border px-2 py-2 text-sm"/></td><td className="px-2 py-2"><input required type="date" value={stage.due_date} onChange={e=>setPlanStages(rows=>rows.map((x,j)=>j===i?{...x,due_date:e.target.value}:x))} className="rounded border px-2 py-2 text-sm"/></td></tr>)}</tbody></table></div>
    <div className="flex flex-wrap items-center justify-between gap-3"><div className={"text-sm font-bold "+(Math.abs(planStages.reduce((n,x)=>n+Number(x.amount_percent||0),0)-100)>0.01?"text-red-700":"text-emerald-700")}>比例合计：{planStages.reduce((n,x)=>n+Number(x.amount_percent||0),0).toFixed(2)}%</div><button disabled={loading||!planOrderId||Math.abs(planStages.reduce((n,x)=>n+Number(x.amount_percent||0),0)-100)>0.01} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">{loading?"正在创建…":"按合同生成付款计划"}</button></div>
   </form>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="font-bold">未来 7 天到期提醒</h3><p className="mt-1 text-xs text-slate-500">按到期日期提示待收节点；当前为 CRM 内提醒，自动邮件提醒后续单独接入。</p><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单","付款节点","金额","到期日","状态"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{upcoming.map(p=><tr key={p.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{orders.find(o=>o.id===p.order_id)?.order_no||"—"}</td><td className="px-3 py-3">{p.payment_type}</td><td className="px-3 py-3">{money(p.amount,p.currency)}</td><td className="px-3 py-3 text-amber-700">{p.due_date}</td><td className="px-3 py-3">待收款</td></tr>)}{!upcoming.length&&<tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">未来 7 天没有到期付款节点</td></tr>}</tbody></table></div></section>
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">客户到账申报与审核</h3><p className="mt-1 text-xs text-slate-500">只有财务或管理员可以确认到账；销售提交的汇款信息不会直接计入实收。</p></div><select value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border px-3 py-2 text-sm"><option value="all">全部状态</option><option value="submitted">待审核</option><option value="verified">已确认</option><option value="rejected">已退回</option></select></div>
   <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单","付款节点","申报金额","付款人 / 日期","银行参考号","状态","审核操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>
    {visible.map(r=>{const p=installmentMap.get(r.order_payment_id);const o=p?orderMap.get(p.order_id):undefined;return <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{o?.order_no||"—"}<div className="text-xs text-slate-400">{o?.buyer_snapshot?.company_name||""}</div></td><td className="px-3 py-3">{p?.payment_type||"—"}</td><td className="px-3 py-3 font-bold">{money(r.amount,r.currency)}</td><td className="px-3 py-3">{r.payer_name||"—"}<div className="text-xs text-slate-400">{r.payer_date||"—"}</div></td><td className="px-3 py-3">{r.bank_reference||r.remittance_reference||"—"}{r.proof_url&&<button type="button" onClick={()=>void openProof(r)} className="ml-2 font-semibold text-sky-700">查看水单</button>}</td><td className="px-3 py-3">{r.status==="submitted"?"待审核":r.status==="verified"?"已确认":"已退回"}</td><td className="px-3 py-3">{r.status==="submitted"?<div className="flex gap-3"><button disabled={loading} onClick={()=>void review(r,"verified")} className="font-bold text-emerald-700">确认到账</button><button disabled={loading} onClick={()=>void review(r,"rejected")} className="font-bold text-red-700">退回</button></div>:"—"}</td></tr>})}
    {!visible.length&&<tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">暂无到账申报记录。</td></tr>}
   </tbody></table></div>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="font-bold">逾期应收节点</h3><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单","付款类型","应收金额","到期日","当前状态"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{installments.filter(p=>p.status!=="received"&&p.status!=="cancelled"&&p.due_date&&p.due_date<new Date().toISOString().slice(0,10)).map(p=><tr key={p.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{orderMap.get(p.order_id)?.order_no||"—"}</td><td className="px-3 py-3">{p.payment_type}</td><td className="px-3 py-3">{money(p.amount,p.currency)}</td><td className="px-3 py-3">{p.due_date}</td><td className="px-3 py-3 text-red-700">逾期未结清</td></tr>)}{!installments.some(p=>p.status!=="received"&&p.status!=="cancelled"&&p.due_date&&p.due_date<new Date().toISOString().slice(0,10))&&<tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">暂无逾期节点</td></tr>}</tbody></table></div></section>
 </div>;
}
