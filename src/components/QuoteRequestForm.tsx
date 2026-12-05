"use client";

import { useEffect, useMemo, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
type Product = { id:string; name:string; model_code:string|null; hero_image:string|null; image:string|null; specifications:Record<string,unknown>|null; short_description:string|null };
type QuoteOption = { product_id:string; price_basis:string; currency:string; min_order_quantity:number; packing_quantity_40hq:number|null };
type Line = { productId:string; price_basis:string; quantity:string };

export default function QuoteRequestForm({ locale, initialProductId }: { locale:string; initialProductId:string }) {
  const [products,setProducts] = useState<Product[]>([]);
  const [options,setOptions] = useState<QuoteOption[]>([]);
  const [lines,setLines] = useState<Line[]>([]);
  const [customer,setCustomer] = useState({ contact_name:"",company_name:"",email:"",country:"",city:"",phone:"",whatsapp:"" });
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState<{quoteNo:string;emailSent:boolean}|null>(null);
  const [honeypot,setHoneypot] = useState("");

  useEffect(() => {
    let active = true;
    try {
      const saved = JSON.parse(localStorage.getItem("youjiu-quote-cart") || "[]") as Array<{productId?:string}>;
      const ids = Array.from(new Set([...saved.map(item => String(item.productId || "")), initialProductId].filter(Boolean))).slice(0,20);
      if (!ids.length) return;
      Promise.all([
        Promise.all(ids.map(async id => {
          const response = await fetch(API + "/rest/v1/products?select=id,name,model_code,hero_image,image,specifications,short_description&published=eq.true&id=eq." + encodeURIComponent(id), { headers:{apikey:KEY}, cache:"no-store" });
          if (!response.ok) return null;
          const rows = await response.json() as Product[];
          return rows[0] || null;
        })),
        fetch(API + "/rest/v1/rpc/crm_get_public_quote_options", {
          method:"POST", headers:{apikey:KEY,"Content-Type":"application/json"},
          body:JSON.stringify({p_product_ids:ids}), cache:"no-store"
        }).then(async response => {
          if (!response.ok) throw new Error("Could not load approved quote configurations.");
          return await response.json() as QuoteOption[];
        })
      ]).then(([productRows,quoteOptions]) => {
        if(!active)return;
        const validProducts=productRows.filter((row):row is Product=>Boolean(row));
        setProducts(validProducts);
        setOptions(quoteOptions);
        setLines(validProducts.map(product=>{
          const available=quoteOptions.filter(option=>option.product_id===product.id);
          const first=available[0];
          return {productId:product.id,price_basis:first?.price_basis||"SKD_USD",quantity:String(first?.min_order_quantity||1)};
        }));
      }).catch(e=>{if(active)setError(e instanceof Error?e.message:"Unable to load selected products and quote configurations.");});
    } catch {
      setError("The quotation list could not be read. Please add the product again.");
    }
    return () => { active=false; };
  },[initialProductId]);

  const productMap=useMemo(()=>new Map(products.map(product=>[product.id,product])),[products]);
  const optionFor=(productId:string,basis:string)=>options.find(option=>option.product_id===productId&&option.price_basis===basis);
  function updateLine(productId:string,patch:Partial<Line>) {
    setLines(current=>current.map(line=>{
      if(line.productId!==productId)return line;
      const next={...line,...patch};
      if(patch.price_basis){const option=optionFor(productId,patch.price_basis);if(option)next.quantity=String(option.min_order_quantity);}
      return next;
    }));
  }
  function removeLine(productId:string) {
    setLines(current=>current.filter(line=>line.productId!==productId));
    setProducts(current=>current.filter(product=>product.id!==productId));
    setOptions(current=>current.filter(option=>option.product_id!==productId));
    try {
      const saved=JSON.parse(localStorage.getItem("youjiu-quote-cart")||"[]") as Array<{productId?:string}>;
      localStorage.setItem("youjiu-quote-cart",JSON.stringify(saved.filter(item=>item.productId!==productId)));
    } catch {}
  }
  async function submit(event:React.FormEvent) {
    event.preventDefault();setBusy(true);setError("");setSuccess(null);
    if(!lines.length||lines.some(line=>!productMap.has(line.productId)||!optionFor(line.productId,line.price_basis))) {
      setError("One or more selected products do not yet have an approved public quotation price. Please remove those products or contact our sales team.");
      setBusy(false);return;
    }
    if(lines.some(line=>Number(line.quantity)<Number(optionFor(line.productId,line.price_basis)?.min_order_quantity||1))) {
      setError("One or more quantities are below the required MOQ shown beside the product.");
      setBusy(false);return;
    }
    try {
      const response=await fetch("/api/quotes/auto",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        customer,items:lines.map(line=>({product_id:line.productId,price_basis:line.price_basis,quantity:Number(line.quantity)})),website:honeypot
      })});
      const result=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
      if(!response.ok)throw new Error(result.error||"Quotation request failed.");
      setSuccess({quoteNo:String(result.quoteNo||""),emailSent:result.emailSent===true});
      localStorage.removeItem("youjiu-quote-cart");
    } catch(e) {
      setError(e instanceof Error?e.message:"Unable to submit the quotation request.");
    } finally {setBusy(false);}
  }

  if(success)return <section className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm">
    <div className="text-xs font-black tracking-[.2em] text-emerald-700">REQUEST PROCESSED</div>
    <h2 className="mt-3 text-2xl font-black text-[#07111f]">Quotation {success.quoteNo} created</h2>
    <p className="mt-3 text-sm leading-7 text-slate-600">{success.emailSent?"The quotation email has been accepted by our email service and submitted to your business email address. Final inbox delivery may depend on the recipient mail server.":"Your quotation was saved, but email sending was not confirmed. Our sales team will follow up."}</p>
    <a href={`/${locale}/products`} className="mt-6 inline-flex rounded-md bg-[#a3e635] px-5 py-3 text-sm font-black text-[#07111f]">CONTINUE BROWSING</a>
  </section>;

  const canSubmit=lines.length>0&&products.length===lines.length&&lines.every(line=>Boolean(optionFor(line.productId,line.price_basis)));
  return <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-black text-[#07111f]">Selected Products</h2><span className="text-xs text-slate-500">{lines.length} selected</span></div>
      <div className="mt-5 space-y-4">
        {lines.map(line=>{
          const product=productMap.get(line.productId);
          const available=options.filter(option=>option.product_id===line.productId);
          const selected=optionFor(line.productId,line.price_basis);
          return <article key={line.productId} className="grid gap-4 rounded-xl border border-slate-200 p-3 sm:grid-cols-[130px_1fr]">
            <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-slate-50">{(product?.hero_image||product?.image)?<img src={product.hero_image||product.image||""} alt={product.name} className="h-full w-full object-contain"/>:<span className="text-xs text-slate-400">Product image</span>}</div>
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-slate-900">{product?.name||"Loading selected product…"}</h3><p className="mt-1 text-xs text-slate-500">{product?.model_code||line.productId}</p></div><button type="button" onClick={()=>removeLine(line.productId)} className="text-xs font-semibold text-red-700">Remove</button></div>
              {product?.specifications&&<div className="mt-2 flex flex-wrap gap-2">{Object.entries(product.specifications).slice(0,5).map(([key,value])=><span key={key} className="rounded bg-slate-50 px-2 py-1 text-[10px] text-slate-600">{key}: {String(value)}</span>)}</div>}
              {available.length>0?<div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">Approved configuration
                  <select value={line.price_basis} onChange={event=>updateLine(line.productId,{price_basis:event.target.value})} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">{available.map(option=><option key={option.price_basis} value={option.price_basis}>{option.price_basis.replace("_"," · ")}</option>)}</select>
                </label>
                <label className="text-xs font-semibold text-slate-600">Estimated quantity
                  <input required type="number" min={selected?.min_order_quantity||1} step="1" value={line.quantity} onChange={event=>updateLine(line.productId,{quantity:event.target.value})} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"/>
                  <span className="mt-1 block text-[10px] font-normal text-slate-500">MOQ: {selected?.min_order_quantity||"—"} · 40HQ: {selected?.packing_quantity_40hq||"—"} pcs</span>
                </label>
              </div>:<p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">No approved public price is available for this model yet. Please contact sales for a manual quotation.</p>}
            </div>
          </article>;
        })}
        {!lines.length&&<div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No products selected yet. Browse the product catalogue and add models to your quotation list.</div>}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">Only approved customer-facing prices are used. Internal supplier costs are never exposed through this form. Final quotation confirms price, MOQ and 40HQ loading quantity.</p>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
      <h2 className="text-lg font-black text-[#07111f]">Buyer Information</h2>
      <div className="mt-5 space-y-3">
        {([[ "contact_name","Contact name *"],["company_name","Company name"],["email","Business email *"],["country","Country *"],["city","City"],["phone","Phone"],["whatsapp","WhatsApp"]] as const).map(([key,label])=><label key={key} className="block text-xs font-semibold text-slate-600">{label}<input required={["contact_name","email","country"].includes(key)} type={key==="email"?"email":"text"} maxLength={254} value={customer[key]} onChange={event=>setCustomer(current=>({...current,[key]:event.target.value}))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"/></label>)}
        <label className="hidden" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={event=>setHoneypot(event.target.value)}/></label>
      </div>
      {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy||!canSubmit} className="mt-6 w-full rounded-md bg-[#a3e635] px-5 py-4 text-sm font-black text-[#07111f] transition hover:bg-[#07111f] hover:text-white disabled:cursor-not-allowed disabled:opacity-50">{busy?"GENERATING QUOTATION…":"SUBMIT & EMAIL QUOTATION ↗"}</button>
      <p className="mt-3 text-[10px] leading-5 text-slate-400">By submitting, you request a quotation and agree that YOUJIU may contact you about this business request. Your details will be stored in our CRM for quotation and follow-up purposes.</p>
    </section>
  </form>;
}
