"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type PortalData = {
  forcePasswordChange:boolean;
  order:{id:string;order_no:string;commercial_invoice_no:string;status:string;total_usd:number;total_cny:number;order_date:string;expected_delivery_date:string|null;actual_delivery_date:string|null;delivery_progress:string|null;payment_terms:string|null;incoterm:string|null;loading_port:string|null;destination_port:string|null};
  customer:{company_name:string;contact_name:string};
  updates:Array<{id:string;status:string|null;progress_description:string;expected_delivery_date:string|null;actual_delivery_date:string|null;created_at:string}>;
  items:Array<{id:string;model_code:string|null;product_name:string;description:string|null;quantity:number;price_basis:string;image_url:string|null}>;
  payments:Array<{id:string;payment_type:string;amount:number;currency:string;status:string;due_date:string|null;received_date:string|null;customer_visible_note:string|null}>;
  shipping:Array<{carrier:string|null;vessel:string|null;voyage:string|null;container_no:string|null;bill_of_lading_no:string|null;tracking_no:string|null;etd:string|null;eta:string|null}>;
  recommendedProducts:Array<{id:string;slug:string;name:string;model_code:string|null;category:string;image:string|null;hero_image:string|null;short_description:string|null}>;
};

const statusLabel:Record<string,string>={quoted:"Quoted",ordered:"Order confirmed",production:"In production",shipped:"Shipped",completed:"Completed",cancelled:"Cancelled",pending:"Pending",received:"Received",overdue:"Overdue",deposit:"Deposit",balance:"Balance",other:"Other payment"};
const fmtDate=(value:string|null|undefined)=>value?new Date(value+"T00:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"—";
const fmtMoney=(value:number,currency:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value||0));

export default function TrackOrderClient({resetToken}:{resetToken:string}) {
  const [mode,setMode]=useState<"login"|"request"|"reset"|"portal"|"change">("login");
  const [invoiceNo,setInvoiceNo]=useState("");
  const [password,setPassword]=useState("");
  const [email,setEmail]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [data,setData]=useState<PortalData|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [forceChange,setForceChange]=useState(false);

  async function loadPortal(){
    const response=await fetch("/api/track-order/session",{cache:"no-store"});
    const payload=await response.json();
    if(!response.ok||!payload.success)throw new Error(payload.error||"Please sign in to continue.");
    setData(payload as PortalData);setForceChange(Boolean(payload.forcePasswordChange));
    setMode(payload.forcePasswordChange?"change":"portal");
  }
  useEffect(()=>{
    if(resetToken){setMode("reset");return;}
    void loadPortal().catch(()=>setMode("login"));
  },[resetToken]);

  async function submitLogin(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/track-order/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({invoiceNo,password})});
      const payload=await response.json();
      if(!response.ok||!payload.success)throw new Error(payload.error||"Unable to sign in.");
      await loadPortal();
      setPassword("");
    }catch(e){setError(e instanceof Error?e.message:"Unable to sign in.");}
    finally{setBusy(false);}
  }
  async function submitResetRequest(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/track-order/reset-request",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({invoiceNo,email})});
      const payload=await response.json();
      if(!response.ok||!payload.success)throw new Error(payload.error||"Unable to submit the request.");
      setNotice(payload.message||"If the details match our records, a reset link will be sent.");
    }catch(e){setError(e instanceof Error?e.message:"Unable to submit the request.");}
    finally{setBusy(false);}
  }
  async function submitNewPassword(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    if(newPassword.length<10||newPassword!==confirmPassword){setBusy(false);setError(newPassword.length<10?"Password must contain at least 10 characters.":"The passwords do not match.");return;}
    try{
      const url=resetToken?"/api/track-order/reset-confirm":"/api/track-order/change-password";
      const body=resetToken?{token:resetToken,password:newPassword}:{password:newPassword};
      const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const payload=await response.json();
      if(!response.ok||!payload.success)throw new Error(payload.error||"Unable to update password.");
      setNotice(payload.message||"Password updated.");
      setNewPassword("");setConfirmPassword("");
      if(resetToken){setMode("login");setInvoiceNo("");setPassword("");}
      else{setForceChange(false);await loadPortal();}
    }catch(e){setError(e instanceof Error?e.message:"Unable to update password.");}
    finally{setBusy(false);}
  }
  async function signOut(){
    await fetch("/api/track-order/session",{method:"DELETE"});
    setData(null);setMode("login");setPassword("");setNotice("You have signed out.");setError("");
  }

  const paymentSummary=useMemo(()=>{
    const currencies=[...new Set((data?.payments||[]).map(p=>p.currency))];
    return currencies.map(currency=>{
      const rows=(data?.payments||[]).filter(p=>p.currency===currency);
      return {currency,received:rows.filter(p=>p.status==="received").reduce((sum,p)=>sum+Number(p.amount),0),pending:rows.filter(p=>["pending","overdue"].includes(p.status)).reduce((sum,p)=>sum+Number(p.amount),0)};
    });
  },[data?.payments]);

  const input="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-100";
  const button="inline-flex items-center justify-center rounded-lg bg-[#A3E635] px-5 py-3 text-sm font-bold text-[#07111F] transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50";

  return <main className="min-h-[70vh] bg-[#f4f7f8] py-12 sm:py-16">
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="mb-8 rounded-2xl bg-[#07111F] px-6 py-9 text-white sm:px-10">
        <div className="text-xs font-bold uppercase tracking-[.24em] text-[#A3E635]">YOUJIU Customer Service</div>
        <h1 className="mt-3 text-3xl font-black sm:text-4xl">Track Your Order</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Secure access to your order progress, payment milestones and shipping updates. Sign in with the Commercial Invoice No. and password sent to your registered work email.</p>
      </div>

      {(error||notice)&&<div role="status" className={`mb-5 rounded-lg border px-4 py-3 text-sm ${error?"border-red-200 bg-red-50 text-red-800":"border-lime-200 bg-lime-50 text-slate-800"}`}>{error||notice}</div>}

      {mode==="login"&&<div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-black text-slate-900">Customer Login</h2>
        <form onSubmit={submitLogin} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">Commercial Invoice No.<input required autoComplete="username" value={invoiceNo} onChange={e=>setInvoiceNo(e.target.value.toUpperCase())} placeholder="e.g. INV-YJ202612-001" className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"Signing in…":"Sign In"}</button>
        </form>
        <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm"><button type="button" onClick={()=>{setMode("request");setError("");setNotice("");}} className="font-semibold text-slate-600 underline">Forgot password?</button><Link href="/inquiry" className="font-semibold text-slate-600 underline">Contact YOUJIU</Link></div>
        <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Three unsuccessful attempts will temporarily lock access for 30 minutes. You can restore access earlier through the password reset email.</p>
      </div>}

      {mode==="request"&&<div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-black text-slate-900">Reset Your Password</h2>
        <p className="mt-2 text-sm text-slate-500">Enter your Commercial Invoice No. and the work email registered with your order. If the details match, we will send a single-use reset link.</p>
        <form onSubmit={submitResetRequest} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">Commercial Invoice No.<input required value={invoiceNo} onChange={e=>setInvoiceNo(e.target.value.toUpperCase())} className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">Registered Work Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"Sending…":"Send Reset Link"}</button>
        </form>
        <button type="button" onClick={()=>{setMode("login");setError("");setNotice("");}} className="mt-5 text-sm font-semibold text-slate-600 underline">Back to login</button>
      </div>}

      {mode==="reset"&&<div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-black text-slate-900">Choose a New Password</h2>
        <p className="mt-2 text-sm text-slate-500">Your secure reset link is single-use and expires after 30 minutes.</p>
        <form onSubmit={submitNewPassword} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">New Password<input required minLength={10} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">Confirm New Password<input required minLength={10} type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"Updating…":"Update Password"}</button>
        </form>
      </div>}

      {mode==="change"&&<div className="mx-auto max-w-xl rounded-2xl border border-lime-300 bg-white p-6 shadow-sm sm:p-8">
        <div className="text-xs font-bold uppercase tracking-wider text-lime-700">Security step required</div>
        <h2 className="mt-2 text-xl font-black text-slate-900">Change Your Initial Password</h2>
        <p className="mt-2 text-sm text-slate-500">For account security, please create a new password before viewing order information.</p>
        <form onSubmit={submitNewPassword} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">New Password<input required minLength={10} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">Confirm New Password<input required minLength={10} type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"Updating…":"Save New Password"}</button>
        </form>
      </div>}

      {mode==="portal"&&data&&<div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div><div className="text-xs text-slate-500">Welcome</div><div className="font-bold text-slate-900">{data.customer.contact_name||data.customer.company_name}</div><div className="mt-1 text-xs text-slate-500">{data.customer.company_name}</div></div>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>{setMode("change");setError("");setNotice("");}} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Change Password</button><button type="button" onClick={()=>void signOut()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Sign Out</button></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-[#07111F] p-5 text-white sm:col-span-2"><div className="text-xs text-slate-300">Commercial Invoice No.</div><div className="mt-2 break-all text-xl font-black text-[#A3E635]">{data.order.commercial_invoice_no}</div><div className="mt-2 text-xs text-slate-400">Order date: {fmtDate(data.order.order_date)}</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5"><div className="text-xs text-slate-500">Order Status</div><div className="mt-2 text-lg font-black text-slate-900">{statusLabel[data.order.status]||data.order.status}</div><div className="mt-2 text-xs text-slate-500">Expected delivery: {fmtDate(data.order.expected_delivery_date)}</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5"><div className="text-xs text-slate-500">Order Total</div><div className="mt-2 text-lg font-black text-slate-900">{fmtMoney(data.order.total_usd,"USD")}</div><div className="mt-2 text-xs text-slate-500">{data.order.incoterm||"Incoterm not specified"}</div></div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-900">Order Progress</h2>
            <div className="mt-4 space-y-4">{data.updates.map((update,i)=><div key={update.id} className="relative flex gap-3"><div className="flex flex-col items-center"><span className="mt-1 h-3 w-3 rounded-full bg-lime-500"/>{i<data.updates.length-1&&<span className="mt-1 h-full w-px bg-slate-200"/>}</div><div className="pb-2"><div className="text-xs text-slate-400">{new Date(update.created_at).toLocaleString("en-GB")}</div><div className="mt-1 font-bold text-slate-900">{statusLabel[update.status||""]||update.status||"Progress update"}</div><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">{update.progress_description}</p></div></div>)}{!data.updates.length&&<p className="text-sm text-slate-500">No progress updates have been published yet. Please check again later.</p>}</div>
            {data.order.delivery_progress&&<p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{data.order.delivery_progress}</p>}
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-900">Payment Status</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">{paymentSummary.map(row=><div key={row.currency} className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">{row.currency} received</div><div className="mt-1 font-black text-slate-900">{fmtMoney(row.received,row.currency)}</div><div className="mt-2 text-xs text-slate-500">Pending: {fmtMoney(row.pending,row.currency)}</div></div>)}</div>
            <div className="mt-4 divide-y divide-slate-100">{data.payments.map(payment=><div key={payment.id} className="flex flex-wrap items-start justify-between gap-2 py-3"><div><div className="font-semibold text-slate-800">{statusLabel[payment.payment_type]||payment.payment_type}</div><div className="mt-1 text-xs text-slate-500">Due: {fmtDate(payment.due_date)} · Received: {fmtDate(payment.received_date)}</div>{payment.customer_visible_note&&<p className="mt-1 text-xs text-slate-500">{payment.customer_visible_note}</p>}</div><div className="text-right"><div className="font-bold text-slate-900">{fmtMoney(payment.amount,payment.currency)}</div><span className={`mt-1 inline-block rounded-full px-2 py-1 text-[10px] font-bold ${payment.status==="received"?"bg-lime-100 text-lime-800":"bg-amber-50 text-amber-800"}`}>{statusLabel[payment.status]||payment.status}</span></div></div>)}</div>
            {!data.payments.length&&<p className="mt-4 text-sm text-slate-500">Payment milestones have not yet been updated.</p>}
            {data.order.payment_terms&&<p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">Agreed terms: {data.order.payment_terms}</p>}
          </section>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-black text-slate-900">Shipping Information</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[[ "Loading Port",data.order.loading_port ],["Destination Port",data.order.destination_port],["Carrier",data.shipping[0]?.carrier],["Vessel / Voyage",[data.shipping[0]?.vessel,data.shipping[0]?.voyage].filter(Boolean).join(" / ")],["Container No.",data.shipping[0]?.container_no],["Bill of Lading No.",data.shipping[0]?.bill_of_lading_no],["Tracking No.",data.shipping[0]?.tracking_no],["ETD / ETA",[fmtDate(data.shipping[0]?.etd),fmtDate(data.shipping[0]?.eta)].filter(x=>x!=="—").join(" / ") ]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 break-words text-sm font-semibold text-slate-800">{value||"Pending update"}</div></div>)}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-black text-slate-900">Order Items</h2>
          <div className="mt-4 divide-y divide-slate-100">{data.items.map(item=><div key={item.id} className="flex items-center gap-4 py-3">{item.image_url?<img src={item.image_url} alt="" className="h-16 w-20 rounded-lg bg-slate-100 object-cover"/>:<div className="h-16 w-20 rounded-lg bg-slate-100"/>}<div className="min-w-0"><div className="font-bold text-slate-900">{item.product_name}</div><div className="mt-1 text-xs text-slate-500">{item.model_code||"—"} · Qty: {item.quantity} · {item.price_basis}</div>{item.description&&<p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.description}</p>}</div></div>)}</div>
        </section>
      </div>}

      {mode==="portal"&&data?.recommendedProducts?.length>0&&<section className="mt-8"><div className="mb-4 flex items-end justify-between"><div><div className="text-xs font-bold uppercase tracking-wider text-lime-700">More from YOUJIU</div><h2 className="mt-1 text-2xl font-black text-slate-900">Recommended Products</h2></div><Link href="/products" className="text-sm font-semibold text-slate-600 underline">View all products</Link></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{data.recommendedProducts.map(product=><Link key={product.id} href={`/products/${product.slug}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md"><img src={product.hero_image||product.image||"/images/product-placeholder.webp"} alt={product.name} className="h-44 w-full bg-slate-100 object-cover"/><div className="p-4"><div className="text-xs text-slate-500">{product.category} · {product.model_code||""}</div><h3 className="mt-1 font-bold text-slate-900">{product.name}</h3><p className="mt-2 line-clamp-2 text-sm text-slate-500">{product.short_description}</p></div></Link>)}</div></section>}
    </div>
  </main>;
}
