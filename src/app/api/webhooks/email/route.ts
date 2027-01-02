import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { serviceFetch } from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifyResendSignature(raw:string,request:NextRequest){
 const secret=process.env.RESEND_WEBHOOK_SECRET;
 const id=request.headers.get("svix-id")||"";
 const timestamp=request.headers.get("svix-timestamp")||"";
 const signature=request.headers.get("svix-signature")||"";
 if(!secret||!id||!timestamp||!signature)return false;
 const ts=Number(timestamp);
 if(!Number.isFinite(ts)||Math.abs(Date.now()/1000-ts)>300)return false;
 const key=Buffer.from(secret.replace(/^whsec_/,""),"base64");
 const expected=createHmac("sha256",key).update(id+"."+timestamp+"."+raw).digest();
 return signature.split(" ").some(part=>{
  const [version,value]=part.split(",");
  if(version!=="v1"||!value)return false;
  const actual=Buffer.from(value,"base64");
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
 });
}
function cleanEmail(value:string){const match=value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);return (match?.[0]||"").toLowerCase();}
async function classifyReply(body:string,products:unknown[]){
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_AI_TOKEN;
 if(!account||!token)throw new Error("Cloudflare Workers AI is not configured.");
 const response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/v1/chat/completions",{
  method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
  body:JSON.stringify({model:process.env.INQUIRY_AI_MODEL||"@cf/zai-org/glm-4.7-flash",temperature:0.1,max_tokens:1800,
   messages:[{role:"system",content:"Classify a B2B export buyer email and draft a reply for YOUJIU. Use only supplied product data; never invent prices, stock, certifications, lead times or specifications. Return JSON only with intent, confidence, suggested_product_ids (only supplied IDs), reply_subject, reply_body, next_action, stop_contact (boolean). Detect unsubscribe/refusal and do not draft sales follow-up when stop_contact is true."},
   {role:"user",content:JSON.stringify({customer_reply:body,published_products:products})}] }),
  cache:"no-store",signal:AbortSignal.timeout(40000)
 });
 if(!response.ok)throw new Error("Workers AI reply analysis failed with HTTP "+response.status);
 const data=await response.json() as {choices?:Array<{message?:{content?:string}} >};
 const raw=data.choices?.[0]?.message?.content||"{}";
 return JSON.parse(raw.replace(/^\`\`\`(?:json)?\s*/i,"").replace(/\s*\`\`\`$/,"")) as Record<string,unknown>;
}
export async function POST(request:NextRequest){
 const raw=await request.text();
 if(!verifyResendSignature(raw,request))return NextResponse.json({ok:false,error:"Invalid email webhook signature."},{status:401});
 try{
  const payload=JSON.parse(raw) as {type?:string;data?:Record<string,unknown>};
  if(payload.type!=="email.received")return NextResponse.json({ok:true,ignored:true});
  const data=payload.data||{};
  const providerId=String(data.email_id||data.id||"");
  if(!providerId)return NextResponse.json({ok:true,ignored:true,reason:"missing provider email id"});
  const existing=await serviceFetch<Array<{id:string}>>("crm_prospect_email_inbox?select=id&provider_message_id=eq."+encodeURIComponent(providerId)+"&limit=1");
  if(existing[0])return NextResponse.json({ok:true,duplicate:true});

  // Resend's email.received webhook contains metadata only. Retrieve the
  // actual message body from the Receiving API before matching or classifying.
  const resendApiKey=process.env.RESEND_API_KEY;
  if(!resendApiKey)throw new Error("RESEND_API_KEY is not configured for inbound email retrieval.");
  const receivedResponse=await fetch("https://api.resend.com/emails/receiving/"+encodeURIComponent(providerId),{
   method:"GET",headers:{Authorization:"Bearer "+resendApiKey},cache:"no-store",signal:AbortSignal.timeout(20000)
  });
  if(!receivedResponse.ok)throw new Error("Resend inbound email retrieval failed with HTTP "+receivedResponse.status);
  const receivedEnvelope=await receivedResponse.json() as {data?:Record<string,unknown>};
  const received=receivedEnvelope.data||receivedEnvelope as Record<string,unknown>;
  const sender=cleanEmail(String(received.from||data.from||""));
  const toValue=received.to??data.to;
  const toRaw=Array.isArray(toValue)?String(toValue[0]||""):String(toValue||"");
  const recipient=cleanEmail(toRaw);
  const subject=String(received.subject||data.subject||"").slice(0,500);
  const htmlBody=String(received.html||"");
  const textBody=String(received.text||"").trim()||htmlBody.replace(/<style[\\s\\S]*?<\\/style>/gi," ").replace(/<script[\\s\\S]*?<\\/script>/gi," ").replace(/<[^>]*>/g," ").replace(/\\s+/g," ").trim();
  const normalizedBody=textBody.slice(0,20000);
  if(!sender||!recipient||!normalizedBody)throw new Error("Resend returned incomplete inbound email content; webhook will be retried.");
  const leads=await serviceFetch<Array<{id:string;contacts:Array<Record<string,unknown>>;claimed_by:string;claim_expires_at:string|null;status:string;verification_status:string}>>(
   "ai_prospect_leads?select=id,contacts,claimed_by,claim_expires_at,status,verification_status&status=eq.claimed&verification_status=eq.approved&limit=5000"
  );
  const lead=leads.find(item=>(item.contacts||[]).some(contact=>cleanEmail(String(contact.email||""))===sender));
  if(!lead)return NextResponse.json({ok:true,unmatched:true});
  if(lead.claim_expires_at&&new Date(lead.claim_expires_at).getTime()<=Date.now())return NextResponse.json({ok:true,expired_claim:true});
  const workflows=await serviceFetch<Array<{id:string;owner_id:string;stage:string}>>("crm_prospect_workflows?select=id,owner_id,stage&prospect_lead_id=eq."+encodeURIComponent(lead.id)+"&limit=1");
  const workflow=workflows[0];if(!workflow)return NextResponse.json({ok:true,workflow_missing:true});
  const products=await serviceFetch<Array<{id:string;name:string;category:string;model_code:string|null;short_description:string|null;specifications:unknown}>>(
   "products?select=id,name,category,model_code,short_description,specifications&published=eq.true&publication_status=eq.published&limit=300"
  );
  let analysis:Record<string,unknown>={intent:"unclassified",confidence:"low",suggested_product_ids:[],reply_subject:"Re: "+subject,reply_body:"",next_action:"Salesperson review required",stop_contact:false};
  let aiError:string|null=null;
  try{analysis=await classifyReply(textBody,products);}catch(e){aiError=e instanceof Error?e.message:"AI reply analysis failed";}
  const validIds=new Set(products.map(p=>p.id));
  const suggested=Array.isArray(analysis.suggested_product_ids)?analysis.suggested_product_ids.map(String).filter(id=>validIds.has(id)):[];
  const stop=analysis.stop_contact===true||/unsubscribe|stop|remove me|do not contact|not interested/i.test(textBody);
  const replyBody=stop?"":String(analysis.reply_body||"").slice(0,8000);
  const rows=await serviceFetch<Array<{id:string}>>("crm_prospect_email_inbox",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({
   provider_message_id:providerId,prospect_lead_id:lead.id,workflow_id:workflow.id,sender,recipient,subject,body_text:normalizedBody,
   received_at:received.created_at||data.created_at||new Date().toISOString(),intent:stop?"unsubscribe_or_reject":String(analysis.intent||"unclassified"),
   intent_confidence:String(analysis.confidence||"low"),suggested_product_ids:suggested,
   reply_subject:String(analysis.reply_subject||"Re: "+subject),reply_body:replyBody,reply_status:replyBody?"draft":"none",raw_payload:{event_type:payload.type}
  })});
  if(stop){
   const existingBlock=await serviceFetch<Array<{id:string}>>("crm_inquiry_blacklist?select=id&entry_type=eq.email&normalized_value=eq."+encodeURIComponent(sender)+"&is_active=eq.true&limit=1");
   if(!existingBlock[0])await serviceFetch("crm_inquiry_blacklist",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({entry_type:"email",normalized_value:sender,is_active:true,is_permanent:true,reason:"Buyer email reply indicated unsubscribe or refusal; automatically suppressed from future outreach."})});
  }
  const nextStage=stop?"paused":"replied";
  await serviceFetch("crm_prospect_workflows?id=eq."+encodeURIComponent(workflow.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({
   stage:nextStage,last_replied_at:data.created_at||new Date().toISOString(),next_action:stop?"停止联系并记录客户拒绝/退订":"审核AI回复草稿并确认产品推荐",
   ai_error:aiError,updated_at:new Date().toISOString()
  })});
  await serviceFetch("crm_prospect_workflow_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({
   workflow_id:workflow.id,prospect_lead_id:lead.id,event_type:"email_reply_received",from_stage:workflow.stage,to_stage:nextStage,
   details:{email_inbox_id:rows[0]?.id||null,intent:stop?"unsubscribe_or_reject":analysis.intent||"unclassified",suggested_product_ids:suggested,ai_error:aiError}
  })});
  return NextResponse.json({ok:true,matched:true,stop_contact:stop,ai_reply_draft_created:Boolean(replyBody)});
 }catch(error){
  console.error("Inbound prospect email webhook failed",error);
  return NextResponse.json({ok:false,error:"Inbound email processing failed."},{status:500});
 }
}
