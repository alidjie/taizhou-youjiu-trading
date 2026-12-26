"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import InquiryAIKnowledgeManager from "./InquiryAIKnowledgeManager";
import InquiryBlacklistManager from "./InquiryBlacklistManager";

const API=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type Inquiry={id:string;name:string;email:string;company:string|null;country:string;phone:string|null;whatsapp:string|null;wechat:string|null;preferred_contact_method:"email"|"whatsapp"|"wechat"|"phone";product_category:string|null;product_name:string|null;quantity:string|null;message:string;status:"new"|"contacted"|"qualified"|"closed";created_at:string;assigned_to:string|null;ai_review_status:"pending"|"clean"|"suspicious"|"blocked"|"error";ai_risk_score:number;is_spam:boolean;spam_category?:string;ai_reply_status:string;ai_reply_subject:string|null;ai_reply_body:string|null;ai_reply_sent_at:string|null;ai_reply_error:string|null};
type CustomerLink={id:string;source_inquiry_id:string|null;company_name:string};
type SalesUser={user_id:string;full_name:string;username:string};

export default function WebsiteInquiryInbox({accessToken,userId,role,salesUsers=[]}:{accessToken:string;userId:string;role:"admin"|"sales";salesUsers?:SalesUser[]}){
 const [view,setView]=useState<"inbox"|"knowledge"|"blacklist">("inbox");
 const [items,setItems]=useState<Inquiry[]>([]);
 const [links,setLinks]=useState<CustomerLink[]>([]);
 const [filter,setFilter]=useState("all");
 const [search,setSearch]=useState("");
 const [loading,setLoading]=useState(false);
 const [busyId,setBusyId]=useState("");
 const [selectedIds,setSelectedIds]=useState<string[]>([]);
 const [deleting,setDeleting]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const headers=useMemo(()=>({apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"}),[accessToken]);

 const load=useCallback(async()=>{
  if(!accessToken)return;
  setLoading(true);setError("");
  try{
   const [inquiryResponse,customerResponse]=await Promise.all([
    fetch(API+"/rest/v1/inquiries?select=id,name,email,company,country,phone,whatsapp,wechat,preferred_contact_method,product_category,product_name,quantity,message,status,created_at,assigned_to,ai_review_status,ai_risk_score,is_spam,ai_reply_status,ai_reply_subject,ai_reply_body,ai_reply_sent_at,ai_reply_error&order=created_at.desc&limit=500",{headers,cache:"no-store"}),
    fetch(API+"/rest/v1/crm_customers?select=id,source_inquiry_id,company_name&source_inquiry_id=not.is.null&limit=1000",{headers,cache:"no-store"})
   ]);
   if(!inquiryResponse.ok)throw new Error(await inquiryResponse.text()||"读取网站询盘失败。");
   if(!customerResponse.ok)throw new Error(await customerResponse.text()||"读取 CRM 关联客户失败。");
   setItems(await inquiryResponse.json() as Inquiry[]);
   setLinks(await customerResponse.json() as CustomerLink[]);
  }catch(e){setError(e instanceof Error?e.message:"读取网站询盘失败。");}
  finally{setLoading(false);}
 },[accessToken,headers]);

 useEffect(()=>{void load();},[load]);

 const linkedIds=new Set(links.map(x=>x.source_inquiry_id).filter((x):x is string=>Boolean(x)));

 async function assignInquiry(item:Inquiry,assigned_to:string){setBusyId(item.id);setError("");setNotice("");try{const response=await fetch(API+"/rest/v1/inquiries?id=eq."+encodeURIComponent(item.id),{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({assigned_to:assigned_to||null})});if(!response.ok)throw new Error(await response.text()||"分配询盘失败。");setItems(rows=>rows.map(row=>row.id===item.id?{...row,assigned_to:assigned_to||null}:row));setNotice("询盘负责人已更新。");}catch(e){setError(e instanceof Error?e.message:"分配询盘失败。");}finally{setBusyId("");}}
 const filtered=items.filter(item=>(filter==="spam"?item.is_spam:(filter==="all"||item.status===filter))&&(!search||[item.name,item.email,item.company||"",item.country,item.product_name||"",item.message].join(" ").toLowerCase().includes(search.toLowerCase())));

 function toggleSelected(id:string,checked:boolean){setSelectedIds(current=>checked?[...new Set([...current,id])]:current.filter(value=>value!==id));}
 function toggleAllFiltered(checked:boolean){setSelectedIds(current=>checked?[...new Set([...current,...filtered.map(item=>item.id)])]:current.filter(id=>!filtered.some(item=>item.id===id)));}
 async function deleteInquiries(ids:string[]){
  if(role!=="admin"||!ids.length||deleting)return;
  const targets=items.filter(item=>ids.includes(item.id));
  const summary=targets.slice(0,3).map(item=>item.name+" <"+item.email+">").join("\n");
  const extra=targets.length>3?"\n以及另外 "+(targets.length-3)+" 条":"";
  if(!window.confirm("确定永久删除 "+targets.length+" 条网站询盘吗？\n此操作不可撤销。\n"+summary+extra+"\n已转换的 CRM 客户档案会保留，但会解除与询盘的来源关联。"))return;
  setDeleting(true);setError("");setNotice("");
  try{
   const filterIds="("+ids.map(id=>encodeURIComponent(id)).join(",")+")";
   const detach=await fetch(API+"/rest/v1/crm_customers?source_inquiry_id=in."+filterIds,{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({source_inquiry_id:null})});
   if(!detach.ok)throw new Error(await detach.text()||"解除 CRM 客户来源关联失败，未删除询盘。");
   const response=await fetch(API+"/rest/v1/inquiries?id=in."+filterIds,{method:"DELETE",headers:{...headers,Prefer:"return=representation"}});
   if(!response.ok)throw new Error(await response.text()||"删除询盘失败。");
   const deleted=await response.json() as Array<{id:string}>;
   const deletedIds=new Set(deleted.map(row=>row.id));
   if(deletedIds.size!==ids.length)throw new Error("数据库实际删除 "+deletedIds.size+" 条，预期 "+ids.length+" 条。请刷新确认剩余记录。");
   setItems(rows=>rows.filter(row=>!deletedIds.has(row.id)));
   setLinks(rows=>rows.map(row=>row.source_inquiry_id&&deletedIds.has(row.source_inquiry_id)?{...row,source_inquiry_id:null}:row));
   setSelectedIds(current=>current.filter(id=>!deletedIds.has(id)));
   setNotice("已永久删除 "+deletedIds.size+" 条询盘。关联的 CRM 客户档案已保留。");
  }catch(e){setError(e instanceof Error?e.message:"删除询盘失败。");}
  finally{setDeleting(false);}
 }

 async function markSpamAndBlacklist(item:Inquiry){
  if(role!=="admin")return;
  const categoryChoice=window.prompt("选择垃圾询盘分类代码：advertising（广告）、fraud_risk（欺诈）、invalid_contact（无效联系方式）、duplicate（重复）、gibberish（乱码）、other（其他）","advertising");
  if(categoryChoice===null)return;
  const category=["advertising","fraud_risk","invalid_contact","duplicate","gibberish","other"].includes(categoryChoice.trim())?categoryChoice.trim():"other";
  const normalizedEmail=item.email.trim().toLowerCase();
  const normalize=(value:string|null)=>{const raw=(value||"").trim();return raw?(raw.startsWith("+")?"+":"")+raw.replace(/\\D/g,""):"";};
  const phone=normalize(item.phone), whatsapp=normalize(item.whatsapp);
  const values=[{entry_type:"email",normalized_value:normalizedEmail},{entry_type:"phone",normalized_value:phone},{entry_type:"phone",normalized_value:whatsapp}].filter((x,i,all)=>x.normalized_value.length>=3&&all.findIndex(y=>y.normalized_value===x.normalized_value)===i);
  if(!values.length){setError("该询盘没有可加入黑名单的有效邮箱或电话号码。");return;}
  if(!window.confirm("确认将此询盘标记为垃圾，并把以下联系方式加入永久黑名单？\\n"+values.map(x=>x.entry_type+": "+x.normalized_value).join("\\n")+"\\n以后匹配到这些来源的网站询盘将被服务端拒绝。"))return;
  setBusyId(item.id);setError("");setNotice("");
  try{
   const update=await fetch(API+"/rest/v1/inquiries?id=eq."+encodeURIComponent(item.id),{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({is_spam:true,ai_review_status:"blocked",spam_category:category,reviewed_at:new Date().toISOString()})});
   if(!update.ok)throw new Error(await update.text()||"标记垃圾询盘失败。");
   const event=await fetch(API+"/rest/v1/crm_inquiry_spam_events",{method:"POST",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({inquiry_id:item.id,category,decision:"admin_confirmed",risk_score:item.ai_risk_score||0,reasons:["管理员确认垃圾询盘并执行黑名单操作"]})});
   if(!event.ok)throw new Error(await event.text()||"垃圾审核记录写入失败。");
   let added=0;
   for(const entry of values){
    const exists=await fetch(API+"/rest/v1/crm_inquiry_blacklist?select=id&entry_type=eq."+entry.entry_type+"&normalized_value=eq."+encodeURIComponent(entry.normalized_value)+"&is_active=eq.true&limit=1",{headers,cache:"no-store"});
    if(!exists.ok)throw new Error(await exists.text()||"检查现有黑名单失败。");
    if((await exists.json()).length)continue;
    const response=await fetch(API+"/rest/v1/crm_inquiry_blacklist",{method:"POST",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({...entry,is_active:true,is_permanent:true,reason:"管理员确认垃圾询盘："+item.name,source_inquiry_id:item.id})});
    if(!response.ok)throw new Error(await response.text()||"加入黑名单失败。");
    added++;
   }
   setItems(rows=>rows.map(row=>row.id===item.id?{...row,is_spam:true,ai_review_status:"blocked"}:row));
   setNotice("已将该询盘标记为垃圾；新增 "+added+" 条黑名单记录。原始询盘仍保留供审计。");
  }catch(e){setError(e instanceof Error?e.message:"垃圾分类或加入黑名单失败。请刷新检查状态。");}
  finally{setBusyId("");}
 }

 async function updateStatus(item:Inquiry,status:Inquiry["status"]){
  setBusyId(item.id);setError("");setNotice("");
  try{
   const response=await fetch(API+"/rest/v1/inquiries?id=eq."+encodeURIComponent(item.id),{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({status})});
   if(!response.ok)throw new Error(await response.text()||"更新询盘状态失败。");
   setItems(rows=>rows.map(row=>row.id===item.id?{...row,status}:row));
   setNotice("询盘状态已更新。");
  }catch(e){setError(e instanceof Error?e.message:"更新询盘状态失败。");}
  finally{setBusyId("");}
 }

 async function convertToCustomer(item:Inquiry){
  if(!userId){setError("无法识别当前 CRM 用户，不能分配客户负责人。");return;}
  setBusyId(item.id);setError("");setNotice("");
  try{
   const existing=links.find(row=>row.source_inquiry_id===item.id);
   if(existing){setNotice("该询盘已经关联 CRM 客户："+existing.company_name+"（"+existing.id+"）。");return;}
   const check=await fetch(API+"/rest/v1/crm_customers?select=id,company_name&source_inquiry_id=eq."+encodeURIComponent(item.id)+"&limit=1",{headers,cache:"no-store"});
   if(!check.ok)throw new Error(await check.text()||"检查客户关联状态失败。");
   const duplicates=await check.json() as Array<{id:string;company_name:string}>;
   if(duplicates[0]){setLinks(rows=>[...rows,{...duplicates[0],source_inquiry_id:item.id}]);setNotice("该询盘已存在关联客户："+duplicates[0].company_name+"。");return;}
   const companyName=(item.company||item.name||"Website inquiry").trim();
   const noteParts=["Website inquiry",item.message,item.product_name?"Product: "+item.product_name:"",item.product_category?"Category: "+item.product_category:"",item.quantity?"Quantity: "+item.quantity:""].filter(Boolean);
   const response=await fetch(API+"/rest/v1/crm_customers",{method:"POST",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({
    company_name:companyName,contact_name:item.name,email:item.email||null,phone:item.phone||null,whatsapp:item.whatsapp||null,wechat:item.wechat||null,preferred_contact_method:item.preferred_contact_method||"email",
    country:item.country||"Unknown",owner_id:item.assigned_to||userId,source:"website_inquiry",source_inquiry_id:item.id,
    status:"prospect",tags:["website-inquiry"],notes:noteParts.join("\n")
   })});
   if(!response.ok){
    const detail=await response.text();
    if(response.status===409||detail.includes("23505")||detail.toLowerCase().includes("duplicate key")){
     const retry=await fetch(API+"/rest/v1/crm_customers?select=id,company_name,source_inquiry_id&source_inquiry_id=eq."+encodeURIComponent(item.id)+"&limit=1",{headers,cache:"no-store"});
     if(retry.ok){
      const existingRows=await retry.json() as Array<{id:string;company_name:string;source_inquiry_id:string}>;
      if(existingRows[0]){
       setLinks(current=>[...current.filter(row=>row.source_inquiry_id!==item.id),existingRows[0]]);
       setNotice("该询盘已由另一操作请求创建关联客户："+existingRows[0].company_name+"。未重复创建。");
       return;
      }
     }
    }
    throw new Error(detail||"创建 CRM 客户失败。");
   }
   const rows=await response.json() as Array<{id:string;company_name:string;source_inquiry_id:string}>;
   const customer=rows[0];
   if(!customer)throw new Error("客户已提交，但未返回 CRM 客户记录。请刷新并检查是否已关联。");
   setLinks(current=>[...current,customer]);
   await updateStatus({...item},"contacted");
   setNotice("询盘已转换为 CRM 客户："+customer.company_name+"。客户负责人已按询盘分配情况设置。");
  }catch(e){setError(e instanceof Error?e.message:"转换 CRM 客户失败。");}
  finally{setBusyId("");}
 }

 return <section className="space-y-4">
  {role==="admin"&&<div className="flex flex-wrap gap-2"><button onClick={()=>setView("inbox")} className={"rounded-lg px-4 py-2 text-sm font-bold "+(view==="inbox"?"bg-[#07111F] text-white":"border border-slate-300")}>询盘收件箱</button><button onClick={()=>setView("blacklist")} className={"rounded-lg px-4 py-2 text-sm font-bold "+(view==="blacklist"?"bg-[#07111F] text-white":"border border-slate-300")}>垃圾分类与黑名单</button><button onClick={()=>setView("knowledge")} className={"rounded-lg px-4 py-2 text-sm font-bold "+(view==="knowledge"?"bg-[#07111F] text-white":"border border-slate-300")}>AI知识库与自动回复</button></div>}
  {role==="admin"&&view==="knowledge"?<InquiryAIKnowledgeManager accessToken={accessToken}/>:role==="admin"&&view==="blacklist"?<InquiryBlacklistManager accessToken={accessToken}/>:<>
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-black">网站询盘收件箱</h2><p className="mt-1 text-xs text-slate-500">网站表单提交的询盘集中进入这里，可直接转换为 CRM 客户档案。</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">{loading?"刷新中…":"刷新询盘"}</button></div>
   <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">全部询盘</div><div className="mt-1 text-2xl font-black">{items.length}</div></div><div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">待处理</div><div className="mt-1 text-2xl font-black">{items.filter(x=>x.status==="new").length}</div></div><div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">已关联 CRM</div><div className="mt-1 text-2xl font-black">{linkedIds.size}</div></div></div>
   <div className="mt-4 flex flex-wrap gap-3"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索客户、邮箱、国家或产品" className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"/><select value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="all">全部状态</option><option value="new">New</option><option value="contacted">Contacted</option><option value="qualified">Qualified</option><option value="closed">Closed</option><option value="spam">疑似垃圾</option></select></div>
   {role==="admin"&&<div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><label className="flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={filtered.length>0&&filtered.every(item=>selectedIds.includes(item.id))} onChange={e=>toggleAllFiltered(e.target.checked)} />全选当前筛选结果（{filtered.length} 条）</label><div className="flex items-center gap-2"><span className="text-xs text-slate-500">已选 {selectedIds.length} 条</span><button type="button" disabled={!selectedIds.length||deleting} onClick={()=>void deleteInquiries(selectedIds)} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{deleting?"删除中…":"批量删除所选"}</button></div></div>}
  </div>
  {error&&<div role="alert" className="whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
  {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
   {filtered.map(item=>{
    const linked=linkedIds.has(item.id);
    return <article key={item.id} className="border-b border-slate-100 p-4 last:border-b-0 sm:p-5">
     {role==="admin"&&<div className="mb-3 flex justify-end"><label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={selectedIds.includes(item.id)} onChange={e=>toggleSelected(item.id,e.target.checked)} />选择删除</label></div>}
     <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-bold">{item.name} <span className="ml-2 text-xs font-normal text-slate-500">{item.company||"Individual buyer"}</span></div><div className="mt-1 text-xs text-slate-500">{item.email} · {item.country||"Country not supplied"} {item.phone?"· Phone: "+item.phone:""} {item.whatsapp?"· WhatsApp: "+item.whatsapp:""} {item.wechat?"· WeChat: "+item.wechat:""}</div></div><div className="flex flex-wrap items-center gap-2"><span className={"rounded-full px-2.5 py-1 text-[10px] font-bold "+(linked?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700")}>{linked?"已关联 CRM":"未转换"}</span><select aria-label="Inquiry status" value={item.status} disabled={busyId===item.id} onChange={e=>void updateStatus(item,e.target.value as Inquiry["status"])} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"><option value="new">New</option><option value="contacted">Contacted</option><option value="qualified">Qualified</option><option value="closed">Closed</option></select></div></div>
     <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><span className={"rounded-full px-2 py-1 font-bold "+(item.ai_review_status==="clean"?"bg-emerald-50 text-emerald-700":item.ai_review_status==="suspicious"||item.ai_review_status==="blocked"?"bg-red-50 text-red-700":"bg-amber-50 text-amber-700")}>AI审核：{item.ai_review_status||"pending"} · 风险 {item.ai_risk_score??0}/100</span>{item.is_spam&&<span className="rounded-full bg-red-100 px-2 py-1 font-bold text-red-700">疑似垃圾询盘</span>}</div>
     <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3"><div><span className="text-slate-400">Product: </span>{item.product_name||item.product_category||"General inquiry"}</div><div><span className="text-slate-400">Quantity: </span>{item.quantity||"—"}</div><div><span className="text-slate-400">Received: </span>{new Date(item.created_at).toLocaleString()}</div></div>
     <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">{item.message}</p>{item.ai_reply_status&&item.ai_reply_status!=="not_started"&&<div className="mt-3 rounded-lg border border-slate-200 p-3"><div className="text-xs font-bold text-slate-600">AI回复状态：{item.ai_reply_status}{item.ai_reply_sent_at?" · "+new Date(item.ai_reply_sent_at).toLocaleString():""}</div>{item.ai_reply_subject&&<div className="mt-2 text-sm font-semibold">{item.ai_reply_subject}</div>}{item.ai_reply_body&&<p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{item.ai_reply_body}</p>}{item.ai_reply_error&&<p className="mt-1 text-xs text-red-600">{item.ai_reply_error}</p>}</div>}
     <div className="mt-3 flex flex-wrap items-center gap-2">{role==="admin"&&<label className="text-xs text-slate-500">负责人<select value={item.assigned_to||""} disabled={busyId===item.id} onChange={e=>void assignInquiry(item,e.target.value)} className="ml-2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"><option value="">待分配</option>{salesUsers.map(user=><option key={user.user_id} value={user.user_id}>{user.full_name||user.username}</option>)}</select></label>}<span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">首选：{({email:"Email",whatsapp:"WhatsApp",wechat:"WeChat",phone:"Phone"} as Record<string,string>)[item.preferred_contact_method]||"Email"}</span><a href={"mailto:"+item.email} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">回复邮件</a>{item.phone&&<a href={"tel:"+item.phone} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">拨打电话</a>}{item.whatsapp&&<a target="_blank" rel="noreferrer" href={"https://wa.me/"+item.whatsapp.replace(/\\D/g,"")} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">WhatsApp</a>}{role==="admin"&&<button type="button" disabled={busyId===item.id||deleting} onClick={()=>void markSpamAndBlacklist(item)} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50">{item.is_spam?"拉黑该垃圾询盘联系方式":"标记垃圾并拉黑联系方式"}</button>}{role==="admin"&&<button type="button" disabled={deleting} onClick={()=>void deleteInquiries([item.id])} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">删除询盘</button>}{!linked&&<button type="button" disabled={busyId===item.id} onClick={()=>void convertToCustomer(item)} className="rounded-lg bg-[#07111F] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busyId===item.id?"处理中…":"转换为 CRM 客户"}</button>}</div>
    </article>;
   })}
   {!filtered.length&&!loading&&<div className="p-10 text-center text-sm text-slate-500">没有符合条件的询盘记录。</div>}
  </div>
  </>}
 </section>;
}
