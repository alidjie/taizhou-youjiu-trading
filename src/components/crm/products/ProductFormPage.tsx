"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ProductMediaPicker from "../ProductMediaPicker";
import ProductWebsiteWorkflow from "./ProductWebsiteWorkflow";
import type { CmsMarketingBlock } from "../../../lib/cms";
import { useCRMAuth } from "../auth/CRMAuthProvider";
import { loadProductWorkspace, type CRMProduct } from "./productService";

type Draft = { name:string; model_code:string; category:string; factory_id:string; short_description:string; description:string; hero_image:string; gallery_text:string; specifications_text:string; features_text:string; certifications_text:string; seo_title:string; seo_description:string; skd_price_usd:string; skd_price_cny:string; ckd_price_usd:string; ckd_price_cny:string; packing_quantity_40hq:string; featured:boolean; sort_order:string; custom_attributes_text:string };
const emptyDraft:Draft={name:"",model_code:"",category:"electric-motorcycles",factory_id:"",short_description:"",description:"",hero_image:"",gallery_text:"",specifications_text:"",features_text:"",certifications_text:"",seo_title:"",seo_description:"",skd_price_usd:"",skd_price_cny:"",ckd_price_usd:"",ckd_price_cny:"",packing_quantity_40hq:"",featured:false,sort_order:"0",custom_attributes_text:"{}"};
const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-lime-500";
const lines=(value:string)=>value.split(/\r?\n/).map(item=>item.trim()).filter(Boolean);
const slug=(value:string)=>value.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");

export default function ProductFormPage({ productId }: { productId?: string }) {
  const router=useRouter();
  const {profile,authReady,authError,login,logout,req,token,userId}=useCRMAuth();
  const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [loginBusy,setLoginBusy]=useState(false);
  const [draft,setDraft]=useState<Draft>(emptyDraft);const [factories,setFactories]=useState<Array<{id:string;name:string;status:string}>>([]);
  const [existing,setExisting]=useState<CRMProduct|null>(null);const [marketingBlocks,setMarketingBlocks]=useState<CmsMarketingBlock[]>([]);
  const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
  const [picker,setPicker]=useState<"hero"|"gallery"|"block"|null>(null);const [blockTargetId,setBlockTargetId]=useState("");const [aiBusy,setAiBusy]=useState(false);
  const isEdit=Boolean(productId);

  useEffect(()=>{
    if(!profile)return;
    let active=true;
    void loadProductWorkspace(req,profile).then(data=>{
      if(!active)return;
      setFactories(data.factories);
      if(productId){
        const product=data.products.find(item=>item.id===productId);
        if(!product)throw new Error("产品不存在，或当前账号无权访问。");
        if(profile.role==="factory"&&product.factory_id!==profile.factory_id)throw new Error("当前工厂账号无权编辑其他工厂的产品。");
        setExisting(product);
        const price=data.prices.find(item=>item.product_id===productId);
        const website=data.websiteRecords.find(item=>item.product_id===productId);
        setMarketingBlocks(Array.isArray(website?.draft_content?.marketing_blocks)?website.draft_content.marketing_blocks as CmsMarketingBlock[]:[]);
        setDraft({
          name:product.name||"",model_code:product.model_code||"",category:product.category||"electric-motorcycles",factory_id:product.factory_id||"",
          short_description:product.short_description||"",description:product.description||"",hero_image:product.hero_image||product.image||"",
          gallery_text:(product.gallery||[]).join("\n"),specifications_text:Object.entries(product.specifications||{}).map(([key,value])=>key+": "+value).join("\n"),
          features_text:(product.features||[]).join("\n"),certifications_text:(product.certifications||[]).join("\n"),seo_title:product.seo_title||"",seo_description:product.seo_description||"",
          skd_price_usd:price?.skd_price_usd==null?"":String(price.skd_price_usd),skd_price_cny:price?.skd_price_cny==null?"":String(price.skd_price_cny),
          ckd_price_usd:price?.ckd_price_usd==null?"":String(price.ckd_price_usd),ckd_price_cny:price?.ckd_price_cny==null?"":String(price.ckd_price_cny),
          packing_quantity_40hq:price?.packing_quantity_40hq==null?"":String(price.packing_quantity_40hq),featured:Boolean(product.featured),sort_order:String(product.sort_order??0),
          custom_attributes_text:JSON.stringify(product.custom_attributes||{},null,2)
        });
      }else if(profile.role==="factory"&&profile.factory_id){setDraft(value=>({...value,factory_id:profile.factory_id||""}));}
    }).catch(cause=>setError(cause instanceof Error?cause.message:"产品资料加载失败。")).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[profile,req,productId]);

  async function handleLogin(event:React.FormEvent){event.preventDefault();setLoginBusy(true);setError("");try{await login(email,password);setPassword("");}catch(cause){setError(cause instanceof Error?cause.message:"登录失败。");}finally{setLoginBusy(false);}}

  async function generateCopy(){
    if(!draft.name.trim()){setError("请先填写产品名称。");return;}
    setAiBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/products/generate-copy",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({product:{name:draft.name,model_code:draft.model_code,category:draft.category,short_description:draft.short_description,description:draft.description,specifications:lines(draft.specifications_text),features:lines(draft.features_text),certifications:lines(draft.certifications_text),hero_image:draft.hero_image,gallery:lines(draft.gallery_text)},target:"all"})});
      const data=await response.json() as {generated?:{short_description?:string;description?:string;features?:string[];seo_title?:string;seo_description?:string;marketing_blocks?:CmsMarketingBlock[]};error?:string};
      if(!response.ok||!data.generated)throw new Error(data.error||"AI 内容生成失败。");
      const generated=data.generated;
      setDraft(value=>({...value,short_description:generated.short_description||value.short_description,description:generated.description||value.description,features_text:Array.isArray(generated.features)?generated.features.join("\n"):value.features_text,seo_title:generated.seo_title||value.seo_title,seo_description:generated.seo_description||value.seo_description}));
      if(Array.isArray(generated.marketing_blocks)&&generated.marketing_blocks.length)setMarketingBlocks(generated.marketing_blocks);
      setNotice("AI 已生成产品文案和 SEO 草稿，请逐项核实后保存。");
    }catch(cause){setError(cause instanceof Error?cause.message:"AI 内容生成失败。");}finally{setAiBusy(false);}
  }

  async function save(event:React.FormEvent){
    event.preventDefault();if(!profile)return;
    setBusy(true);setError("");setNotice("");
    try{
      const factoryId=profile.role==="factory"?profile.factory_id:draft.factory_id;
      if(!factoryId)throw new Error("请选择所属工厂。");
      if(!lines(draft.name).length)throw new Error("产品名称不能为空。");
      const specs=Object.fromEntries(lines(draft.specifications_text).map(line=>{const index=line.indexOf(":");return index<0?[line,""]:[line.slice(0,index).trim(),line.slice(index+1).trim()];}).filter(([key])=>Boolean(key)));
      const prices={skd_price_usd:draft.skd_price_usd||null,skd_price_cny:draft.skd_price_cny||null,ckd_price_usd:draft.ckd_price_usd||null,ckd_price_cny:draft.ckd_price_cny||null,packing_quantity_40hq:draft.packing_quantity_40hq||null};
      if(!Object.values(prices).some(value=>value!==null))throw new Error("至少填写一项 SKD/CKD 价格或 40HQ 装箱量。");
      const id=productId||crypto.randomUUID();
      const image=draft.hero_image.trim()||null;const gallery=lines(draft.gallery_text);
      let custom:Record<string,unknown>={};
      try{const parsed=JSON.parse(draft.custom_attributes_text||"{}");if(!parsed||Array.isArray(parsed)||typeof parsed!=="object")throw new Error();custom=parsed;}catch{throw new Error("自定义属性必须是有效 JSON 对象。");}
      const product={id,slug:slug(draft.model_code||draft.name)||id,name:draft.name.trim(),model_code:draft.model_code.trim()||null,category:draft.category,factory_id:factoryId,published:existing?.published??false,hero_image:image,image,gallery,specs:Object.entries(specs).map(([key,value])=>key+": "+value),features:lines(draft.features_text),specifications:specs,certifications:lines(draft.certifications_text),short_description:draft.short_description.trim()||null,description:draft.description.trim()||null,seo_title:draft.seo_title.trim()||null,seo_description:draft.seo_description.trim()||null,featured:draft.featured,sort_order:Number(draft.sort_order)||0,custom_attributes:custom};
      if(productId){
        const patch={...product};delete (patch as Record<string,unknown>).id;
        await req("products?id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({...patch,updated_at:new Date().toISOString()})});
        await req("crm_product_prices?on_conflict=product_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({...prices,product_id:id,factory_id:factoryId,updated_by:userId})});
      }else{
        const created=await req<string>("rpc/crm_create_product_with_prices",{method:"POST",body:JSON.stringify({p_product:product,p_prices:prices})});
        if(created&&created!==id)throw new Error("数据库返回的产品 ID 与提交 ID 不一致，已停止后续保存，请联系管理员核查。");
      }
      if(profile.role!=="factory"){
        const folders=await req<Array<{id:string}>>("crm_media_folders?select=id&product_id=eq."+encodeURIComponent(id)+"&limit=1");
        let folderId=folders[0]?.id;
        if(!folderId){const created=await req<Array<{id:string}>>("crm_media_folders?select=id",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({product_id:id,folder_name:(draft.model_code||draft.name).trim(),model_code:draft.model_code.trim()||null})});folderId=created[0]?.id;}
        if(folderId){const urls=Array.from(new Set([image,...gallery].filter((url):url is string=>Boolean(url&&url.startsWith("https://img.almcp.com/")))));for(const url of urls){const assets=await req<Array<{id:string}>>("crm_media_assets?select=id&public_url=eq."+encodeURIComponent(url)+"&limit=1");if(assets[0])await req("crm_media_assets?id=eq."+encodeURIComponent(assets[0].id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({folder_id:folderId,image_role:url===image?"hero":"detail"})});}}
      }
      await req("rpc/crm_save_product_website_draft",{method:"POST",body:JSON.stringify({p_product_id:id,p_marketing_blocks:marketingBlocks})});
      setNotice("产品资料、价格及官网草稿已保存。");
      router.push("/crm/products/"+id);
    }catch(cause){setError(cause instanceof Error?cause.message:"产品保存失败。");}finally{setBusy(false);}
  }

  if(!authReady)return <main className="flex min-h-screen items-center justify-center bg-[#07111F] text-[#A3E635]">正在恢复 CRM 登录状态…</main>;
  if(profile?.role==="sales")return <main className="flex min-h-screen items-center justify-center bg-[#07111F] p-6 text-white"><div className="max-w-md rounded-xl border border-white/10 bg-[#101d2d] p-6"><h1 className="text-xl font-bold">无编辑权限</h1><p className="mt-2 text-sm text-slate-300">销售员账号仅可查看产品资料，不能新增或修改产品。</p><Link href="/crm/products" className="mt-4 inline-block rounded-lg bg-[#A3E635] px-4 py-2 font-bold text-[#07111F]">返回产品库</Link></div></main>;

  if(!profile)return <main className="flex min-h-screen items-center justify-center bg-[#07111F] px-4 text-white"><form onSubmit={handleLogin} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101d2d] p-7"><b className="tracking-widest text-[#A3E635]">YOUJIU CRM</b><h1 className="mt-3 text-2xl font-black">产品资料登录</h1>{(error||authError)&&<p className="mt-3 text-sm text-red-300">{error||authError}</p>}<input required placeholder="账号 / 邮箱" value={email} onChange={e=>setEmail(e.target.value)} className="mt-5 w-full rounded-lg border border-white/15 bg-[#07111F] p-3"/><input required type="password" placeholder="密码" value={password} onChange={e=>setPassword(e.target.value)} className="mt-3 w-full rounded-lg border border-white/15 bg-[#07111F] p-3"/><button disabled={loginBusy} className="mt-5 w-full rounded-lg bg-[#A3E635] p-3 font-bold text-[#07111F]">{loginBusy?"登录中…":"登录 CRM"}</button></form></main>;

  return <div className="min-h-screen bg-[#f3f6f8] text-slate-900"><aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-[#07111F] text-white lg:flex"><div className="border-b border-white/10 p-5"><b className="tracking-[.2em]">YOUJIU</b><p className="text-[10px] text-slate-400">TRADE CRM</p></div><nav className="flex-1 p-3"><Link href="/crm/products" className="block rounded-lg bg-[#A3E635] px-3 py-3 text-sm font-bold text-[#07111F]">产品库</Link></nav><div className="border-t border-white/10 p-4"><div className="text-sm font-semibold">{profile.full_name}</div><button onClick={()=>void logout()} className="mt-3 w-full rounded-lg border border-white/20 px-3 py-2 text-sm">退出登录</button></div></aside>
    <main className="mx-auto max-w-5xl space-y-5 p-4 lg:ml-64 lg:p-7"><div className="flex items-center justify-between gap-3"><div><p className="text-xs text-slate-400">YOUJIU / CRM / PRODUCTS / {isEdit?"EDIT":"NEW"}</p><h1 className="text-2xl font-black">{isEdit?"编辑产品":"新增产品"}</h1></div><Link href={productId?"/crm/products/"+productId:"/crm/products"} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">取消返回</Link></div>
      {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}{notice&&<div role="status" className="rounded-lg border border-lime-200 bg-lime-50 p-3 text-sm text-lime-800">{notice}</div>}
      {loading?<div className="rounded-xl border bg-white p-8 text-center text-slate-500">正在加载产品资料…</div>:<form onSubmit={save} className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">基本资料</h2><p className="mt-1 text-xs text-slate-500">保存后生成独立产品档案，官网仍需审核并由管理员发布。</p></div><button type="button" disabled={aiBusy} onClick={()=>void generateCopy()} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{aiBusy?"生成中…":"AI 生成英文文案 / SEO"}</button></div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">产品名称<input required value={draft.name} onChange={e=>setDraft(v=>({...v,name:e.target.value}))} className={input+" mt-1"}/></label><label className="text-sm font-semibold">型号<input required value={draft.model_code} onChange={e=>setDraft(v=>({...v,model_code:e.target.value}))} className={input+" mt-1"}/></label><label className="text-sm font-semibold">产品分类<select value={draft.category} onChange={e=>setDraft(v=>({...v,category:e.target.value}))} className={input+" mt-1"}><option value="electric-motorcycles">Electric Motorcycles</option><option value="electric-bicycles">Electric Bicycles</option><option value="electric-motors">Electric Motors</option><option value="suspension-systems">Suspension Systems</option></select></label><label className="text-sm font-semibold">所属工厂<select required disabled={profile.role==="factory"} value={profile.role==="factory"?(profile.factory_id||""):draft.factory_id} onChange={e=>setDraft(v=>({...v,factory_id:e.target.value}))} className={input+" mt-1"}><option value="">请选择工厂</option>{factories.filter(f=>f.status==="active"&&(profile.role!=="factory"||f.id===profile.factory_id)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="text-sm font-semibold sm:col-span-2">简短介绍<textarea value={draft.short_description} onChange={e=>setDraft(v=>({...v,short_description:e.target.value}))} rows={2} className={input+" mt-1"}/></label><label className="text-sm font-semibold sm:col-span-2">详细描述<textarea value={draft.description} onChange={e=>setDraft(v=>({...v,description:e.target.value}))} rows={5} className={input+" mt-1"}/></label></div>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold">产品图片资产</h2><div className="mt-3 grid gap-4 sm:grid-cols-2"><div><p className="mb-2 text-sm font-semibold">主图</p>{draft.hero_image&&<img src={draft.hero_image} alt="产品主图" className="mb-2 h-40 w-full rounded-lg bg-slate-100 object-contain"/>}<button type="button" onClick={()=>setPicker("hero")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">从 R2 图片资产库选择主图</button></div><div><p className="mb-2 text-sm font-semibold">产品图库（每行一个 URL）</p><textarea readOnly value={draft.gallery_text} rows={5} className={input}/><button type="button" onClick={()=>setPicker("gallery")} className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm">从 R2 图片资产库选择多张图片</button></div></div></section>
        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold">技术参数与配置</h2><div className="mt-3 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold sm:col-span-2">技术参数（每行：参数名: 参数值）<textarea value={draft.specifications_text} onChange={e=>setDraft(v=>({...v,specifications_text:e.target.value}))} rows={7} placeholder={"Motor Power: 1500W\nBattery: 72V 32Ah\nMax Speed: 55 km/h"} className={input+" mt-1"}/></label><label className="text-sm font-semibold">产品卖点（每行一项）<textarea value={draft.features_text} onChange={e=>setDraft(v=>({...v,features_text:e.target.value}))} rows={5} className={input+" mt-1"}/></label><label className="text-sm font-semibold">认证信息（每行一项）<textarea value={draft.certifications_text} onChange={e=>setDraft(v=>({...v,certifications_text:e.target.value}))} rows={5} className={input+" mt-1"}/></label><label className="text-sm font-semibold sm:col-span-2">自定义属性 JSON<textarea value={draft.custom_attributes_text} onChange={e=>setDraft(v=>({...v,custom_attributes_text:e.target.value}))} rows={4} className={input+" mt-1"}/></label></div></section>
        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold">价格与装柜信息</h2><div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{([["SKD USD","skd_price_usd"],["SKD CNY","skd_price_cny"],["CKD USD","ckd_price_usd"],["CKD CNY","ckd_price_cny"],["40HQ 装箱量","packing_quantity_40hq"]] as const).map(([label,key])=><label key={key} className="text-sm font-semibold">{label}<input type="number" min="0" step="0.01" value={draft[key]} onChange={e=>setDraft(v=>({...v,[key]:e.target.value}))} className={input+" mt-1"}/></label>)}</div></section>
        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold">SEO / GEO 内容</h2><div className="mt-3 grid gap-4"><label className="text-sm font-semibold">SEO Title<input value={draft.seo_title} onChange={e=>setDraft(v=>({...v,seo_title:e.target.value}))} maxLength={70} className={input+" mt-1"}/></label><label className="text-sm font-semibold">Meta Description<textarea value={draft.seo_description} onChange={e=>setDraft(v=>({...v,seo_description:e.target.value}))} maxLength={180} rows={3} className={input+" mt-1"}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.featured} onChange={e=>setDraft(v=>({...v,featured:e.target.checked}))}/>设为精选产品</label></div></section>
        <ProductWebsiteWorkflow productId={productId} token={token} profile={profile} req={req} draft={draft} setDraft={setDraft} blocks={marketingBlocks} setBlocks={setMarketingBlocks} onPickImage={blockId=>{setBlockTargetId(blockId);setPicker("block");}}/>
        <div className="flex flex-wrap justify-end gap-3"><Link href={productId?"/crm/products/"+productId:"/crm/products"} className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm">取消</Link><button disabled={busy||loading} className="rounded-lg bg-[#A3E635] px-6 py-3 text-sm font-bold text-[#07111F] disabled:opacity-50">{busy?"保存中…":"保存产品资料"}</button></div>
      </form>}
      {picker&&<ProductMediaPicker token={token} multiple={picker==="gallery"} initialUrls={picker==="hero"?(draft.hero_image?[draft.hero_image]:[]):picker==="gallery"?lines(draft.gallery_text):(marketingBlocks.find(block=>block.id===blockTargetId)?.content.image_url?[marketingBlocks.find(block=>block.id===blockTargetId)!.content.image_url]:[])} onClose={()=>setPicker(null)} onConfirm={urls=>{if(picker==="hero")setDraft(v=>({...v,hero_image:urls[0]||""}));else if(picker==="gallery")setDraft(v=>({...v,gallery_text:urls.join("\n")}));else setMarketingBlocks(rows=>rows.map(block=>block.id===blockTargetId?{...block,content:{...block.content,image_url:urls[0]||""}}:block));setPicker(null);}}/>}
    </main></div>;
}
