import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";

export const runtime = "nodejs";

type Lead = {
 id:string; company_name:string; country:string; city:string|null; website:string|null; domain:string|null;
 company_type:string; product_categories:string[]; company_profile:string|null; estimated_scale:string|null;
 import_evidence:string|null; contacts:Array<Record<string,unknown>>; source_urls:Array<Record<string,unknown>>;
 qualification_score:number; qualification_notes:string|null; status:string; verification_status:string;
 evidence_confidence:string; claimed_by:string|null; claim_expires_at:string|null;
};
type Product = {id:string;name:string;category:string;model_code:string|null;short_description:string|null;description:string|null;specs:unknown;specifications:unknown;features:unknown;certifications:string[];seo_title:string|null;seo_description:string|null};

async function cloudflareGenerate(prompt: string) {
 const account=process.env.CLOUDFLARE_ACCOUNT_ID, token=process.env.CLOUDFLARE_AI_TOKEN;
 if(!account||!token) throw new Error("Cloudflare Workers AI 未配置；本次分析已停止，不会切换到付费模型。");
 const response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/v1/chat/completions",{
  method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
  body:JSON.stringify({model:process.env.INQUIRY_AI_MODEL||"@cf/zai-org/glm-4.7-flash",temperature:0.2,max_tokens:3500,
   messages:[
    {role:"system",content:"You are YOUJIU's B2B export sales analyst for electric two-wheelers, electric motors and motorcycle shock absorbers. Use only supplied evidence. Never invent facts, products, prices, certifications, stock, customer intentions or contacts. Distinguish verified facts from hypotheses and unknowns. Return valid JSON only."},
    {role:"user",content:prompt}
   ]}),
  cache:"no-store",signal:AbortSignal.timeout(45000)
 });
 if(!response.ok) throw new Error("Cloudflare Workers AI 请求失败（HTTP "+response.status+"）；未使用其他付费模型。");
 const payload=await response.json() as {choices?:Array<{message?:{content?:string}} >};
 const raw=payload.choices?.[0]?.message?.content||"";
 const parsed=JSON.parse(raw.replace(/^\`\`\`(?:json)?\s*/i,"").replace(/\s*\`\`\`$/,""));
 return parsed as Record<string,unknown>;
}
const jsonError=(message:string,status:number)=>NextResponse.json({ok:false,error:message},{status});


export async function GET(request:NextRequest){
 try{
  const actor=await verifyCrmActor(request);
  const workflows=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows?select=*&"+(actor.role==="admin"?"":"owner_id=eq."+encodeURIComponent(actor.user_id)+"&")+"order=next_followup_at.asc.nullslast,updated_at.desc&limit=500");
  const ids=workflows.map(item=>String(item.id));
  const replies=ids.length?await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_email_inbox?select=*&workflow_id=in.("+ids.map(encodeURIComponent).join(",")+")&order=received_at.desc&limit=500"):[];
  return NextResponse.json({ok:true,workflows,replies});
 }catch(error){
  const message=error instanceof Error?error.message:"Unauthorized";
  return jsonError(message==="Forbidden"?"无权查看客户跟进档案。":"登录状态无效。",message==="Forbidden"?403:401);
 }
}

export async function POST(request:NextRequest){
 let actor:Awaited<ReturnType<typeof verifyCrmActor>>;
 try{actor=await verifyCrmActor(request);}catch(e){const m=e instanceof Error?e.message:"Unauthorized";return jsonError(m==="Forbidden"?"无权操作AI客户开发。":"登录状态无效。",m==="Forbidden"?403:401);}
 try{
  const body=await request.json() as {lead_id?:string;action?:string;stage?:string;next_action?:string;next_followup_at?:string;language?:string};
  const leadId=String(body.lead_id||"").trim();
  if(!leadId)return jsonError("缺少客户线索ID。",400);
  const leads=await serviceFetch<Lead[]>("ai_prospect_leads?select=*&id=eq."+encodeURIComponent(leadId)+"&limit=1");
  const lead=leads[0];if(!lead)return jsonError("客户线索不存在。",404);
  const active=!lead.claim_expires_at||new Date(lead.claim_expires_at).getTime()>Date.now();
  if(lead.status!=="claimed"||lead.verification_status!=="approved"||lead.qualification_score<50||!["high","medium"].includes(lead.evidence_confidence)||lead.claimed_by!==actor.user_id||!active)
   return jsonError("线索必须已审核、可信度达标、由当前业务员认领且认领未过期。",403);

  const existing=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows?select=*&prospect_lead_id=eq."+encodeURIComponent(leadId)+"&limit=1");
  let workflow=existing[0];
  if(body.action==="update_progress"){
   const allowed=["following_up","paused","converted","closed","inquiry","quoting","product_recommendation","product_info_sent"];
   const stage=String(body.stage||"");
   if(!allowed.includes(stage))return jsonError("不允许设置该进度阶段。",400);
   const patch={stage,next_action:String(body.next_action||"").slice(0,500)||null,next_followup_at:body.next_followup_at||null,updated_at:new Date().toISOString()};
   const rows=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows?prospect_lead_id=eq."+encodeURIComponent(leadId),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch)});
   const updated=rows[0];if(!updated)return jsonError("客户跟进档案尚未建立，请先执行AI分析。",409);
   await serviceFetch("crm_prospect_workflow_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({workflow_id:updated.id,prospect_lead_id:leadId,actor_id:actor.user_id,event_type:"stage_changed",from_stage:workflow?.stage||null,to_stage:stage,details:patch})});
   return NextResponse.json({ok:true,workflow:updated});
  }
  if(body.action!=="analyze")return jsonError("不支持的操作。",400);
  const now=new Date().toISOString();
  if(!workflow){
   const rows=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({prospect_lead_id:leadId,owner_id:actor.user_id,stage:"analyzing"})});
   workflow=rows[0];
  }else{
   const rows=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows?prospect_lead_id=eq."+encodeURIComponent(leadId),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({stage:"analyzing",ai_error:null,updated_at:now})});
   workflow=rows[0]||workflow;
  }
  const products=await serviceFetch<Product[]>("products?select=id,name,category,model_code,short_description,description,specs,specifications,features,certifications,seo_title,seo_description&published=eq.true&publication_status=eq.published&order=name.asc&limit=500");
  const evidence={company:lead.company_name,location:[lead.city,lead.country].filter(Boolean).join(", "),website:lead.website,company_type:lead.company_type,known_product_categories:lead.product_categories,public_profile:lead.company_profile,estimated_scale:lead.estimated_scale,import_evidence:lead.import_evidence,contacts:lead.contacts,source_urls:lead.source_urls,qualification_score:lead.qualification_score,qualification_notes:lead.qualification_notes};
  const prompt=JSON.stringify({task:"Analyze this claimed B2B prospect and match only the supplied published products. Produce: company_profile (business_model, sales_channels, target_market, likely_buyer_role, evidence_based_interests, unknowns), buying_needs (needs, evidence, confidence), product_matches (array of product_id, product_name, fit_reason, gaps; only supplied product IDs), match_status (matched/no_match), email_subject, email_body, email_language. If there is no suitable product, write a factual company-introduction email for YOUJIU covering only: electric motorcycles, electric bicycles, EV motors and motorcycle shock absorbers; supplier network and OEM/ODM or SKD/CKD only if substantiated by company context. Do not invent company facts or product specs. Email must be concise, personalized, professional B2B, and explicitly avoid unsupported assumptions.",prospect:evidence,published_products:products,requested_language:body.language||"en"});
  const result=await cloudflareGenerate(prompt);
  const validProducts=new Set(products.map(p=>p.id));
  const matches=Array.isArray(result.product_matches)?(result.product_matches as Array<Record<string,unknown>>).filter(x=>validProducts.has(String(x.product_id))):[];
  const matched=matches.length>0&&result.match_status!=="no_match";
  const subject=String(result.email_subject||"").trim().slice(0,180);
  const emailBody=String(result.email_body||"").trim().slice(0,10000);
  if(subject.length<3||emailBody.length<80)throw new Error("AI未生成完整的开发信草稿，未保存不完整内容。");
  const profile=(result.company_profile&&typeof result.company_profile==="object")?result.company_profile:{};
  const needs=(result.buying_needs&&typeof result.buying_needs==="object")?result.buying_needs:{};
  const updatedRows=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows?prospect_lead_id=eq."+encodeURIComponent(leadId),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({
   stage:"draft_review",company_profile:profile,buying_needs:needs,product_matches:matches,match_status:matched?"matched":"no_match",
   draft_subject:subject,draft_body:emailBody,draft_language:String(result.email_language||body.language||"en"),
   draft_type:matched?"product_specific":"company_introduction",draft_status:"draft",
   next_action:matched?"审核产品针对性开发信":"审核YOUJIU公司介绍型开发信",last_ai_analysis_at:now,ai_provider:"cloudflare_workers_ai",ai_error:null,updated_at:now
  })});
  const saved=updatedRows[0];if(!saved)throw new Error("AI结果保存失败。");
  await serviceFetch("crm_prospect_workflow_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({workflow_id:saved.id,prospect_lead_id:leadId,actor_id:actor.user_id,event_type:"ai_analysis_completed",from_stage:"analyzing",to_stage:"draft_review",details:{match_status:matched?"matched":"no_match",product_match_count:matches.length,draft_type:matched?"product_specific":"company_introduction",product_ids:matches.map(x=>x.product_id)}})});
  return NextResponse.json({ok:true,workflow:saved,products_considered:products.length,matched_products:matches.length,send_requires_human_approval:true});
 }catch(error){
  const message=error instanceof Error?error.message:"AI客户分析失败。";
  return NextResponse.json({ok:false,error:message}, {status:500});
 }
}
