"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { convertImageToWebP } from "../../lib/image-upload";

type Asset={id:string;object_key:string;original_object_key?:string|null;original_file_size?:number|null;public_url:string;original_name:string;mime_type:string;file_size:number;width:number|null;height:number|null;optimization_quality?:number|null;optimization_status?:string;alt_text:string|null;tags:string[];collection:string;status:string;created_at:string;folder_id:string|null;image_role:string;sort_order:number};
type Product={id:string;name:string;model_code:string|null};
type Folder={id:string;product_id:string|null;folder_name:string;model_code:string|null};
const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const roles=[["hero","主图"],["front","正面图"],["left","左侧图"],["right","右侧图"],["rear","背面图"],["detail","细节图"],["banner","桌面 Banner"],["mobile-banner","移动 Banner"],["blog-cover","Blog 封面"],["factory","工厂展示"],["logo","Logo"],["other","正文 / 其他"]];
const collections=[["products","产品"],["content","Blog 内容"],["seo","SEO"],["ai-generated","AI 生成"],["misc","其他"]];
const headers=(token:string)=>({apikey:KEY,Authorization:"Bearer "+token});
export default function MediaLibrary({token}:{token:string}){
 const [rows,setRows]=useState<Asset[]>([]),[folders,setFolders]=useState<Folder[]>([]),[folderAssetRefs,setFolderAssetRefs]=useState<Array<{folder_id:string|null}>>([]),[selectedIds,setSelectedIds]=useState<string[]>([]),[batchFolder,setBatchFolder]=useState(""),[batchRole,setBatchRole]=useState("other"),[viewStatus,setViewStatus]=useState("active");
 const [query,setQuery]=useState(""),[collection,setCollection]=useState("products"),[selectedFolder,setSelectedFolder]=useState("all"),[folderQuery,setFolderQuery]=useState("");
 const [busy,setBusy]=useState(false),[optimizingId,setOptimizingId]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[progress,setProgress]=useState("");
 const [uploadRole,setUploadRole]=useState("other"),[moveAsset,setMoveAsset]=useState<Asset|null>(null),[moveFolder,setMoveFolder]=useState(""),[moveRole,setMoveRole]=useState("other");
 const fileRef=useRef<HTMLInputElement>(null);
 const loadFolders=useCallback(async()=>{
  const [pr,fr]=await Promise.all([
   fetch(API+"/rest/v1/products?select=id,name,model_code&order=name.asc",{headers:headers(token),cache:"no-store"}),
   fetch(API+"/rest/v1/crm_media_folders?select=id,product_id,folder_name,model_code&order=folder_name.asc",{headers:headers(token),cache:"no-store"})
  ]);
  if(!pr.ok)throw new Error("读取产品型号失败："+await pr.text());
  if(!fr.ok)throw new Error("读取型号目录失败："+await fr.text());
  const ps=await pr.json() as Product[],fs=await fr.json() as Folder[];
  const known=new Set(fs.map(f=>f.product_id).filter(Boolean));
  const missing=ps.filter(p=>!known.has(p.id));
  if(missing.length){
   const payload=missing.map(p=>({product_id:p.id,folder_name:(p.model_code||p.name||"未命名型号").trim(),model_code:p.model_code||null}));
   const created=await fetch(API+"/rest/v1/crm_media_folders",{method:"POST",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(payload)});
   if(!created.ok)throw new Error("创建型号目录失败："+await created.text());
   fs.push(...await created.json() as Folder[]);
  }
  const ar=await fetch(API+"/rest/v1/crm_media_assets?select=folder_id&status=eq.active&collection=eq.products",{headers:headers(token),cache:"no-store"});
  if(ar.ok)setFolderAssetRefs(await ar.json() as Array<{folder_id:string|null}>);
  setFolders(fs.sort((a,b)=>a.folder_name.localeCompare(b.folder_name)));
 },[token]);
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{
   const u=new URL(API+"/rest/v1/crm_media_assets");u.searchParams.set("select","*");u.searchParams.set("status","eq."+viewStatus);u.searchParams.set("order","sort_order.asc,created_at.desc");
   if(collection!=="all")u.searchParams.set("collection","eq."+collection);
   if(selectedFolder==="unassigned")u.searchParams.set("folder_id","is.null");
   else if(selectedFolder!=="all")u.searchParams.set("folder_id","eq."+selectedFolder);
   if(query.trim())u.searchParams.set("or","(original_name.ilike.%"+query+"%,alt_text.ilike.%"+query+"%,object_key.ilike.%"+query+"%)");
   const r=await fetch(u,{headers:headers(token),cache:"no-store"});if(!r.ok)throw new Error(await r.text());setRows(await r.json());
  }catch(e){setError(e instanceof Error?e.message:"图片加载失败");}finally{setBusy(false);}
 },[token,collection,selectedFolder,query,viewStatus]);
 useEffect(()=>{void loadFolders().catch(e=>setError(e instanceof Error?e.message:"型号目录加载失败"));},[loadFolders]);
 useEffect(()=>{void load()},[load]);
 const upload=async(files:FileList|null)=>{
  if(!files?.length)return;
  if(collection==="products"&&selectedFolder==="all"){setError("请先在左侧目录树选择一个具体型号文件夹，再上传产品图片。");return;}
  if(collection==="products"&&selectedFolder==="unassigned"){setError("产品图片必须归入具体型号文件夹，请选择一个型号目录。");return;}
  setBusy(true);setError("");setNotice("");let ok=0;const list=Array.from(files);
  for(let i=0;i<list.length;i++){
   setProgress("正在上传 "+(i+1)+"/"+list.length+"："+list[i].name);
   const uploadFile=list[i].size<=3.5*1024*1024?list[i]:await convertImageToWebP(list[i],3.5*1024*1024);
   const form=new FormData();form.append("file",uploadFile);form.append("collection",collection);
   if(collection==="products")form.append("folder_id",selectedFolder);form.append("image_role",uploadRole);
   try{const r=await fetch("/api/crm/media/upload",{method:"POST",headers:{Authorization:"Bearer "+token},body:form});const data=await r.json() as {error?:string};if(!r.ok)throw new Error(data.error||"上传失败");ok++;}
   catch(e){setError((e instanceof Error?e.message:"上传失败")+"（"+list[i].name+"）");}
  }
  setProgress("");setBusy(false);setNotice("成功上传并优化 "+ok+"/"+list.length+" 张图片。产品图片自动限制 100 KB，其他图片按用途限制 80–250 KB；R2 仅保存优化后的 WebP。");if(fileRef.current)fileRef.current.value="";await load();
 };
 const saveMove=async()=>{
  if(!moveAsset)return;setBusy(true);setError("");
  try{
   const r=await fetch(API+"/rest/v1/crm_media_assets?id=eq."+moveAsset.id,{method:"PATCH",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({folder_id:moveFolder||null,image_role:moveRole})});
   if(!r.ok)throw new Error(await r.text());setMoveAsset(null);setNotice("图片已移动到所选型号目录并更新图片类型。");await load();
  }catch(e){setError(e instanceof Error?e.message:"图片归类失败");}finally{setBusy(false);}
 };
 const optimizeAsset=async(a:Asset)=>{
  if(!confirm("将此图片转换为 WebP 并按用途压缩？转换成功后旧 R2 对象会被清理。"))return;
  setOptimizingId(a.id);setError("");setNotice("");
  try{
   const r=await fetch("/api/crm/media/optimize",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({asset_id:a.id})});
   const data=await r.json() as {error?:string;file_size?:number;format?:string};
   if(!r.ok)throw new Error(data.error||"图片优化失败");
   setNotice("图片已转换为 "+data.format+"，优化后 "+Math.round((data.file_size||0)/1024)+" KB；旧 R2 对象已按流程清理。");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"图片优化失败");}finally{setOptimizingId("");}
 };
 const archive=async(a:Asset)=>{if(!confirm("将图片移入回收站？图片文件暂不从 R2 物理删除，可避免误删正在使用的官网图片。"))return;const r=await fetch(API+"/rest/v1/crm_media_assets?id=eq."+a.id,{method:"PATCH",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({status:"archived"})});if(!r.ok){setError(await r.text());return}setSelectedIds(ids=>ids.filter(id=>id!==a.id));setNotice("图片已移入回收站，R2 文件保留。");await load()};
 const restore=async(a:Asset)=>{const r=await fetch(API+"/rest/v1/crm_media_assets?id=eq."+a.id,{method:"PATCH",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({status:"active"})});if(!r.ok){setError(await r.text());return}setNotice("图片已恢复到媒体库。");await load()};
 const toggleSelected=(id:string)=>setSelectedIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
 const selectVisible=()=>setSelectedIds(ids=>rows.every(a=>ids.includes(a.id))?ids.filter(id=>!rows.some(a=>a.id===id)):[...new Set([...ids,...rows.map(a=>a.id)])]);
 const batchArchive=async()=>{const ids=selectedIds.filter(id=>rows.some(a=>a.id===id));if(!ids.length)return;if(!confirm("将选中的 "+ids.length+" 张图片移入回收站？R2 文件不会被物理删除。"))return;setBusy(true);setError("");try{const r=await fetch(API+"/rest/v1/crm_media_assets?id=in.("+ids.join(",")+")",{method:"PATCH",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({status:"archived"})});if(!r.ok)throw new Error(await r.text());setSelectedIds([]);setNotice("已将 "+ids.length+" 张图片移入回收站。");await load()}catch(e){setError(e instanceof Error?e.message:"批量删除失败")}finally{setBusy(false)}};
 const batchRestore=async()=>{const ids=selectedIds.filter(id=>rows.some(a=>a.id===id));if(!ids.length)return;setBusy(true);try{const r=await fetch(API+"/rest/v1/crm_media_assets?id=in.("+ids.join(",")+")",{method:"PATCH",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({status:"active"})});if(!r.ok)throw new Error(await r.text());setSelectedIds([]);setNotice("已恢复 "+ids.length+" 张图片。");await load()}catch(e){setError(e instanceof Error?e.message:"批量恢复失败")}finally{setBusy(false)}};
 const batchCategorize=async()=>{const ids=selectedIds.filter(id=>rows.some(a=>a.id===id));if(!ids.length)return;setBusy(true);setError("");try{const r=await fetch(API+"/rest/v1/crm_media_assets?id=in.("+ids.join(",")+")",{method:"PATCH",headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({folder_id:batchFolder||null,image_role:batchRole})});if(!r.ok)throw new Error(await r.text());setSelectedIds([]);setNotice("已批量归类 "+ids.length+" 张图片。");await load()}catch(e){setError(e instanceof Error?e.message:"批量归类失败")}finally{setBusy(false)}};
 const batchOptimize=async()=>{const targets=rows.filter(a=>selectedIds.includes(a.id));if(!targets.length)return;if(!confirm("将依次优化 "+targets.length+" 张图片。成功后会更新资产记录并清理旧 R2 对象；动态 GIF 不支持转换。继续？"))return;setBusy(true);setError("");let ok=0,failed=0;for(let i=0;i<targets.length;i++){const a=targets[i];setProgress("批量转换 "+(i+1)+"/"+targets.length+"："+a.original_name);try{const r=await fetch("/api/crm/media/optimize",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({asset_id:a.id})});const data=await r.json() as {error?:string};if(!r.ok)throw new Error(data.error||"转换失败");ok++}catch(e){failed++;setError((e instanceof Error?e.message:"转换失败")+"（"+a.original_name+"）")}}setProgress("");setBusy(false);setSelectedIds([]);setNotice("批量转换完成：成功 "+ok+" 张，失败 "+failed+" 张。");await load()};
 const currentFolder=folders.find(f=>f.id===selectedFolder);
 const filteredFolders=folders.filter(f=>(f.folder_name+" "+(f.model_code||"")).toLowerCase().includes(folderQuery.toLowerCase()));
 const folderCount=(id:string)=>folderAssetRefs.filter(a=>a.folder_id===id).length;
 return <section className="space-y-4">
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">产品图片管理 · 型号目录</h2><p className="mt-1 text-sm text-slate-500">每个产品型号独立建档。上传时自动转 WebP 并压缩：按用途自动调整尺寸并转 WebP：产品图 ≤100 KB，Blog 封面 ≤180 KB，宣传图 ≤200 KB，Banner ≤250 KB；R2 只保存优化成品。</p></div><div className="flex flex-wrap items-center gap-2"><select className="rounded-lg border px-3 py-2 text-sm" value={collection} onChange={e=>{setCollection(e.target.value);setSelectedFolder("all")}}>{collections.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><select className="rounded-lg border px-3 py-2 text-sm" value={uploadRole} onChange={e=>setUploadRole(e.target.value)}>{roles.map(([v,l])=><option key={v} value={v}>上传类型：{l}</option>)}</select><button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" onClick={()=>fileRef.current?.click()}>＋ 上传到当前目录</button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple className="hidden" onChange={e=>void upload(e.target.files)}/></div></div>
  {progress&&<p className="mt-3 text-sm text-sky-700">{progress}</p>}{error&&<p role="alert" className="mt-3 whitespace-pre-wrap text-sm text-red-600">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
  </div>
  <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
   <aside className="rounded-xl border border-slate-200 bg-white p-3">
    <div className="flex items-center justify-between px-2 py-2"><h3 className="font-bold">型号目录树</h3><span className="text-xs text-slate-400">{folders.length} 个型号</span></div>
    <input className="mb-2 w-full rounded-lg border px-3 py-2 text-sm" placeholder="搜索型号 / 文件夹" value={folderQuery} onChange={e=>setFolderQuery(e.target.value)}/>
    <button onClick={()=>setSelectedFolder("all")} className={"mb-1 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm "+(selectedFolder==="all"?"bg-slate-900 text-white":"hover:bg-slate-100")}><span>▦ 全部图片</span><span>{rows.length}</span></button>
    <button onClick={()=>setSelectedFolder("unassigned")} className={"mb-2 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm "+(selectedFolder==="unassigned"?"bg-amber-50 text-amber-900":"hover:bg-slate-100")}><span>未归类图片</span><span>{folderAssetRefs.filter(a=>!a.folder_id).length}</span></button>
    <div className="space-y-1 border-t pt-2">{filteredFolders.map(f=><button key={f.id} onClick={()=>setSelectedFolder(f.id)} className={"flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm "+(selectedFolder===f.id?"bg-lime-100 text-slate-950 font-semibold":"hover:bg-slate-100")}><span>📁</span><span className="min-w-0 flex-1 truncate">{f.folder_name}</span><span className="text-xs text-slate-400">{folderCount(f.id)}</span></button>)}</div>
    <p className="mt-4 border-t pt-3 text-xs leading-5 text-slate-400">新建产品后，系统会在打开图片库时自动建立对应型号目录。删除产品不会自动删除目录中的图片。</p>
   </aside>
   <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
    <header className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><h3 className="truncate font-bold">{selectedFolder==="all"?"全部图片":selectedFolder==="unassigned"?"未归类图片":currentFolder?.folder_name||"型号目录"}</h3><p className="mt-1 text-xs text-slate-500">{currentFolder?.model_code?"型号："+currentFolder.model_code:"主图与多角度图可在同一目录中统一维护"}</p></div><select className="rounded-lg border px-3 py-2 text-sm" value={viewStatus} onChange={e=>{setViewStatus(e.target.value);setSelectedIds([])}}><option value="active">正常图片</option><option value="archived">回收站</option></select><input className="min-w-0 rounded-lg border px-3 py-2 text-sm" placeholder="搜索文件名 / ALT / 路径" value={query} onChange={e=>setQuery(e.target.value)}/><button className="rounded-lg border px-3 py-2 text-sm" onClick={()=>void load()}>刷新</button></header>
    <div className="mt-3 flex flex-wrap items-center gap-2"><p className="mr-auto text-sm text-slate-500">{busy?"处理中…":rows.length+" 张图片"} · 已选 {selectedIds.filter(id=>rows.some(a=>a.id===id)).length} 张</p><button className="rounded border px-3 py-2 text-xs" onClick={selectVisible}>{rows.length>0&&rows.every(a=>selectedIds.includes(a.id))?"取消全选当前页":"全选当前结果"}</button></div>
    {selectedIds.some(id=>rows.some(a=>a.id===id))&&<div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-lime-300 bg-lime-50 p-3"><span className="text-xs font-semibold">批量操作</span>{viewStatus==="archived"?<button disabled={busy} className="rounded border bg-white px-3 py-2 text-xs" onClick={()=>void batchRestore()}>批量恢复</button>:<div className="contents"><select className="rounded border bg-white px-2 py-2 text-xs" value={batchFolder} onChange={e=>setBatchFolder(e.target.value)}><option value="">未归类 / 清除型号目录</option>{folders.map(f=><option key={f.id} value={f.id}>{f.folder_name}</option>)}</select><select className="rounded border bg-white px-2 py-2 text-xs" value={batchRole} onChange={e=>setBatchRole(e.target.value)}>{roles.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><button disabled={busy} className="rounded border bg-white px-3 py-2 text-xs" onClick={()=>void batchCategorize()}>批量归类</button><button disabled={busy} className="rounded border bg-white px-3 py-2 text-xs" onClick={()=>void batchOptimize()}>批量转换 / 优化</button><button disabled={busy} className="rounded border border-red-300 bg-white px-3 py-2 text-xs text-red-700" onClick={()=>void batchArchive()}>批量删除</button></div>}</div>}
    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{rows.map(a=><article key={a.id} className={"relative overflow-hidden rounded-lg border "+(selectedIds.includes(a.id)?"ring-2 ring-lime-500":"")}><label className="absolute left-2 top-2 z-10 rounded bg-white/95 p-1 shadow"><input type="checkbox" checked={selectedIds.includes(a.id)} onChange={()=>toggleSelected(a.id)} aria-label={"选择 "+a.original_name}/></label><img src={a.public_url} alt={a.alt_text||""} loading="lazy" className="aspect-square w-full bg-slate-50 object-contain" onError={e=>{e.currentTarget.style.opacity="0.2"}}/><div className="space-y-2 p-2"><p className="break-all text-xs font-medium">{a.original_name}</p><div className="flex items-center justify-between gap-2"><span className="rounded bg-slate-100 px-2 py-1 text-xs">{roles.find(x=>x[0]===a.image_role)?.[1]||"其他"}</span><span className="text-xs text-slate-400">{(a.file_size/1024).toFixed(1)} KB / WebP</span></div><div className="text-[11px] text-slate-500">{a.width&&a.height?a.width+" × "+a.height+" px · ":""}上传文件 {a.original_file_size?Math.round(a.original_file_size/1024)+" KB":"历史图片"}{a.optimization_quality?" · Q"+a.optimization_quality:""}</div><div className="flex flex-wrap gap-1"><button className="rounded border px-2 py-1 text-xs" onClick={()=>void navigator.clipboard.writeText(a.public_url)}>复制 URL</button>{(a.mime_type!=="image/webp"||a.file_size>(a.collection==="products"?100*1024:200*1024))&&<button disabled={Boolean(optimizingId)} className="rounded border border-lime-500 px-2 py-1 text-xs disabled:opacity-50" onClick={()=>void optimizeAsset(a)}>{optimizingId===a.id?"优化中…":"转 WebP / 优化"}</button>}<button className="rounded border px-2 py-1 text-xs" onClick={()=>{setMoveAsset(a);setMoveFolder(a.folder_id||"");setMoveRole(a.image_role||"other")}}>归类 / 修改类型</button>{viewStatus==="active"?<button className="rounded border px-2 py-1 text-xs text-red-700" onClick={()=>void archive(a)}>删除</button>:<button className="rounded border border-lime-500 px-2 py-1 text-xs" onClick={()=>void restore(a)}>恢复</button>}</div></div></article>)}</div>
    {!rows.length&&!busy&&<div className="rounded-lg border border-dashed py-12 text-center text-sm text-slate-400">当前筛选条件下暂无图片。</div>}
   </div>
  </div>
  {moveAsset&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div role="dialog" aria-modal="true" className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-xl"><div className="flex items-start justify-between"><div><h3 className="font-bold">图片归类</h3><p className="mt-1 break-all text-xs text-slate-500">{moveAsset.original_name}</p></div><button className="rounded border px-2 py-1 text-sm" onClick={()=>setMoveAsset(null)}>关闭</button></div><label className="block text-sm">所属型号文件夹<select className="mt-1 w-full rounded-lg border px-3 py-2" value={moveFolder} onChange={e=>setMoveFolder(e.target.value)}><option value="">未归类</option>{folders.map(f=><option key={f.id} value={f.id}>{f.folder_name}{f.model_code?" · "+f.model_code:""}</option>)}</select></label><label className="block text-sm">图片类型<select className="mt-1 w-full rounded-lg border px-3 py-2" value={moveRole} onChange={e=>setMoveRole(e.target.value)}>{roles.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><div className="flex justify-end gap-2"><button className="rounded-lg border px-4 py-2 text-sm" onClick={()=>setMoveAsset(null)}>取消</button><button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={()=>void saveMove()}>保存归类</button></div></div></div>}
 </section>;
}
