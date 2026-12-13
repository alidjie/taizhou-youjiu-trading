import { NextRequest, NextResponse } from "next/server";
import { getTranslationGlossary } from "../../../../lib/translation-glossary";

export const runtime = "nodejs";
export const maxDuration = 60;

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const MODEL = process.env.GEMINI_TRANSLATION_MODEL || "gemini-3.5-flash-lite";
const names: Record<string,string> = { fr:"French", de:"German", es:"Spanish", ar:"Arabic", ru:"Russian", pt:"Portuguese" };

function schemaShape(value: unknown): unknown {
  if (Array.isArray(value)) return value.length ? [schemaShape(value[0])] : [];
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, child]) => [key, schemaShape(child)]));
  if (value === null) return "null";
  return typeof value;
}
function structureIssues(source: unknown, target: unknown, path="$"): string[] {
  if (Array.isArray(source)) {
    if (!Array.isArray(target) || source.length !== target.length) return [path + ": array shape changed"];
    return source.flatMap((v,i)=>structureIssues(v,target[i],path+"["+i+"]"));
  }
  if (source && typeof source === "object") {
    if (!target || typeof target !== "object" || Array.isArray(target)) return [path + ": object shape changed"];
    const a=Object.keys(source as object).sort(), b=Object.keys(target as object).sort();
    if (a.join("|")!==b.join("|")) return [path + ": JSON keys changed"];
    return a.flatMap(k=>structureIssues((source as Record<string,unknown>)[k],(target as Record<string,unknown>)[k],path+"."+k));
  }
  if (typeof source!==typeof target || (typeof source==="number" && source!==target) || (typeof source==="boolean" && source!==target) || (source===null && target!==null)) return [path+": protected value changed"];
  return [];
}
const protectedTokenPattern = /https?:\/\/[^\s"'<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\d+(?:[.,]\d+)?\b|\b(?:CKD|SKD|OEM|ODM|BLDC|BMS|VIN|HS\s?Code|FOB|CIF|EXW|FCA|CFR|CPT|CIP|DAP|DPU|DDP|MOQ|TT|L\/C|UN38\.3|MSDS|IEC|ISO\s?\d{4,5})\b|\b[A-Z]{2,}[A-Z0-9-]*\d+[A-Z0-9-]*\b/gi;
function collectProtectedTokens(value:unknown, out=new Set<string>()):Set<string>{
  if(typeof value==="string"){for(const match of value.matchAll(protectedTokenPattern)){const token=match[0].replace(/[.,;:!?)}\\]]+$/g,"");if(token)out.add(token);}}
  else if(Array.isArray(value))value.forEach(item=>collectProtectedTokens(item,out));
  else if(value&&typeof value==="object")Object.values(value as Record<string,unknown>).forEach(item=>collectProtectedTokens(item,out));
  return out;
}
function protectedFieldIssues(source:unknown,target:unknown,path="$",field=""):string[]{
  const immutable=new Set(["id","slug","model_code","product_categories","type","image","hero_image","gallery","button_url","video_url","image_url","url"]);
  if(immutable.has(field)&&JSON.stringify(source)!==JSON.stringify(target))return [path+": immutable field changed"];
  if(Array.isArray(source)&&Array.isArray(target))return source.flatMap((v,i)=>protectedFieldIssues(v,target[i],path+"["+i+"]",field));
  if(source&&typeof source==="object"&&target&&typeof target==="object"&&!Array.isArray(target))return Object.keys(source as object).flatMap(k=>protectedFieldIssues((source as Record<string,unknown>)[k],(target as Record<string,unknown>)[k],path+"."+k,k));
  return [];
}
async function db(path:string, init:RequestInit={}) {
  const response=await fetch(URL+"/rest/v1/"+path,{...init,headers:{apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json",...(init.headers||{})},cache:"no-store"});
  const text=await response.text();
  if(!response.ok) throw new Error(text || "Supabase request failed");
  return text ? JSON.parse(text) : null;
}
type TranslationJobItem = { id:string; job_id:string; entity_type:string; entity_id:string; locale:string; source_content:Record<string,unknown>; should_publish:boolean; attempts:number; max_attempts:number };
async function failItem(item: TranslationJobItem, message: string) {
  const terminal=item.attempts>=item.max_attempts;
  const delay=Math.min(60, Math.pow(2,item.attempts)*2);
  await db("crm_translation_job_items?id=eq."+item.id,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:terminal?"failed":"retry",last_error:message.slice(0,3000),available_at:new Date(Date.now()+delay*60000).toISOString(),locked_at:null,updated_at:new Date().toISOString(),...(terminal?{finished_at:new Date().toISOString()}:{})})});
}
async function processItem(item: TranslationJobItem) {
  const prior=await db("site_translations?select=id,is_human_edited,status&entity_type=eq."+encodeURIComponent(item.entity_type)+"&entity_id=eq."+encodeURIComponent(item.entity_id)+"&locale=eq."+item.locale+"&limit=1");
  if(prior?.[0]?.is_human_edited) {
    await db("crm_translation_job_items?id=eq."+item.id,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:"skipped",last_error:"Protected human-edited translation.",locked_at:null,finished_at:new Date().toISOString()})});
    return "skipped";
  }
  const glossary = getTranslationGlossary(item.locale);
  const exactSchema = JSON.stringify(schemaShape(item.source_content));
  const instruction = "You are the senior YOUJIU localization editor. Translate only reader-facing STRING VALUES into "+names[item.locale]+". JSON property names are machine identifiers, not prose: NEVER translate, rename, omit, add, reorder, or change any JSON key. The output must match this exact JSON schema, including every key and nesting level: "+exactSchema+". Preserve object structure, array order and length. Preserve all numbers, booleans, nulls, URLs, email addresses, model codes, SKUs, product names, units and trade abbreviations exactly. Do not add wrapper keys, explanations, or markdown fences. Use professional B2B electric mobility and export trade terminology. For Arabic use Modern Standard Arabic. "+(glossary ? "Apply this YOUJIU glossary consistently: "+glossary : "")+" Return only a valid JSON object.";
  const apiKey: string = String(process.env.GEMINI_API_KEY ?? "").trim();
  if (apiKey.length === 0) throw new Error("GEMINI_API_KEY is not configured.");
  async function ask(payload:unknown, mode:string) {
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+MODEL+":generateContent?key="+encodeURIComponent(String(apiKey)),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({systemInstruction:{parts:[{text:instruction+" Mode: "+mode}]},contents:[{role:"user",parts:[{text:JSON.stringify(payload)}]}],generationConfig:{responseMimeType:"application/json",temperature:0.1}}),cache:"no-store"});
    const data=await response.json() as { error?:{message?:string}; candidates?:Array<{content?:{parts?:Array<{text?:string}>}}> };
    if(!response.ok) throw new Error(data.error?.message||"Gemini request failed.");
    const raw=data.candidates?.[0]?.content?.parts?.map(part=>part.text||"").join("").trim();
    if(!raw) throw new Error("Gemini returned empty output.");
    const parsed=JSON.parse(raw);
    if(!parsed || typeof parsed!=="object" || Array.isArray(parsed)) throw new Error("Gemini output is not a JSON object.");
    return parsed;
  }
  const first=await ask(item.source_content,"Initial translation");
  const reviewed=await ask({english_source:item.source_content,existing_translation:first},"Second-pass quality review and correction");
  const issues=[...structureIssues(item.source_content,reviewed),...protectedFieldIssues(item.source_content,reviewed)];
  const translatedText=JSON.stringify(reviewed);
  const missingTokens=[...collectProtectedTokens(item.source_content)].filter(token=>!translatedText.includes(token));
  if(issues.length || missingTokens.length) throw new Error("Translation quality validation failed: "+[...issues,...missingTokens.map(token=>"Protected token changed or omitted: "+token)].slice(0,12).join("; "));
  const saved=await db("rpc/save_ai_site_translation",{method:"POST",body:JSON.stringify({p_entity_type:item.entity_type,p_entity_id:item.entity_id,p_locale:item.locale,p_source_content:item.source_content,p_translated_content:reviewed,p_should_publish:item.should_publish})});
  if (saved !== true) {
    await db("crm_translation_job_items?id=eq."+item.id,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:"skipped",last_error:"AI result not saved because a human-edited translation is protected.",locked_at:null,finished_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
    return "skipped";
  }
  await db("crm_translation_job_items?id=eq."+item.id,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:item.should_publish?"published":"draft",last_error:null,locked_at:null,finished_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
  return item.should_publish?"published":"draft";
}

async function handleWorker(request:NextRequest) {
  const secret=process.env.TRANSLATION_WORKER_SECRET;
  const auth=request.headers.get("authorization")||"";
  if(!secret || auth!=="Bearer "+secret) return NextResponse.json({error:"Unauthorized"},{status:401});
  if(!KEY || !process.env.GEMINI_API_KEY) return NextResponse.json({error:"Worker environment is incomplete."},{status:503});
  let processed=0,failed=0,skipped=0;
  try {
    // Recover expired worker leases, so an interrupted invocation can resume safely.
    await db("crm_translation_job_items?status=eq.processing&locked_at=lt."+encodeURIComponent(new Date(Date.now()-5*60000).toISOString()),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({status:"retry",locked_at:null,available_at:new Date().toISOString(),last_error:"Worker lease expired; item returned to retry queue."})});
    for(let i=0;i<3;i++) {
      const claimed=await db("rpc/claim_translation_job_item",{method:"POST",body:JSON.stringify({p_job_id:null})});
      const item=Array.isArray(claimed)?claimed[0]:claimed;
      if(!item?.id) break;
      try {
        const outcome=await processItem(item);
        if(outcome==="skipped") skipped++; else processed++;
      } catch(error) {
        failed++;
        await failItem(item,error instanceof Error?error.message:"Translation failed.");
      }
      await db("crm_translation_jobs?id=eq."+item.job_id,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({updated_at:new Date().toISOString()})});
    }
    // Recompute aggregate counters and close finished jobs.
    await db("rpc/refresh_translation_job_totals",{method:"POST",body:"{}"});
    return NextResponse.json({ok:true,processed,failed,skipped});
  } catch(error) {
    return NextResponse.json({error:error instanceof Error?error.message:"Worker failed.",processed,failed,skipped},{status:500});
  }
}

export async function POST(request:NextRequest) { return handleWorker(request); }
export async function GET(request:NextRequest) { return handleWorker(request); }
