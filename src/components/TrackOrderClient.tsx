"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { readPublicLocale } from "../lib/public-copy";
import { trackCopy } from "../lib/track-copy";

type PortalData = {
  force{t.password}Change:boolean;
  order:{id:string;order_no:string;commercial_invoice_no:string;status:string;total_usd:number;total_cny:number;order_date:string;expected_delivery_date:string|null;actual_delivery_date:string|null;payment_terms:string|null;incoterm:string|null;loading_port:string|null;destination_port:string|null};
  customer:{company_name:string;contact_name:string};
  updates:Array<{id:string;status:string|null;progress_description:string;expected_delivery_date:string|null;actual_delivery_date:string|null;created_at:string}>;
  items:Array<{id:string;model_code:string|null;product_name:string;description:string|null;quantity:number;price_basis:string;image_url:string|null}>;
  payments:Array<{id:string;payment_type:string;amount:number;currency:string;status:string;due_date:string|null;{t.received}_date:string|null;customer_visible_note:string|null}>;
  shipping:Array<{carrier:string|null;vessel:string|null;voyage:string|null;container_no:string|null;bill_of_lading_no:string|null;tracking_no:string|null;etd:string|null;eta:string|null}>;
  recommendedProducts:Array<{id:string;slug:string;name:string;model_code:string|null;category:string;image:string|null;hero_image:string|null;short_description:string|null}>;
};

const statusLabel:Record<string,string>={quoted:"Quoted",ordered:"Order confirmed",production:"In production",shipped:"Shipped",completed:"Completed",cancelled:"Cancelled",pending:"Pending",{t.received}:"Received",overdue:"Overdue",deposit:"Deposit",balance:"Balance",other:"Other payment"};
const fmtDate=(value:string|null|undefined,locale="en")=>value?new Date(value.includes("T")?value:value+"T00:00:00").toLocaleDateString(locale,{day:"2-digit",month:"short",year:"numeric"}):"—";
const fmtMoney=(value:number,currency:string,locale="en")=>new Intl.NumberFormat(locale,{style:"currency",currency,maximumFractionDigits:2}).format(Number(value||0));

export default function TrackOrderClient({resetToken}:{resetToken:string}) {
  const [locale,setLocale]=useState("en");
  const t=trackCopy(locale);
  const localeTag=locale==="zh"?"zh-CN":locale==="ar"?"ar":locale==="pt"?"pt-PT":locale;
  const localizedStatus=useMemo(()=>{const values=t.statuses.split("|");const keys=["quoted","ordered","production","shipped","completed","cancelled","pending","{t.received}","overdue","deposit","balance","other"];return Object.fromEntries(keys.map((key,index)=>[key,values[index]||key]));},[t]);
  const [mode,setMode]=useState<"login"|"request"|"reset"|"portal"|"change">("login");
  const [invoiceNo,setInvoiceNo]=useState("");
  const [password,set{t.password}]=useState("");
  const [email,setEmail]=useState("");
  const [new{t.password},setNew{t.password}]=useState("");
  const [confirm{t.password},setConfirm{t.password}]=useState("");
  const [data,setData]=useState<PortalData|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  async function loadPortal(){
    const response=await fetch("/api/track-order/session",{cache:"no-store"});
    const payload=await response.json();
    if(!response.ok||!payload.success)throw new Error(payload.error||"Please sign in to continue.");
    setData(payload as PortalData);
    setMode(payload.force{t.password}Change?"change":"portal");
  }
  useEffect(()=>setLocale(readPublicLocale()),[]);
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
      set{t.password}("");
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
  async function submitNew{t.password}(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    if(new{t.password}.length<10||new{t.password}!==confirm{t.password}){setBusy(false);setError(new{t.password}.length<10?t.passwordMin:t.passwordMismatch);return;}
    try{
      const url=resetToken?"/api/track-order/reset-confirm":"/api/track-order/change-password";
      const body=resetToken?{token:resetToken,password:new{t.password}}:{password:new{t.password}};
      const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const payload=await response.json();
      if(!response.ok||!payload.success)throw new Error(payload.error||"Unable to update password.");
      setNotice(payload.message||"{t.password} updated.");
      setNew{t.password}("");setConfirm{t.password}("");
      if(resetToken){setMode("login");setInvoiceNo("");set{t.password}("");}
      else{await loadPortal();}
    }catch(e){setError(e instanceof Error?e.message:"Unable to update password.");}
    finally{setBusy(false);}
  }
  async function signOut(){
    await fetch("/api/track-order/session",{method:"DELETE"});
    setData(null);setMode("login");set{t.password}("");setNotice(t.signedOut);setError("");
  }

  const paymentSummary=useMemo(()=>{
    const currencies=[...new Set((data?.payments||[]).map(p=>p.currency))];
    return currencies.map(currency=>{
      const rows=(data?.payments||[]).filter(p=>p.currency===currency);
      return {currency,{t.received}:rows.filter(p=>p.status==="{t.received}").reduce((sum,p)=>sum+Number(p.amount),0),pending:rows.filter(p=>["pending","overdue"].includes(p.status)).reduce((sum,p)=>sum+Number(p.amount),0)};
    });
  },[data?.payments]);

  const input="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-100";
  const button="inline-flex items-center justify-center rounded-lg bg-[#A3E635] px-5 py-3 text-sm font-bold text-[#07111F] transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50";

  return <main className="min-h-[70vh] bg-[#f4f7f8] py-12 sm:py-16">
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="mb-8 rounded-2xl bg-[#07111F] px-6 py-9 text-white sm:px-10">
        <div className="text-xs font-bold uppercase tracking-[.24em] text-[#A3E635]">{t.service}</div>
        <h1 className="mt-3 text-3xl font-black sm:text-4xl">{t.title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">{t.intro}</p>
      </div>

      {(error||notice)&&<div role="status" className={`mb-5 rounded-lg border px-4 py-3 text-sm ${error?"border-red-200 bg-red-50 text-red-800":"border-lime-200 bg-lime-50 text-slate-800"}`}>{error||notice}</div>}

      {mode==="login"&&<div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-black text-slate-900">{t.login}</h2>
        <form onSubmit={submitLogin} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">{t.invoice}<input required autoComplete="username" value={invoiceNo} onChange={e=>setInvoiceNo(e.target.value.toUpperCase())} placeholder="e.g. INV-YJ202612-001" className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">{t.password}<input required type="password" autoComplete="current-password" value={password} onChange={e=>set{t.password}(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"{t.signingIn}":"{t.signIn}"}</button>
        </form>
        <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm"><button type="button" onClick={()=>{setMode("request");setError("");setNotice("");}} className="font-semibold text-slate-600 underline">{t.forgot}</button><Link href="/inquiry" className="font-semibold text-slate-600 underline">{t.contact}</Link></div>
        <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">{t.lock}</p>
      </div>}

      {mode==="request"&&<div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-black text-slate-900">Reset Your {t.password}</h2>
        <p className="mt-2 text-sm text-slate-500">Enter your {t.invoice} and the work email registered with your order. If the details match, we will send a single-use reset link.</p>
        <form onSubmit={submitResetRequest} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">{t.invoice}<input required value={invoiceNo} onChange={e=>setInvoiceNo(e.target.value.toUpperCase())} className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">{t.registeredEmail}<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"{t.sending}":"{t.sendReset}"}</button>
        </form>
        <button type="button" onClick={()=>{setMode("login");setError("");setNotice("");}} className="mt-5 text-sm font-semibold text-slate-600 underline">{t.backLogin}</button>
      </div>}

      {mode==="reset"&&<div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-xl font-black text-slate-900">Choose a New {t.password}</h2>
        <p className="mt-2 text-sm text-slate-500">{t.resetExpiry}</p>
        <form onSubmit={submitNew{t.password}} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">New {t.password}<input required minLength={10} type="password" autoComplete="new-password" value={new{t.password}} onChange={e=>setNew{t.password}(e.target.value)} className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">Confirm New {t.password}<input required minLength={10} type="password" autoComplete="new-password" value={confirm{t.password}} onChange={e=>setConfirm{t.password}(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"{t.sending}":"Update {t.password}"}</button>
        </form>
      </div>}

      {mode==="change"&&<div className="mx-auto max-w-xl rounded-2xl border border-lime-300 bg-white p-6 shadow-sm sm:p-8">
        <div className="text-xs font-bold uppercase tracking-wider text-lime-700">{t.security}</div>
        <h2 className="mt-2 text-xl font-black text-slate-900">Change Your Initial {t.password}</h2>
        <p className="mt-2 text-sm text-slate-500">{t.securityIntro}</p>
        <form onSubmit={submitNew{t.password}} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">New {t.password}<input required minLength={10} type="password" autoComplete="new-password" value={new{t.password}} onChange={e=>setNew{t.password}(e.target.value)} className={input}/></label>
          <label className="block text-sm font-semibold text-slate-700">Confirm New {t.password}<input required minLength={10} type="password" autoComplete="new-password" value={confirm{t.password}} onChange={e=>setConfirm{t.password}(e.target.value)} className={input}/></label>
          <button disabled={busy} className={button+" w-full"}>{busy?"{t.sending}":"Save New {t.password}"}</button>
        </form>
      </div>}

      {mode==="portal"&&data&&<div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div><div className="text-xs text-slate-500">{t.welcome}</div><div className="font-bold text-slate-900">{data.customer.contact_name||data.customer.company_name}</div><div className="mt-1 text-xs text-slate-500">{data.customer.company_name}</div></div>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>{setMode("change");setError("");setNotice("");}} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Change {t.password}</button><button type="button" onClick={()=>void signOut()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">{t.signOut}</button></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-[#07111F] p-5 text-white sm:col-span-2"><div className="text-xs text-slate-300">{t.invoice}</div><div className="mt-2 break-all text-xl font-black text-[#A3E635]">{data.order.commercial_invoice_no}</div><div className="mt-2 text-xs text-slate-400">{t.orderDate}: {fmtDate(data.order.order_date,localeTag)}</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5"><div className="text-xs text-slate-500">{t.status}</div><div className="mt-2 text-lg font-black text-slate-900">{localizedStatus[data.order.status]||data.order.status}</div><div className="mt-2 text-xs text-slate-500">{t.delivery}: {fmtDate(data.order.expected_delivery_date,localeTag)}</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5"><div className="text-xs text-slate-500">{t.total}</div><div className="mt-2 text-lg font-black text-slate-900">{fmtMoney(data.order.total_usd,"USD",localeTag)}</div><div className="mt-2 text-xs text-slate-500">{data.order.incoterm||"Incoterm not specified"}</div></div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-900">{t.progress}</h2>
            <div className="mt-4 space-y-4">{data.updates.map((update,i)=><div key={update.id} className="relative flex gap-3"><div className="flex flex-col items-center"><span className="mt-1 h-3 w-3 rounded-full bg-lime-500"/>{i<data.updates.length-1&&<span className="mt-1 h-full w-px bg-slate-200"/>}</div><div className="pb-2"><div className="text-xs text-slate-400">{new Date(update.created_at).toLocaleString(localeTag)}</div><div className="mt-1 font-bold text-slate-900">{statusLabel[update.status||""]||update.status||"Progress update"}</div><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">{update.progress_description}</p></div></div>)}{!data.updates.length&&<p className="text-sm text-slate-500">{t.noUpdates}</p>}</div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-900">{t.payments}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">{paymentSummary.map(row=><div key={row.currency} className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">{row.currency} {t.received}</div><div className="mt-1 font-black text-slate-900">{fmtMoney(row.{t.received},row.currency)}</div><div className="mt-2 text-xs text-slate-500">{t.pending}: {fmtMoney(row.pending,row.currency,localeTag)}</div></div>)}</div>
            <div className="mt-4 divide-y divide-slate-100">{data.payments.map(payment=><div key={payment.id} className="flex flex-wrap items-start justify-between gap-2 py-3"><div><div className="font-semibold text-slate-800">{statusLabel[payment.payment_type]||payment.payment_type}</div><div className="mt-1 text-xs text-slate-500">{t.due}: {fmtDate(payment.due_date,localeTag)} · {t.receivedDate}: {fmtDate(payment.{t.received}_date)}</div>{payment.customer_visible_note&&<p className="mt-1 text-xs text-slate-500">{payment.customer_visible_note}</p>}</div><div className="text-right"><div className="font-bold text-slate-900">{fmtMoney(payment.amount,payment.currency,localeTag)}</div><span className={`mt-1 inline-block rounded-full px-2 py-1 text-[10px] font-bold ${payment.status==="{t.received}"?"bg-lime-100 text-lime-800":"bg-amber-50 text-amber-800"}`}>{statusLabel[payment.status]||payment.status}</span></div></div>)}</div>
            {!data.payments.length&&<p className="mt-4 text-sm text-slate-500">{t.noPayments}</p>}
            {data.order.payment_terms&&<p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">{t.agreedTerms}: {data.order.payment_terms}</p>}
          </section>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-black text-slate-900">{t.shipping}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[[ "{t.loadingPort}",data.order.loading_port ],["{t.destinationPort}",data.order.destination_port],["{t.carrier}",data.shipping[0]?.carrier],["{t.vesselVoyage}",[data.shipping[0]?.vessel,data.shipping[0]?.voyage].filter(Boolean).join(" / ")],["{t.container}",data.shipping[0]?.container_no],["{t.bl}",data.shipping[0]?.bill_of_lading_no],["{t.tracking}",data.shipping[0]?.tracking_no],["{t.etdEta}",[fmtDate(data.shipping[0]?.etd,localeTag),fmtDate(data.shipping[0]?.eta,localeTag)].filter(x=>x!=="—").join(" / ") ]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">{label}</div><div className="mt-1 break-words text-sm font-semibold text-slate-800">{value||"{t.pendingUpdate}"}</div></div>)}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-black text-slate-900">{t.items}</h2>
          <div className="mt-4 divide-y divide-slate-100">{data.items.map(item=><div key={item.id} className="flex items-center gap-4 py-3">{item.image_url?<img src={item.image_url} alt="" className="h-16 w-20 rounded-lg bg-slate-100 object-cover"/>:<div className="h-16 w-20 rounded-lg bg-slate-100"/>}<div className="min-w-0"><div className="font-bold text-slate-900">{item.product_name}</div><div className="mt-1 text-xs text-slate-500">{item.model_code||"—"} · {t.qty}: {item.quantity} · {item.price_basis}</div>{item.description&&<p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.description}</p>}</div></div>)}</div>
        </section>
      </div>}

      {mode==="portal"&&data&&data.recommendedProducts.length>0&&<section className="mt-8"><div className="mb-4 flex items-end justify-between"><div><div className="text-xs font-bold uppercase tracking-wider text-lime-700">{t.more}</div><h2 className="mt-1 text-2xl font-black text-slate-900">{t.recommended}</h2></div><Link href="/products" className="text-sm font-semibold text-slate-600 underline">{t.viewAll}</Link></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{data.recommendedProducts.map(product=><Link key={product.id} href={`/products/${product.category}/${product.slug}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md"><img src={product.hero_image||product.image||"/images/product-placeholder.webp"} alt={product.name} className="h-44 w-full bg-slate-100 object-cover"/><div className="p-4"><div className="text-xs text-slate-500">{product.category} · {product.model_code||""}</div><h3 className="mt-1 font-bold text-slate-900">{product.name}</h3><p className="mt-2 line-clamp-2 text-sm text-slate-500">{product.short_description}</p></div></Link>)}</div></section>}
    </div>
  </main>;
}
