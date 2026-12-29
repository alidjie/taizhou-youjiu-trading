"use client";

import { useEffect, useMemo, useState } from "react";
import { convertImageToWebP, formatImageCompression } from "../../lib/image-upload";
import CRMMediaPicker from "../crm/CRMMediaPicker";
import SeoGeoOptimizer from "./SeoGeoOptimizer";
import { validateBlogForPublish } from "../../lib/content-publish-validation";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type BlogPost = {
  id: string; slug: string; title: string; excerpt: string; content?: string;
  image: string | null; cover_image: string | null; author: string | null;
  date: string | null; category: string | null; tags: string[] | null;
  scheduled_publish_at: string | null; publish_attempts: number; publish_last_error: string | null;
  status: "draft" | "published"; featured: boolean; published_at: string | null;
  seo_title: string | null; seo_description: string | null;
  created_at: string; updated_at: string;
};

type Draft = {
  id: string; slug: string; title: string; excerpt: string; content: string;
  cover_image: string; author: string; category: string; tags: string;
  status: "draft" | "published"; featured: boolean;
  seo_title: string; seo_description: string; scheduled_publish_at: string;
};

const emptyDraft = (): Draft => ({
  id:"", slug:"", title:"", excerpt:"", content:"", cover_image:"",
  author:"YOUJIU Editorial Team", category:"Industry Insights", tags:"",
  status:"draft", featured:false, seo_title:"", seo_description:"", scheduled_publish_at:""
});

function slugify(value:string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
}
function beijingDateTime(value:string|null|undefined) {
  if(!value)return "";
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(value));
  const part=(type:string)=>parts.find(x=>x.type===type)?.value||"";
  return part("year")+"-"+part("month")+"-"+part("day")+"T"+part("hour")+":"+part("minute");
}
function fromBeijingDateTime(value:string) {
  return value?new Date(value+":00+08:00").toISOString():null;
}
function headers(token:string) {
  return { apikey:KEY, Authorization:`Bearer ${token}`, "Content-Type":"application/json" };
}

export default function BlogManager({ accessToken }: { accessToken:string }) {
  const [posts,setPosts]=useState<BlogPost[]>([]);
  const [draft,setDraft]=useState<Draft>(emptyDraft());
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [busy,setBusy]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [mediaPickerTarget,setMediaPickerTarget]=useState<"cover"|"body"|null>(null);

  async function load() {
    const response=await fetch(`${API}/rest/v1/blog_posts?select=id,slug,title,excerpt,image,cover_image,author,date,category,tags,status,featured,published_at,seo_title,seo_description,scheduled_publish_at,publish_attempts,publish_last_error,created_at,updated_at&order=updated_at.desc&limit=1000`,{headers:headers(accessToken),cache:"no-store"});
    if(!response.ok) throw new Error(await response.text() || "读取 Blog 文章失败。");
    setPosts(await response.json());
  }
  useEffect(()=>{ if(accessToken) void load().catch(e=>setError(e.message)); },[accessToken]);

  const filtered=useMemo(()=>{
    const term=search.trim().toLowerCase();
    return posts.filter(post=>(filter==="all"||post.status===filter)&&(!term||post.title.toLowerCase().includes(term)||post.slug.toLowerCase().includes(term)||(post.category||"").toLowerCase().includes(term)));
  },[posts,search,filter]);

  async function edit(post:BlogPost) {
    setBusy(true);setError("");setNotice("");
    try {
      const response=await fetch(`${API}/rest/v1/blog_posts?select=content&id=eq.${encodeURIComponent(post.id)}&limit=1`,{headers:headers(accessToken),cache:"no-store"});
      if(!response.ok) throw new Error(await response.text()||"读取文章正文失败。");
      const rows=await response.json() as Array<{content:string}>;
      setDraft({
        id:post.id, slug:post.slug, title:post.title, excerpt:post.excerpt||"", content:rows[0]?.content||"",
        cover_image:post.cover_image||post.image||"", author:post.author||"YOUJIU Editorial Team",
        category:post.category||"Industry Insights", tags:(post.tags||[]).join(", "),
        status:post.status||"draft", featured:Boolean(post.featured),
        seo_title:post.seo_title||"", seo_description:post.seo_description||"", scheduled_publish_at:beijingDateTime(post.scheduled_publish_at)
      });
      window.scrollTo({top:0,behavior:"smooth"});
    } catch(e) {setError(e instanceof Error?e.message:"读取文章失败。");}
    finally {setBusy(false);}
  }

  async function uploadCover(event:React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]; event.target.value="";
    if(!file) return;
    setUploading(true);setError("");setNotice("");
    try {
      const webpFile=await convertImageToWebP(file,200*1024);
      const formData=new FormData();
      formData.append("file",webpFile);
      formData.append("collection","content");
      formData.append("image_role","blog-cover");
      const response=await fetch("/api/crm/media/upload",{
        method:"POST",headers:{Authorization:`Bearer ${accessToken}`},body:formData
      });
      const result=await response.json() as {asset?:{public_url:string};optimization?:{outputBytes:number};error?:string};
      if(!response.ok||!result.asset?.public_url) throw new Error(result.error||"封面上传失败。");
      setDraft(d=>({...d,cover_image:result.asset?.public_url||""}));
      setNotice(`封面已转换为 WebP，最终 ${Math.round((result.optimization?.outputBytes||webpFile.size)/1024)} KB（${formatImageCompression(file.size,webpFile.size)}）。保存文章后生效。`);
    } catch(e) {setError(e instanceof Error?e.message:"封面上传失败。");}
    finally {setUploading(false);}
  }

  async function save(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      const title=draft.title.trim();
      const slug=slugify(draft.slug||title);
      if(!title||!slug) throw new Error("请填写文章标题，并确保 URL Slug 有效。");
      if(!draft.content.trim()) throw new Error("请填写文章正文。");
      if(draft.scheduled_publish_at && (fromBeijingDateTime(draft.scheduled_publish_at)||"")<=new Date().toISOString()) throw new Error("预约发布时间必须晚于当前北京时间。");
      if(draft.status==="published" || draft.scheduled_publish_at) {
        const publishIssues = validateBlogForPublish({
          title, slug, excerpt:draft.excerpt,
          content:draft.content,
          seo_title:draft.seo_title.trim()||title,
          seo_description:draft.seo_description.trim()||draft.excerpt.trim(),
          cover_image:draft.cover_image.trim()
        });
        if(publishIssues.length) throw new Error("发布前检查未通过：\\n• "+publishIssues.join("\\n• "));
      }
      const now=new Date().toISOString();
      const payload={
        id:draft.id||crypto.randomUUID(), slug, title, excerpt:draft.excerpt.trim(), content:draft.content,
        image:draft.cover_image.trim()||null, cover_image:draft.cover_image.trim()||null,
        author:draft.author.trim()||"YOUJIU Editorial Team", category:draft.category.trim()||"Industry Insights",
        tags:draft.tags.split(",").map(x=>x.trim()).filter(Boolean),
        status:draft.status, featured:draft.featured,
        published_at:draft.status==="published"?(posts.find(p=>p.id===draft.id)?.published_at||now):null,
        scheduled_publish_at:draft.status==="draft"?fromBeijingDateTime(draft.scheduled_publish_at):null,
        publish_attempts:0, publish_last_error:null,
        date:now.slice(0,10), seo_title:draft.seo_title.trim()||title,
        seo_description:draft.seo_description.trim()||draft.excerpt.trim(), updated_at:now
      };
      const url=draft.id?`${API}/rest/v1/blog_posts?id=eq.${encodeURIComponent(draft.id)}`:`${API}/rest/v1/blog_posts`;
      const response=await fetch(url,{method:draft.id?"PATCH":"POST",headers:{...headers(accessToken),Prefer:"return=representation"},body:JSON.stringify(payload)});
      if(!response.ok) throw new Error(await response.text()||"保存文章失败。");
      await load();setDraft(emptyDraft());setNotice(draft.id?"文章已更新。":"文章已创建。");
    } catch(e) {setError(e instanceof Error?e.message:"保存文章失败。");}
    finally {setBusy(false);}
  }

  async function remove(post:BlogPost) {
    if(!window.confirm(`确定永久删除文章「${post.title}」吗？`)) return;
    setBusy(true);setError("");setNotice("");
    try {
      const response=await fetch(`${API}/rest/v1/blog_posts?id=eq.${encodeURIComponent(post.id)}`,{method:"DELETE",headers:headers(accessToken)});
      if(!response.ok) throw new Error(await response.text()||"删除文章失败。");
      await load();if(draft.id===post.id)setDraft(emptyDraft());setNotice("文章已删除。");
    } catch(e) {setError(e instanceof Error?e.message:"删除文章失败。");}
    finally {setBusy(false);}
  }

  async function togglePublish(post:BlogPost) {
    const status=post.status==="published"?"draft":"published";
    if(status==="published") {
      try {
        const detailResponse=await fetch(`${API}/rest/v1/blog_posts?select=content,excerpt,seo_title,seo_description,cover_image,image&id=eq.${encodeURIComponent(post.id)}&limit=1`,{headers:headers(accessToken),cache:"no-store"});
        if(!detailResponse.ok) throw new Error(await detailResponse.text()||"读取文章正文失败。");
        const rows=await detailResponse.json() as Array<{content:string;excerpt:string;seo_title:string|null;seo_description:string|null;cover_image:string|null;image:string|null}>;
        const detail=rows[0];
        if(!detail) throw new Error("未找到文章正文，无法执行发布检查。");
        const issues=validateBlogForPublish({
          title:post.title,slug:post.slug,excerpt:detail.excerpt||"",
          content:detail.content||"",seo_title:detail.seo_title||post.title,
          seo_description:detail.seo_description||detail.excerpt||"",
          cover_image:detail.cover_image||detail.image||""
        });
        if(issues.length) throw new Error("发布前检查未通过：\\n• "+issues.join("\\n• "));
      } catch(e) {
        setError(e instanceof Error?e.message:"发布前检查失败。");
        return;
      }
    }
    const response=await fetch(`${API}/rest/v1/blog_posts?id=eq.${encodeURIComponent(post.id)}`,{
      method:"PATCH",headers:{...headers(accessToken),Prefer:"return=minimal"},
      body:JSON.stringify({status,published_at:status==="published"?(post.published_at||new Date().toISOString()):null,scheduled_publish_at:null,publish_attempts:0,publish_last_error:null,updated_at:new Date().toISOString()})
    });
    if(!response.ok){setError(await response.text()||"更新发布状态失败。");return;}
    await load();setNotice(status==="published"?"文章已通过发布前检查并发布。":"文章已撤回为草稿。");
  }

  const published=posts.filter(p=>p.status==="published").length;
  return <div className="grid xl:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
    <section className="bg-white border border-slate-200">
      <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-3"><div><h2 className="font-black text-lg">Blog 文章库</h2><p className="text-xs text-slate-500 mt-1">{posts.length} 篇文章 · 已发布 {published} 篇</p></div><button type="button" onClick={()=>{setDraft(emptyDraft());setError("");setNotice("");}} className="bg-[#101923] text-white text-xs font-bold px-3 py-3">＋ 新建文章</button></div>
      <div className="p-4 space-y-3"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索标题、Slug 或分类" className="w-full border border-slate-300 px-3 py-3 text-sm"/><select value={filter} onChange={e=>setFilter(e.target.value)} className="w-full border border-slate-300 px-3 py-3 text-sm bg-white"><option value="all">全部文章</option><option value="published">已发布</option><option value="draft">草稿</option></select></div>
      <div className="divide-y divide-slate-100 max-h-[900px] overflow-y-auto">{filtered.map(post=><div key={post.id} className={`p-4 ${draft.id===post.id?"bg-[#f4f7e9]":""}`}><div className="flex gap-3">{(post.cover_image||post.image)&&<img src={post.cover_image||post.image||""} alt="" className="w-20 h-16 object-cover bg-slate-100"/>}<div className="min-w-0 flex-1"><div className="font-bold text-sm line-clamp-2">{post.title}</div><div className="text-[10px] text-slate-500 mt-1">{post.category} · {post.slug}</div><span className={`inline-block mt-2 text-[9px] px-2 py-1 ${post.status==="published"?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500"}`}>{post.status==="published"?"已发布":post.scheduled_publish_at?"预约发布":"草稿"}</span></div></div><div className="flex gap-4 mt-3 text-xs font-bold"><button type="button" onClick={()=>edit(post)} className="underline">编辑</button><button type="button" onClick={()=>void togglePublish(post)}>{post.status==="published"?"撤回":"发布"}</button><button type="button" onClick={()=>void remove(post)} className="text-red-600">删除</button>{post.status==="published"&&<a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer" className="underline">查看</a>}</div></div>)}{!filtered.length&&<div className="p-8 text-sm text-slate-500 text-center">没有匹配的文章。</div>}</div>
    </section>
    <section className="bg-white border border-slate-200">
      <div className="p-5 border-b border-slate-200"><div className="text-[10px] tracking-widest text-[#7ca51c] font-black">BLOG EDITOR</div><h2 className="font-black text-xl mt-1">{draft.id?"编辑文章":"新建文章"}</h2><p className="text-xs text-slate-500 mt-2">正文支持 Markdown。保存后可直接发布，无需重新部署。</p></div>
      {notice&&<p role="status" className="mx-5 mt-5 p-3 bg-emerald-50 text-emerald-800 text-sm">{notice}</p>}
      {error&&<p role="alert" className="mx-5 mt-5 p-3 bg-red-50 text-red-800 text-sm whitespace-pre-wrap">{error}</p>}
      <form onSubmit={save} className="p-5 md:p-7 space-y-5">
        <div className="grid md:grid-cols-2 gap-4">
          <label className="block text-xs font-bold md:col-span-2">文章标题 / Title<input required value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value,slug:d.slug||slugify(e.target.value)}))} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
          <label className="block text-xs font-bold">URL Slug<input required value={draft.slug} onChange={e=>setDraft(d=>({...d,slug:slugify(e.target.value)}))} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
          <label className="block text-xs font-bold">文章分类<input value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))} placeholder="Industry Insights" className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
          <label className="block text-xs font-bold">作者<input value={draft.author} onChange={e=>setDraft(d=>({...d,author:e.target.value}))} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
          <label className="block text-xs font-bold">标签（英文逗号分隔）<input value={draft.tags} onChange={e=>setDraft(d=>({...d,tags:e.target.value}))} placeholder="electric motorcycle, export, OEM" className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
        </div>
        <label className="block text-xs font-bold">文章摘要 / Excerpt<textarea rows={3} value={draft.excerpt} onChange={e=>setDraft(d=>({...d,excerpt:e.target.value}))} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
        <div className="border-t border-slate-200 pt-5"><div className="flex flex-wrap justify-between items-center gap-3"><div><h3 className="font-black">文章封面图</h3><p className="text-xs text-slate-500 mt-1">JPG / PNG / WebP / AVIF，上传时自动压缩并转换为 WebP（原图最大 12MB）。</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setMediaPickerTarget("cover")} className="border border-slate-300 px-4 py-3 text-xs font-bold">从 R2 图片库选择</button><label className="inline-flex bg-[#101923] text-white px-4 py-3 text-xs font-bold cursor-pointer">{uploading?"正在上传…":"上传新封面图"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploading} onChange={uploadCover} className="hidden"/></label></div></div><input value={draft.cover_image} onChange={e=>setDraft(d=>({...d,cover_image:e.target.value}))} placeholder="封面图片 URL" className="w-full border border-slate-300 px-3 py-3 mt-3 text-xs font-normal"/>{draft.cover_image&&<img src={draft.cover_image} alt="封面预览" className="mt-3 max-h-64 w-full object-cover bg-slate-100"/>}</div>
        <label className="block text-xs font-bold">文章正文 / Markdown<button type="button" onClick={()=>setMediaPickerTarget("body")} className="ml-3 border border-slate-300 px-3 py-1 text-[10px]">插入 R2 图片</button><textarea required rows={22} value={draft.content} onChange={e=>setDraft(d=>({...d,content:e.target.value}))} placeholder={"# Main heading\n\nWrite your article here...\n\n## Section heading\n\n- Key point one\n- Key point two"} className="w-full border border-slate-300 px-4 py-4 mt-2 text-sm leading-7 font-mono font-normal"/></label>
        <SeoGeoOptimizer
          accessToken={accessToken}
          contentType="blog"
          source={{title:draft.title,excerpt:draft.excerpt,content:draft.content,category:draft.category,tags:draft.tags.split(",").map(x=>x.trim()).filter(Boolean)}}
          onApply={result=>{
            setDraft(d=>{
              const additions = [
                "## Quick Answer",
                result.answer_summary,
                ...(result.key_facts.length ? ["## Key Facts", ...result.key_facts.map(f=>"- "+f)] : []),
                ...(result.faq_items?.length ? ["## Frequently Asked Questions", ...result.faq_items.flatMap(item=>["### "+item.question,item.answer])] : [])
              ].filter(Boolean).join("\n\n");
              const existing = d.content.trim();
              const marker = "## Quick Answer";
              const nextContent = existing.includes(marker)
                ? existing.slice(0,existing.indexOf(marker)).trimEnd()+"\n\n"+additions
                : (existing+"\n\n"+additions).trim();
              return {...d,seo_title:result.seo_title,seo_description:result.meta_description,content:nextContent};
            });
            setNotice("SEO 元数据及 GEO 答案、事实摘要和 FAQ 已追加到正文草稿。请核对证据，检查重复内容后手动保存；未自动发布。");
          }}
        />
        <div className="border-t border-slate-200 pt-5"><h3 className="font-black mb-4">搜索引擎设置 / SEO</h3><div className="grid md:grid-cols-2 gap-4"><label className="block text-xs font-bold">SEO Title<input value={draft.seo_title} onChange={e=>setDraft(d=>({...d,seo_title:e.target.value}))} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><label className="block text-xs font-bold">Meta Description<textarea rows={2} value={draft.seo_description} onChange={e=>setDraft(d=>({...d,seo_description:e.target.value}))} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label></div></div>
        <div className="border-t border-slate-200 pt-5 space-y-4"><label className="block text-xs font-bold">预约发布时间（北京时间）<input type="datetime-local" value={draft.scheduled_publish_at} min={beijingDateTime(new Date().toISOString())} onChange={e=>setDraft(d=>({...d,scheduled_publish_at:e.target.value,status:"draft"}))} className="mt-2 block border border-slate-300 px-3 py-3 text-sm font-normal"/><span className="mt-1 block text-[11px] font-normal text-slate-500">留空表示不预约。设置时间并保存后，文章保持草稿状态，到时由服务器自动发布；预约时间按北京时间解释。</span></label><div className="flex flex-wrap items-center gap-5"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.featured} onChange={e=>setDraft(d=>({...d,featured:e.target.checked}))}/>推荐文章</label><label className="flex items-center gap-2 text-sm"><span>发布状态</span><select value={draft.status} onChange={e=>setDraft(d=>({...d,status:e.target.value as "draft"|"published",scheduled_publish_at:e.target.value==="published"?"":d.scheduled_publish_at}))} className="border border-slate-300 px-3 py-2 bg-white"><option value="draft">保存为草稿</option><option value="published">发布到网站</option></select></label><div className="ml-auto flex gap-2"><button type="button" onClick={()=>setDraft(emptyDraft())} className="border border-slate-300 px-4 py-3 text-xs font-bold">清空</button><button disabled={busy||uploading} className="btn-primary disabled:opacity-50">{busy?"保存中…":draft.scheduled_publish_at?"保存预约发布":"保存文章"}</button></div></div></div>
      </form>
      {mediaPickerTarget&&<div className="border-t border-slate-200 p-5"><CRMMediaPicker accessToken={accessToken} onClose={()=>setMediaPickerTarget(null)} onSelect={asset=>{if(mediaPickerTarget==="cover"){setDraft(d=>({...d,cover_image:asset.public_url}));setNotice("已从 CRM R2 图片库选择封面图。");}else{setDraft(d=>({...d,content:d.content+(d.content.trim()?"\n\n":"")+"![图片说明]("+asset.public_url+")"}));setNotice("图片 Markdown 已插入文章正文末尾，请补充准确的 ALT 描述。");}setMediaPickerTarget(null);}}/></div>}
    </section>
  </div>;
}
