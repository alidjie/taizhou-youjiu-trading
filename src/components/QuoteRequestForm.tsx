"use client";

import { useEffect, useMemo, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
type Product = { id:string; name:string; model_code:string|null; hero_image:string|null; image:string|null; specifications:Record<string,unknown>|null; short_description:string|null };
type Line = { productId:string; price_basis:string; quantity:string };

export default function QuoteRequestForm({ locale, initialProductId }: { locale:string; initialProductId:string }) {
  const [products,setProducts] = useState<Product[]>([]);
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
      const loadedLines = ids.map(productId => ({ productId, price_basis:"SKD_USD", quantity:"1" }));
      setLines(loadedLines);
      Promise.all(ids.map(async id => {
        const response = await fetch(API + "/rest/v1/products?select=id,name,model_code,hero_image,image,specifications,short_description&published=eq.true&id=eq." + encodeURIComponent(id), {
          headers:{ apikey:KEY }, cache:"no-store"
        });
        if (!response.ok) return null;
        const rows = await response.json() as Product[];
        return rows[0] || null;
      })).then(rows => { if(active) setProducts(rows.filter((row):row is Product => Boolean(row))); }).catch(() => { if(active) setError("Unable to load selected products. Please return to the product page and try again."); });
    } catch {
      setError("The quotation list could not be read. Please add the product again.");
    }
    return () => { active = false; };
  },[initialProductId]);

  const productMap = useMemo(() => new Map(products.map(product => [product.id,product])),[products]);
  function updateLine(productId:string,patch:Partial<Line>) {
    setLines(current => current.map(line => line.productId===productId ? {...line,...patch} : line));
  }
  function removeLine(productId:string) {
    setLines(current => current.filter(line => line.productId!==productId));
    setProducts(current => current.filter(product => product.id!==productId));
    try {
      const saved = JSON.parse(localStorage.getItem("youjiu-quote-cart") || "[]") as Array<{productId?:string}>;
      localStorage.setItem("youjiu-quote-cart",JSON.stringify(saved.filter(item => item.productId!==productId)));
    } catch {}
  }
  async function submit(event:React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess(null);
    if(!lines.length || lines.some(line => !productMap.has(line.productId))) {
      setError("Please select at least one published product. If a selected product is no longer available, remove it and select again.");
      setBusy(false); return;
    }
    try {
      const response = await fetch("/api/quotes/auto",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({customer,items:lines.map(line=>({product_id:line.productId,price_basis:line.price_basis,quantity:Number(line.quantity)})),website:honeypot})
      });
      const result = await response.json().catch(()=>({error:"The server returned an unreadable response."}));
      if(!response.ok) throw new Error(result.error || "Quotation request failed.");
      setSuccess({quoteNo:String(result.quoteNo||""),emailSent:result.emailSent===true});
      localStorage.removeItem("youjiu-quote-cart");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to submit the quotation request.");
    } finally { setBusy(false); }
  }

  if(success) return <section className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm">
    <div className="text-xs font-black tracking-[.2em] text-emerald-700">REQUEST PROCESSED</div>
    <h2 className="mt-3 text-2xl font-black text-[#07111f]">Quotation {success.quoteNo} created</h2>
    <p className="mt-3 text-sm leading-7 text-slate-600">{success.emailSent ? "The quotation email has been accepted by our email service and submitted to your business email address. Final inbox delivery may depend on the recipient mail server." : "Your quotation was saved, but email sending was not confirmed. Our sales team will follow up."}</p>
    <a href={`/${locale}/products`} className="mt-6 inline-flex rounded-md bg-[#a3e635] px-5 py-3 text-sm font-black text-[#07111f]">CONTINUE BROWSING</a>
  </section>;

  return <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-black text-[#07111f]">Selected Products</h2><span className="text-xs text-slate-500">{lines.length} selected</span></div>
      <div className="mt-5 space-y-4">
        {lines.map(line => {
          const product = productMap.get(line.productId);
          return <article key={line.productId} className="grid gap-4 rounded-xl border border-slate-200 p-3 sm:grid-cols-[130px_1fr]">
            <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-slate-50">{(product?.hero_image||product?.image) ? <img src={product.hero_image||product.image||""} alt={product.name} className="h-full w-full object-contain"/> : <span className="text-xs text-slate-400">Product image</span>}</div>
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-slate-900">{product?.name || "Loading selected product…"}</h3><p className="mt-1 text-xs text-slate-500">{product?.model_code || line.productId}</p></div><button type="button" onClick={()=>removeLine(line.productId)} className="text-xs font-semibold text-red-700">Remove</button></div>
              {product?.specifications && <div className="mt-2 flex flex-wrap gap-2">{Object.entries(product.specifications).slice(0,5).map(([key,value])=><span key={key} className="rounded bg-slate-50 px-2 py-1 text-[10px] text-slate-600">{key}: {String(value)}</span>)}</div>}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">Configuration
                  <select value={line.price_basis} onChange={event=>updateLine(line.productId,{price_basis:event.target.value})} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="SKD_USD">SKD · USD</option><option value="CKD_USD">CKD · USD</option><option value="SKD_CNY">SKD · CNY</option><option value="CKD_CNY">CKD · CNY</option></select>
                </label>
                <label className="text-xs font-semibold text-slate-600">Estimated quantity
                  <input required type="number" min="1" step="1" value={line.quantity} onChange={event=>updateLine(line.productId,{quantity:event.target.value})} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"/>
                </label>
              </div>
            </div>
          </article>;
        })}
        {!lines.length && <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No products selected yet. Browse the product catalogue and add models to your quotation list.</div>}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">Prices are generated only when the selected model and configuration have an approved public quotation price. The final quotation will show the confirmed MOQ and 40HQ loading quantity.</p>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
      <h2 className="text-lg font-black text-[#07111f]">Buyer Information</h2>
      <div className="mt-5 space-y-3">
        {([[ "contact_name","Contact name *"],["company_name","Company name"],["email","Business email *"],["country","Country *"],["city","City"],["phone","Phone"],["whatsapp","WhatsApp"]] as const).map(([key,label])=><label key={key} className="block text-xs font-semibold text-slate-600">{label}
          <input required={["contact_name","email","country"].includes(key)} type={key==="email"?"email":"text"} maxLength={254} value={customer[key]} onChange={event=>setCustomer(current=>({...current,[key]:event.target.value}))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"/>
        </label>)}
        <label className="hidden" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={event=>setHoneypot(event.target.value)}/></label>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy||!lines.length||products.length!==lines.length} className="mt-6 w-full rounded-md bg-[#a3e635] px-5 py-4 text-sm font-black text-[#07111f] transition hover:bg-[#07111f] hover:text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? "GENERATING QUOTATION…" : "SUBMIT & EMAIL QUOTATION ↗"}</button>
      <p className="mt-3 text-[10px] leading-5 text-slate-400">By submitting, you request a quotation and agree that YOUJIU may contact you about this business request. Your details will be stored in our CRM for quotation and follow-up purposes.</p>
    </section>
  </form>;
}
