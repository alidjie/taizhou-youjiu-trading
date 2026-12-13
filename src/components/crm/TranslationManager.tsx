"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { productCategories } from "../../data/company";
import { homeStaticCopy } from "../../lib/home-copy";
import { productStaticCopy } from "../../lib/product-copy";
import { blogStaticCopy } from "../../lib/blog-copy";
import { faqStaticCopy } from "../../lib/faq-copy";
import { faqListStaticCopy } from "../../lib/faq-list-copy";
import { contactStaticCopy } from "../../lib/contact-copy";
import { inquiryStaticCopy } from "../../lib/inquiry-copy";
import { categoryStaticCopy } from "../../lib/category-copy";
import { publicCopy } from "../../lib/public-copy";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const languages = [{id:"fr",name:"Français",enabled:true},{id:"de",name:"Deutsch",enabled:true},{id:"es",name:"Español",enabled:true},{id:"ar",name:"العربية",enabled:true},{id:"ru",name:"Русский",enabled:true},{id:"pt",name:"Português",enabled:true}];
const batchGroups = [
  {id:"home",label:"首页文案"},
  {id:"navigation",label:"导航 / Header / Footer"},
  {id:"category",label:"产品分类"},
  {id:"product",label:"产品详情（已发布 / 草稿）"},
  {id:"blog",label:"全部已发布 Blog（含历史文章）"},
  {id:"faq",label:"FAQ 问答（英文源内容）"}
] as const;
type BatchGroup = typeof batchGroups[number]["id"];
type BatchResult = {key:string;label:string;locale:string;status:"published"|"draft"|"skipped"|"failed";message?:string};
type BatchSource = {entity_type:string;entity_id:string;label:string;source:Record<string,unknown>;publish?:boolean};
function stableStringify(value:unknown):string { if(Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`; if(value&&typeof value==="object") return `{${Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>`${JSON.stringify(key)}:${stableStringify(item)}`).join(",")}}`; return JSON.stringify(value); }

type Row = { id:string; entity_type:string; entity_id:string; locale:string; source_content:Record<string,unknown>; translated_content:Record<string,unknown>; status:string; is_human_edited?:boolean; updated_at:string };
type ProductOption = { id:string; name:string; model_code:string|null; slug:string };
type ContentOption = { key:string; page:string; label:string };
type BlogOption = { id:string; title:string; slug:string; excerpt:string; category:string|null; tags:string[]|null; author:string|null; seo_title:string|null; seo_description:string|null };

export default function TranslationManager({accessToken}:{accessToken:string}) {
  const [rows,setRows]=useState<Row[]>([]);
  const [productOptions,setProductOptions]=useState<ProductOption[]>([]);
  const [contentOptions,setContentOptions]=useState<ContentOption[]>([]);
  const [blogOptions,setBlogOptions]=useState<BlogOption[]>([]);
  const [locale,setLocale]=useState("fr");
  const [entityType,setEntityType]=useState("site_content");
  const [entityId,setEntityId]=useState("home.hero");
  const [source,setSource]=useState(`{
  "eyebrow": "YOUR GLOBAL MOBILITY & COMPONENTS PARTNER",
  "headline_before": "MOVE THE",
  "headline_accent": "FUTURE",
  "headline_after": "FORWARD.",
  "body": "Electric mobility products and industrial components for global distributors and OEM partners."
}`);
  const [translated,setTranslated]=useState("");
  const [status,setStatus]=useState("draft");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [batchGroupsSelected,setBatchGroupsSelected]=useState<BatchGroup[]>(["home","navigation","category","product","blog"]);
  const [batchLocales,setBatchLocales]=useState<string[]>(["fr","de","es","ar","ru","pt"]);
  const [batchRunning,setBatchRunning]=useState(false);
  const [batchProgress,setBatchProgress]=useState({done:0,total:0,current:""});
  const [batchResults,setBatchResults]=useState<BatchResult[]>([]);
  const [batchMessage,setBatchMessage]=useState("");
  const batchStopRef=useRef(false);

  const load=useCallback(async(access:string)=>{
    const headers={apikey:KEY,Authorization:`Bearer ${access}`};
    const [translationsResponse,productsResponse,contentResponse,blogsResponse]=await Promise.all([
      fetch(`${API}/rest/v1/site_translations?select=*&order=updated_at.desc&limit=2000`,{headers}),
      fetch(`${API}/rest/v1/products?select=id,name,model_code,slug&order=name.asc&limit=1000`,{headers}),
      fetch(`${API}/rest/v1/site_content?select=key,page,label&order=page.asc,sort_order.asc&limit=500`,{headers}),
      fetch(`${API}/rest/v1/blog_posts?select=id,title,slug,excerpt,category,tags,author,seo_title,seo_description&order=title.asc&limit=1000`,{headers})
    ]);
    for(const response of [translationsResponse,productsResponse,contentResponse,blogsResponse]) {
      if(!response.ok) throw new Error(await response.text());
    }
    setRows(await translationsResponse.json());
    setProductOptions(await productsResponse.json());
    setContentOptions(await contentResponse.json());
    setBlogOptions(await blogsResponse.json());
  },[]);

  useEffect(()=>{let alive=true;if(accessToken){void load(accessToken).catch(e=>{if(alive)setError(e instanceof Error?e.message:"读取翻译记录失败。");});}else{setError("CRM 登录凭证不可用，请重新登录。");}return()=>{alive=false;};},[accessToken,load]);

  async function loadSource() {
    setBusy(true); setError(""); setMessage("");
    try {
      if (entityType === "category") {
        const sourceRecord = productCategories.find(category => category.id === entityId);
        if (!sourceRecord) {
          throw new Error("产品分类 ID 不正确。请从内容 ID 下拉列表选择有效分类，或切换到“页面文案模块”。");
        }
        setSource(JSON.stringify({ name: sourceRecord.name, description: sourceRecord.description, image: sourceRecord.image }, null, 2));
      } else if (entityType === "blog") {
        const sourceRecord = blogOptions.find(post => post.id === entityId);
        if (!sourceRecord) throw new Error("请选择一个有效的 Blog 文章。");
        const response = await fetch(`${API}/rest/v1/blog_posts?select=content&id=eq.${encodeURIComponent(entityId)}&limit=1`, { headers: { apikey: KEY, Authorization: `Bearer ${accessToken}` } });
        if (!response.ok) throw new Error(await response.text());
        const articleRows = await response.json();
        if (!articleRows.length) throw new Error("没有找到该 Blog 正文。");
        setSource(JSON.stringify({
          title: sourceRecord.title, excerpt: sourceRecord.excerpt, content: articleRows[0].content,
          category: sourceRecord.category, tags: sourceRecord.tags, author: sourceRecord.author,
          seo_title: sourceRecord.seo_title, seo_description: sourceRecord.seo_description
        }, null, 2));
      } else {
        const table = entityType === "site_content" ? "site_content" : "products";
        const select = entityType === "site_content" ? "content" : "name,model_code,short_description,description,specifications,features,certifications,seo_title,seo_description";
        const filter = entityType === "site_content" ? `key=eq.${encodeURIComponent(entityId)}` : `id=eq.${encodeURIComponent(entityId)}`;
        const response = await fetch(`${API}/rest/v1/${table}?select=${select}&${filter}&limit=1`, { headers: { apikey: KEY, Authorization: `Bearer ${accessToken}` } });
        if (!response.ok) throw new Error(await response.text());
        const records = await response.json();
        if (!records.length) throw new Error("没有找到该内容。请核对内容 ID，或直接在左侧粘贴英文 JSON。");
        setSource(JSON.stringify(entityType === "site_content" ? records[0].content : records[0], null, 2));
      }
      setTranslated("");
      setStatus("draft");
      setMessage("已加载英文原文。现在可以执行 AI 自动翻译。");
    } catch(e) { setError(e instanceof Error ? e.message : "读取英文原文失败"); }
    finally { setBusy(false); }
  }

  async function translate() {
    setBusy(true);setError("");setMessage("");
    try {
      const parsed=JSON.parse(source);
      if(!accessToken) throw new Error("CRM 登录凭证不可用，请重新登录。");
      const response=await fetch("/api/translations/translate",{
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:`Bearer ${accessToken}`},
        body:JSON.stringify({locale,source:parsed,accessToken})
      });
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"自动翻译失败");
      setTranslated(JSON.stringify(result.translated,null,2));
      setStatus("draft");
      setMessage("AI 翻译已生成并通过结构及关键参数校验。可以进行人工修改、保存草稿或发布。");
    } catch(e) {setError(e instanceof Error?e.message:"翻译失败");}
    finally {setBusy(false);}
  }

  async function reviewTranslation() {
    setBusy(true);setError("");setMessage("");
    try {
      const sourceObject=JSON.parse(source);
      const translatedObject=JSON.parse(translated);
      if(!accessToken) throw new Error("CRM 登录凭证不可用，请重新登录。");
      const response=await fetch("/api/translations/translate",{
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:`Bearer ${accessToken}`},
        body:JSON.stringify({locale,source:sourceObject,translated:translatedObject,mode:"review"})
      });
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"AI 质量检查失败");
      setTranslated(JSON.stringify(result.translated,null,2));
      setMessage("AI 已完成译文质量检查与修订。请检查修改结果，再保存草稿或发布。");
    } catch(e) {setError(e instanceof Error?e.message:"AI 质量检查失败");}
    finally {setBusy(false);}
  }

  async function save(publish:boolean) {
    setBusy(true);setError("");setMessage("");
    try {
      const sourceObject=JSON.parse(source);
      const translatedObject=JSON.parse(translated);
      const response=await fetch(`${API}/rest/v1/site_translations?on_conflict=entity_type,entity_id,locale`,{
        method:"POST",
        headers:{apikey:KEY,Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=representation"},
        body:JSON.stringify({entity_type:entityType,entity_id:entityId,locale,source_content:sourceObject,translated_content:translatedObject,status:publish?"published":"draft",is_human_edited:true,translation_origin:"human",human_edited_at:new Date().toISOString(),published_at:publish?new Date().toISOString():null,updated_at:new Date().toISOString()})
      });
      if(!response.ok) throw new Error(await response.text());
      setStatus(publish?"published":"draft");
      await load(accessToken);
      setMessage(publish?"翻译已发布到对应语言页面。":"翻译草稿已保存。");
    } catch(e) {setError(e instanceof Error?e.message:"保存失败");}
    finally {setBusy(false);}
  }

  function toggleBatchGroup(group:BatchGroup) {
    setBatchGroupsSelected(current=>current.includes(group)?current.filter(x=>x!==group):[...current,group]);
  }

  function toggleBatchLocale(target:string) {
    if (!languages.find(x=>x.id===target)?.enabled) return;
    setBatchLocales(current=>current.includes(target)?current.filter(x=>x!==target):[...current,target]);
  }

  async function runBatch() {
    if (!accessToken) { setError("CRM 登录凭证不可用，请重新登录。"); return; }
    if (!batchGroupsSelected.length || !batchLocales.length) { setError("请至少选择一个内容范围和一种目标语言。"); return; }
    setBatchRunning(true); batchStopRef.current=false; setBatchResults([]); setBatchMessage(""); setError("");
    try {
      const headers={apikey:KEY,Authorization:`Bearer ${accessToken}`};
      const [siteResponse,productMetaResponse,productContentResponse,blogResponse,faqResponse]=await Promise.all([
        fetch(`${API}/rest/v1/site_content?select=key,page,label,content,published&published=eq.true&order=page.asc,sort_order.asc&limit=1000`,{headers,cache:"no-store"}),
        fetch(`${API}/rest/v1/products?select=id,published&limit=1000`,{headers,cache:"no-store"}),
        fetch(`${API}/rest/v1/product_website_content?select=product_id,draft_content,published_content,is_published&limit=1000`,{headers,cache:"no-store"}),
        fetch(`${API}/rest/v1/blog_posts?select=id,title,slug,excerpt,content,category,tags,author,seo_title,seo_description,status,featured,published_at&status=eq.published&order=published_at.desc&limit=1000`,{headers,cache:"no-store"}),
        fetch(`${API}/rest/v1/faqs?select=id,slug,question,answer,category,product_categories,keywords,locale,sources,featured,sort_order,updated_at,created_at&status=eq.published&locale=eq.en&order=sort_order.asc&limit=1000`,{headers,cache:"no-store"})
      ]);
      for (const response of [siteResponse,productMetaResponse,productContentResponse,blogResponse,faqResponse]) if(!response.ok) throw new Error(await response.text());
      const siteRows=await siteResponse.json() as Array<{key:string;page:string;label:string;content:Record<string,unknown>;published:boolean}>;
      const productMeta=await productMetaResponse.json() as Array<{id:string;published:boolean}>;
      const productContent=await productContentResponse.json() as Array<{product_id:string;draft_content:Record<string,unknown>|null;published_content:Record<string,unknown>|null;is_published:boolean}>;
      const blogs=await blogResponse.json() as Array<Record<string,unknown>&{id:string;title:string;slug:string;featured?:boolean}>;
      const faqs=await faqResponse.json() as Array<Record<string,unknown>&{id:string;slug:string;question:string;answer:string}>;
      const sources:BatchSource[]=[];
      if(batchGroupsSelected.includes("home")) {
        sources.push({entity_type:"site_content",entity_id:"home.static",label:"首页 · 固定界面文案与电摩选型器",source:homeStaticCopy});
        siteRows.filter(row=>/home|homepage|landing/i.test(`${row.page} ${row.key}`)).forEach(row=>sources.push({entity_type:"site_content",entity_id:row.key,label:`首页 · ${row.label||row.key}`,source:row.content||{}}));
      }
      if(batchGroupsSelected.includes("navigation")) {
        sources.push({entity_type:"site_content",entity_id:"global.public.copy",label:"全站 · 通用界面文案（表单、筛选、按钮及提示）",source:publicCopy("en")});
        sources.push({entity_type:"site_content",entity_id:"contact.static.ui",label:"Contact · 固定界面文案",source:contactStaticCopy});
        sources.push({entity_type:"site_content",entity_id:"inquiry.static.ui",label:"Inquiry · 表单及弹窗固定文案",source:inquiryStaticCopy});
        siteRows.filter(row=>/navigation|header|footer|global|menu/i.test(`${row.page} ${row.key}`) && !/home|homepage/i.test(`${row.page} ${row.key}`)).forEach(row=>sources.push({entity_type:"site_content",entity_id:row.key,label:`全局文案 · ${row.label||row.key}`,source:row.content||{}}));
        sources.push({entity_type:"site_content",entity_id:"global.navigation",label:"导航 · Header / Main navigation",source:{nav:{"/":"Home","/products":"Products","/blog":"Blog","/faq":"FAQ","/about":"Track Order","/contact":"Contact","/inquiry":"Get a Quote"},quote:"Request a Quote",mainNav:"Main navigation",open:"Open navigation menu",close:"Close navigation menu"}});
        sources.push({entity_type:"site_content",entity_id:"global.footer",label:"Footer · 页脚文案",source:{description:"We connect global buyers with dependable electric mobility and industrial component manufacturing resources.",products:"PRODUCTS",contact:"GET IN TOUCH",sales:"International Sales",inquiry:"For OEM, wholesale and distribution enquiries.",tagline:"ENGINEERED FOR GLOBAL MOBILITY.",rights:"All rights reserved.",categories:{"electric-motorcycles":"Electric Motorcycles","electric-bicycles":"Electric Bicycles","electric-motors":"Electric Motors","suspension-systems":"Suspension Systems"}}});
      }
      if(batchGroupsSelected.includes("category")) {
        sources.push({entity_type:"site_content",entity_id:"category.static.ui",label:"产品分类 · 固定界面文案",source:categoryStaticCopy});
        productCategories.forEach(category=>sources.push({entity_type:"category",entity_id:category.id,label:`分类 · ${category.name}`,source:{name:category.name,description:category.description,image:category.image}}));
        siteRows.filter(row=>row.page==="products").forEach(row=>sources.push({entity_type:"site_content",entity_id:row.key,label:`产品页面文案 · ${row.label||row.key}`,source:row.content||{}}));
      }
      if(batchGroupsSelected.includes("product")) {
        sources.push({entity_type:"site_content",entity_id:"product.detail.ui",label:"产品详情 · 固定界面文案",source:productStaticCopy});
        const productMetaMap=new Map(productMeta.map(product=>[product.id,product]));
        productContent.forEach(record=>{
          const product=productMetaMap.get(record.product_id);
          const isPublic=Boolean(product?.published && record.is_published && record.published_content);
          const content=isPublic?record.published_content:record.draft_content||record.published_content;
          if(!content) return;
          const source={
            name:content.name,slug:content.slug,model_code:content.model_code,category:content.category,
            image:content.image,hero_image:content.hero_image,short_description:content.short_description,
            description:content.description,specs:content.specs,features:content.features,
            specifications:content.specifications,certifications:content.certifications,
            seo_title:content.seo_title,seo_description:content.seo_description,marketing_blocks:content.marketing_blocks
          };
          sources.push({entity_type:"product",entity_id:record.product_id,label:`产品 · ${String(content.name||record.product_id)}${content.model_code?` (${content.model_code})`:""}`,source,publish:isPublic});
        });
      }
      if(batchGroupsSelected.includes("blog")) {
        sources.push({entity_type:"site_content",entity_id:"blog.static.ui",label:"Blog · 固定界面文案",source:blogStaticCopy});
        // Translate every published English article, not only the previous 10-post sample.
        // This ensures older evergreen articles are not silently left in English.
        blogs.forEach(post=>sources.push({entity_type:"blog",entity_id:post.id,label:`Blog · ${post.title}`,source:{title:post.title,slug:post.slug,excerpt:post.excerpt,content:post.content,category:post.category,tags:post.tags,author:post.author,seo_title:post.seo_title,seo_description:post.seo_description}}));
        Array.from(new Set(blogs.map(post=>String(post.category||"").trim()).filter(Boolean))).forEach(category=>sources.push({entity_type:"blog_category",entity_id:category,label:`Blog分类 · ${category}`,source:{name:category}}));
      }
      if(batchGroupsSelected.includes("faq")) {
        sources.push({entity_type:"site_content",entity_id:"faq.static.ui",label:"FAQ详情 · 固定界面文案",source:faqStaticCopy});
        sources.push({entity_type:"site_content",entity_id:"faq.list.ui",label:"FAQ列表 · 固定界面文案",source:faqListStaticCopy});
        faqs.forEach(item=>sources.push({entity_type:"faq",entity_id:item.id,label:`FAQ · ${item.question}`,source:{slug:item.slug,question:item.question,answer:item.answer,category:item.category,product_categories:item.product_categories,keywords:item.keywords,sources:item.sources}}));
      }
      const uniqueSources=Array.from(new Map(sources.map(item=>[`${item.entity_type}:${item.entity_id}`,item])).values());
      if(!uniqueSources.length) throw new Error("所选范围没有找到已发布英文内容。请检查网站内容是否已发布，或调整内容范围。");
      const total=uniqueSources.length*batchLocales.length;
      const willPublish=uniqueSources.filter(item=>item.publish!==false).length*batchLocales.length;
      const willDraft=total-willPublish;
      if(!window.confirm(`本次任务将处理 ${uniqueSources.length} 项英文内容 × ${batchLocales.length} 种语言，共 ${total} 条翻译。通过校验的普通网站内容将直接发布；未发布的产品内容将保存为草稿（预计发布 ${willPublish} 条、保存草稿 ${willDraft} 条）。AI 调用可能产生模型费用。是否继续？`)) return;
      setBatchProgress({done:0,total,current:"正在读取已有翻译状态"});
      const existingResponse=await fetch(`${API}/rest/v1/site_translations?select=entity_type,entity_id,locale,source_content,status,is_human_edited&limit=10000`,{headers,cache:"no-store"});
      if(!existingResponse.ok) throw new Error(await existingResponse.text());
      const existing=await existingResponse.json() as Array<{entity_type:string;entity_id:string;locale:string;source_content:Record<string,unknown>;status:string;is_human_edited?:boolean}>;
      const existingMap=new Map(existing.map(row=>[`${row.entity_type}:${row.entity_id}:${row.locale}`,row]));
      let done=0, published=0, drafts=0, skipped=0, failed=0;
      for(const targetLocale of batchLocales) {
        for(const item of uniqueSources) {
          if(batchStopRef.current) break;
          const key=`${item.entity_type}:${item.entity_id}:${targetLocale}`;
          const old=existingMap.get(key);
          const expectedStatus=item.publish===false?"draft":"published";
          if(old?.is_human_edited || (old?.status===expectedStatus && stableStringify(old.source_content)===stableStringify(item.source))) {
            done++; skipped++;
            setBatchProgress({done,total,current:`${item.label} · ${targetLocale.toUpperCase()}（已发布，跳过）`});
            setBatchResults(current=>[...current,{key,label:item.label,locale:targetLocale,status:"skipped",message:old?.is_human_edited?"人工修改版本已锁定，自动任务不会覆盖":"原文未变化，保留现有翻译状态"}]);
            continue;
          }
          setBatchProgress({done,total,current:`${item.label} · ${targetLocale.toUpperCase()}`});
          try {
            const translationResponse=await fetch("/api/translations/translate",{
              method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${accessToken}`},
              body:JSON.stringify({locale:targetLocale,source:item.source})
            });
            const translation=await translationResponse.json();
            if(!translationResponse.ok) throw new Error(translation.error||"AI 初译失败");
            // Run a second localization QA/edit pass before persisting this language version.
            const reviewResponse=await fetch("/api/translations/translate",{
              method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${accessToken}`},
              body:JSON.stringify({locale:targetLocale,source:item.source,translated:translation.translated,mode:"review"})
            });
            const review=await reviewResponse.json();
            if(!reviewResponse.ok) throw new Error(review.error||"AI 翻译质量检查失败；该条内容未发布");
            const saveResponse=await fetch(`${API}/rest/v1/site_translations?on_conflict=entity_type,entity_id,locale`,{
              method:"POST",
              headers:{...headers,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=representation"},
              body:JSON.stringify({entity_type:item.entity_type,entity_id:item.entity_id,locale:targetLocale,source_content:item.source,translated_content:review.translated,status:expectedStatus,is_human_edited:false,translation_origin:"ai",human_edited_at:null,published_at:expectedStatus==="published"?new Date().toISOString():null,updated_at:new Date().toISOString()})
            });
            if(!saveResponse.ok) throw new Error(await saveResponse.text());
            if(expectedStatus==="published") published++; else drafts++; existingMap.set(key,{entity_type:item.entity_type,entity_id:item.entity_id,locale:targetLocale,source_content:item.source,status:expectedStatus});
            setBatchResults(current=>[...current,{key,label:item.label,locale:targetLocale,status:expectedStatus}]);
          } catch(e) {
            failed++;
            setBatchResults(current=>[...current,{key,label:item.label,locale:targetLocale,status:"failed",message:e instanceof Error?e.message:"翻译失败"}]);
          }
          done++; setBatchProgress({done,total,current:`${item.label} · ${targetLocale.toUpperCase()}`});
        }
        if(batchStopRef.current) break;
      }
      await load(accessToken);
      setBatchMessage(`批量任务结束：发布 ${published} 条，保存草稿 ${drafts} 条，跳过已完成 ${skipped} 条，失败 ${failed} 条。${batchGroupsSelected.includes("product")&&productContent.length===0?" 当前产品内容库没有可翻译记录。":""}${batchStopRef.current?" 已按要求停止，可再次运行续做。":""}`);
    } catch(e) {
      setError(e instanceof Error?e.message:"批量翻译任务失败。");
    } finally {
      setBatchRunning(false);
    }
  }

  function openRow(row:Row) {
    setEntityType(row.entity_type);setEntityId(row.entity_id);setLocale(row.locale);
    setSource(JSON.stringify(row.source_content,null,2));setTranslated(JSON.stringify(row.translated_content,null,2));setStatus(row.status);
    window.scrollTo({top:0,behavior:"smooth"});
  }

  return <main className="min-h-screen bg-[#f3f5f5] text-[#101923]">
    <header className="rounded-xl bg-[#07111F] p-5 text-white"><div className="text-[10px] tracking-[.2em] text-[#A3E635] font-black">WEBSITE ADMINISTRATION</div><h1 className="text-2xl font-black mt-1">多语言翻译管理</h1><p className="text-sm text-slate-300 mt-2">使用当前 CRM 管理员会话，不再单独登录 CMS。</p></header>
    <section className="max-w-7xl mx-auto px-5 pt-7">
      <div className="bg-white border border-slate-200 p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><div className="text-[10px] tracking-widest text-[#7ca51c] font-black">BATCH AI LOCALIZATION</div><h2 className="text-xl font-black mt-1">批量 AI 翻译任务</h2><p className="text-xs text-slate-500 mt-2">以英文原文为唯一基准，逐条执行 AI 初译与第二轮 AI 质量检查/修订，通过结构和技术参数校验后自动保存并发布对应语言版本。每条记录独立管理；中断后再次运行可续做。</p></div>
          <span className="text-[11px] px-3 py-2 bg-[#f3f7e9] text-[#526d1b]">Gemini · 逐条持久化 · 可续跑</span>
        </div>
        <div className="grid lg:grid-cols-2 gap-6 mt-5">
          <div><div className="text-xs font-bold mb-3">翻译内容范围</div><div className="grid sm:grid-cols-2 gap-2">{batchGroups.map(group=><label key={group.id} className="flex items-center gap-2 border border-slate-200 p-3 text-xs"><input type="checkbox" checked={batchGroupsSelected.includes(group.id)} disabled={batchRunning} onChange={()=>toggleBatchGroup(group.id)}/>{group.label}</label>)}</div></div>
          <div><div className="text-xs font-bold mb-3">目标语言（每种语言独立记录状态）</div><div className="grid sm:grid-cols-2 gap-2">{languages.map(language=><label key={language.id} className={`flex items-center gap-2 border p-3 text-xs ${language.enabled?"border-slate-200":"border-amber-200 bg-amber-50 text-amber-800"}`}><input type="checkbox" checked={batchLocales.includes(language.id)} disabled={batchRunning||!language.enabled} onChange={()=>toggleBatchLocale(language.id)}/>{language.name}</label>)}</div><p className="text-[11px] text-slate-500 mt-2">已取消简体中文。当前支持法语、德语、西班牙语、阿拉伯语、俄语和葡萄牙语。</p></div>
        </div>
        <div className="mt-4 grid sm:grid-cols-3 lg:grid-cols-6 gap-2">{languages.filter(language=>language.enabled).map(language=>{const languageRows=rows.filter(row=>row.locale===language.id);const live=languageRows.filter(row=>row.status==="published").length;const drafts=languageRows.filter(row=>row.status!=="published").length;return <div key={language.id} className="border border-slate-200 px-3 py-2"><div className="text-[10px] font-black">{language.id.toUpperCase()}</div><div className="text-[10px] text-emerald-700 mt-1">已发布 {live}</div><div className="text-[10px] text-amber-700">草稿 {drafts}</div></div>;})}</div>
        <div className="flex flex-wrap items-center gap-3 mt-5">
          <button type="button" disabled={batchRunning||!batchLocales.length||!batchGroupsSelected.length} onClick={()=>void runBatch()} className="bg-[#A3E635] text-[#07111F] px-5 py-3 text-xs font-black disabled:opacity-40">{batchRunning?"批量翻译处理中…":"AI 翻译 + AI 检查 + 自动保存发布"}</button>
          {batchRunning&&<button type="button" onClick={()=>{batchStopRef.current=true;setBatchMessage("正在完成当前单条翻译后停止…");}} className="border border-slate-300 px-5 py-3 text-xs font-bold">停止任务</button>}
          <span className="text-xs text-slate-500">失败记录不会覆盖原有已发布版本；修正原因后再次运行即可重试。</span>
        </div>
        {(batchRunning||batchProgress.total>0)&&<div className="mt-5">
          <div className="flex justify-between text-xs mb-2"><span className="font-bold">{batchProgress.current||"任务进度"}</span><span className="tabular-nums">{batchProgress.done}/{batchProgress.total}</span></div>
          <div className="h-2 bg-slate-100 overflow-hidden"><div className="h-full bg-[#A3E635] transition-all" style={{width:`${batchProgress.total?Math.round(batchProgress.done/batchProgress.total*100):0}%`}}/></div>
        </div>}
        {batchMessage&&<p role="status" className="mt-4 p-3 bg-emerald-50 text-emerald-800 text-sm">{batchMessage}</p>}
        {batchResults.length>0&&<div className="mt-4 border border-slate-200 max-h-64 overflow-auto"><div className="grid grid-cols-[minmax(0,1fr)_65px_70px] gap-2 px-3 py-2 bg-slate-50 text-[10px] font-bold sticky top-0"><span>内容</span><span>语言</span><span>状态</span></div>{batchResults.slice().reverse().map((result,index)=><div key={result.key+index} className="grid grid-cols-[minmax(0,1fr)_65px_70px] gap-2 px-3 py-2 border-t border-slate-100 text-[11px]"><span className="truncate" title={result.message}>{result.label}{result.message&&<span className="block text-red-600 whitespace-normal">{result.message}</span>}</span><span>{result.locale.toUpperCase()}</span><span className={result.status==="published"?"text-emerald-700":result.status==="draft"?"text-amber-700":result.status==="failed"?"text-red-600":"text-slate-500"}>{result.status==="published"?"已发布":result.status==="draft"?"草稿":result.status==="failed"?"失败":"跳过"}</span></div>)}</div>}
      </div>
    </section>
    <div className="max-w-7xl mx-auto px-5 py-8 grid xl:grid-cols-[minmax(0,1fr)_390px] gap-6 items-start">
      <section className="bg-white border border-slate-200 p-5 md:p-7">
        <h2 className="font-black text-lg">创建 / 编辑翻译</h2>
        <p className="text-sm text-slate-500 mt-2">先提供英文源文案 JSON。先使用 AI 生成目标语言版本，通过结构和关键参数校验后可直接发布；后续可继续人工润色。字段名称、型号、URL 和技术参数会保留。</p>
        <div className="grid md:grid-cols-3 gap-4 mt-6">
  <label className="text-xs font-bold">目标语言<select value={locale} onChange={e=>setLocale(e.target.value)} className="block w-full mt-2 border p-3 bg-white">{languages.map(x=><option key={x.id} value={x.id} disabled={!x.enabled}>{x.name}</option>)}</select></label>
  <label className="text-xs font-bold">内容类型<select value={entityType} onChange={e=>{const next=e.target.value;setEntityType(next);setEntityId(next==="category"?productCategories[0].id:next==="site_content"?(contentOptions[0]?.key||""):next==="blog"?(blogOptions[0]?.id||""):(productOptions[0]?.id||""));setTranslated("");setStatus("draft");}} className="block w-full mt-2 border p-3 bg-white"><option value="site_content">页面文案模块</option><option value="product">产品详情</option><option value="category">产品分类</option><option value="blog">Blog 文章</option></select></label>
  <label className="text-xs font-bold">内容 ID{entityType==="category"?<select value={entityId} onChange={e=>setEntityId(e.target.value)} className="block w-full mt-2 border p-3 bg-white">{productCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select>:entityType==="site_content"?<select value={entityId} onChange={e=>setEntityId(e.target.value)} className="block w-full mt-2 border p-3 bg-white"><option value="">请选择页面文案模块</option>{contentOptions.map(item=><option key={item.key} value={item.key}>{item.page} · {item.label} ({item.key})</option>)}</select>:entityType==="blog"?<select value={entityId} onChange={e=>setEntityId(e.target.value)} className="block w-full mt-2 border p-3 bg-white"><option value="">请选择 Blog 文章</option>{blogOptions.map(item=><option key={item.id} value={item.id}>{item.title} ({item.slug})</option>)}</select>:<select value={entityId} onChange={e=>setEntityId(e.target.value)} className="block w-full mt-2 border p-3 bg-white"><option value="">请选择产品</option>{productOptions.map(item=><option key={item.id} value={item.id}>{item.name}{item.model_code ? " · "+item.model_code : ""} ({item.slug})</option>)}</select>}</label>
</div>
        <div className="grid lg:grid-cols-2 gap-5 mt-6">
          <label className="text-xs font-bold">英文源文案（JSON）<button type="button" onClick={loadSource} disabled={busy||!accessToken} className="ml-3 border border-slate-300 px-3 py-1 text-[10px] disabled:opacity-40">从现有网站内容加载</button><textarea rows={20} value={source} onChange={e=>setSource(e.target.value)} className="block w-full mt-2 border p-3 font-mono text-xs leading-5"/></label>
          <label className="text-xs font-bold">AI 翻译结果（可直接人工修改）<textarea rows={20} dir={locale==="ar"?"rtl":"auto"} value={translated} onChange={e=>setTranslated(e.target.value)} placeholder="点击“AI 自动翻译”后显示结果" className="block w-full mt-2 border p-3 font-mono text-xs leading-5"/></label>
        </div>
        <div className="flex flex-wrap gap-3 mt-5">
          <button disabled={busy||!accessToken} onClick={translate} className="bg-[#101923] text-white px-5 py-3 text-xs font-bold disabled:opacity-40">{busy?"处理中...":"AI 自动翻译"}</button>
          <button disabled={busy||!translated||!accessToken} onClick={reviewTranslation} className="border border-[#789b1e] text-[#526d1b] px-5 py-3 text-xs font-bold disabled:opacity-40">AI 检查并修订</button>
          <button disabled={busy||!translated||!accessToken} onClick={()=>save(false)} className="border border-slate-300 px-5 py-3 text-xs font-bold disabled:opacity-40">保存为草稿</button>
          <button disabled={busy||!translated||!accessToken} onClick={()=>save(true)} className="bg-[#b8ed36] text-[#101923] px-5 py-3 text-xs font-black disabled:opacity-40">发布 AI 翻译版本</button>
          <span className="self-center text-xs text-slate-500">当前状态：{status==="published"?"已发布":"草稿"}</span>
        </div>
        {message&&<p role="status" className="text-sm text-emerald-700 mt-4">{message}</p>}
        {error&&<p role="alert" className="text-sm text-red-700 mt-4 whitespace-pre-wrap">{error}</p>}
      </section>
      <aside className="bg-white border border-slate-200">
        <div className="p-5 border-b"><h2 className="font-black">已有翻译记录</h2><p className="text-xs text-slate-500 mt-1">点击记录可继续编辑或重新发布</p></div>
        <div className="divide-y max-h-[75vh] overflow-auto">{rows.map(row=><button key={row.id} onClick={()=>openRow(row)} className="w-full text-left p-4 hover:bg-slate-50"><div className="flex justify-between gap-2"><b className="text-sm">{row.entity_id}</b><span className={row.status==="published"?"text-emerald-700":"text-amber-700"}>{row.status==="published"?"已发布":"草稿"}</span></div><div className="text-xs text-slate-500 mt-1">{row.entity_type} · {row.locale.toUpperCase()}</div></button>)}{!rows.length&&<p className="p-6 text-sm text-slate-400">尚无翻译记录。</p>}</div>
      </aside>
    </div>
  </main>;
}
