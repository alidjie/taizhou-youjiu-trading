"use client";
import { useState } from "react";
type Props={category:string;productName:string;title:string;submitLabel:string;locale:string};
export default function ProductDetailInquiry({category,productName,title,submitLabel,locale}:Props){
 const [form,setForm]=useState({name:"",email:"",company:"",country:"",whatsapp:"",quantity:"",message:""});
 const [status,setStatus]=useState<"idle"|"sending"|"success"|"error">("idle");
 const [error,setError]=useState("");
 const zh=locale==="zh"||locale==="zh-CN"||locale==="zh-TW";
 const t=zh?{eyebrow:"产品询价",name:"姓名",email:"商务邮箱",company:"公司名称",country:"国家 / 地区",whatsapp:"WhatsApp / 电话",quantity:"预计采购数量",category:"产品类别",product:"关注产品",message:"具体需求",placeholder:"请说明目标市场、配置要求、预计采购数量及其他需求。",sending:"正在提交…",success:"询价已提交，我们的销售团队将尽快联系您。",failure:"提交失败，请稍后重试。",privacy:"您的信息仅用于处理本次业务咨询。"}:{eyebrow:"REQUEST INFORMATION",name:"Full Name *",email:"Business Email *",company:"Company Name",country:"Country / Region",whatsapp:"WhatsApp / Phone",quantity:"Estimated Quantity",category:"Product Category",product:"Product Interest",message:"Your Requirements *",placeholder:"Tell us your target market, required configuration, estimated quantity and other requirements.",sending:"Submitting…",success:"Your inquiry has been submitted. Our sales team will contact you shortly.",failure:"Submission failed. Please try again.",privacy:"Your information will only be used to respond to this business inquiry."};
 const change=(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setForm(v=>({...v,[e.target.name]:e.target.value}));
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setStatus("sending");setError("");try{const r=await fetch("/api/inquiries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,product_category:category,product_name:productName,website:""})});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||t.failure);setStatus("success");setForm({name:"",email:"",company:"",country:"",whatsapp:"",quantity:"",message:""});}catch(err){setError(err instanceof Error?err.message:t.failure);setStatus("error");}}
 const fields:Array<[keyof typeof form,string,boolean,string]>=[["name",t.name,true,"text"],["email",t.email,true,"email"],["company",t.company,false,"text"],["country",t.country,false,"text"],["whatsapp",t.whatsapp,false,"text"],["quantity",t.quantity,false,"text"]];
 return <form onSubmit={submit} className="rounded-xl border border-white/10 bg-[#0c1928] p-5 sm:p-7">
  <div className="mb-5 text-[10px] font-black tracking-[.2em] text-[#a3e635]">{t.eyebrow}</div><h3 className="mb-6 text-xl font-black text-white">{title}</h3>
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
   {fields.map(([name,label,required,type])=><label key={name} className="block text-[10px] font-bold text-slate-400">{label}<input name={name} type={type} required={required} value={form[name]} onChange={change} className="mt-2 w-full rounded-md border border-white/15 bg-[#07111f] px-3 py-3 text-xs text-white outline-none placeholder:text-slate-600 focus:border-[#a3e635]"/></label>)}
   <label className="block text-[10px] font-bold text-slate-400">{t.category}<input readOnly value={category.replace(/-/g," ")} className="mt-2 w-full rounded-md border border-white/10 bg-[#07111f] px-3 py-3 text-xs capitalize text-slate-300"/></label>
   <label className="block text-[10px] font-bold text-slate-400">{t.product}<input readOnly value={productName} className="mt-2 w-full rounded-md border border-white/10 bg-[#07111f] px-3 py-3 text-xs text-slate-300"/></label>
   <label className="block text-[10px] font-bold text-slate-400 sm:col-span-2">{t.message}<textarea name="message" required minLength={5} rows={4} value={form.message} onChange={change} placeholder={t.placeholder} className="mt-2 w-full resize-y rounded-md border border-white/15 bg-[#07111f] px-3 py-3 text-xs leading-6 text-white outline-none placeholder:text-slate-600 focus:border-[#a3e635]"/></label>
  </div>
  <button type="submit" disabled={status==="sending"} className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-[#a3e635] px-5 py-3 text-xs font-black text-[#07111f] transition hover:bg-[#b7f34c] disabled:opacity-60">{status==="sending"?t.sending:submitLabel}<span aria-hidden="true">↗</span></button>
  {status==="success"&&<p role="status" className="mt-4 text-xs text-[#a3e635]">{t.success}</p>}{status==="error"&&<p role="alert" className="mt-4 text-xs text-red-400">{error}</p>}<p className="mt-4 text-[9px] leading-5 text-slate-500">{t.privacy}</p>
 </form>;
}
