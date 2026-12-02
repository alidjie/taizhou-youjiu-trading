import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, randomUUID } from "node:crypto";
import sharp from "sharp";
import { IMAGE_PRESETS, resolveImagePreset } from "@/lib/image-presets";

export const runtime = "nodejs";
export const maxDuration = 60;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const hash=(v:Buffer|string)=>createHash("sha256").update(v).digest("hex");
const hmac=(k:Buffer|string,v:string)=>createHmac("sha256",k).update(v).digest();
const hex=(v:Buffer)=>v.toString("hex");
function sign(method:string,url:URL,body:Buffer,type:string,key:string,secret:string){
 const now=new Date(),amz=now.toISOString().replace(/[:-]|\.\d{3}/g,""),date=amz.slice(0,8),payload=hash(body),host=url.host;
 const headers="content-type:"+type+"\nhost:"+host+"\nx-amz-content-sha256:"+payload+"\nx-amz-date:"+amz+"\n";
 const signed="content-type;host;x-amz-content-sha256;x-amz-date";
 const canonical=[method,url.pathname,url.searchParams.toString(),headers,signed,payload].join("\n");
 const scope=date+"/auto/s3/aws4_request",toSign=["AWS4-HMAC-SHA256",amz,scope,hash(Buffer.from(canonical))].join("\n");
 const dk=hmac("AWS4"+secret,date),rk=hmac(dk,"auto"),sk=hmac(rk,"s3"),ak=hmac(sk,"aws4_request");
 return {Authorization:"AWS4-HMAC-SHA256 Credential="+key+"/"+scope+", SignedHeaders="+signed+", Signature="+hex(hmac(ak,toSign)),"Content-Type":type,"x-amz-content-sha256":payload,"x-amz-date":amz,Host:host};
}
async function r2(method:string,keyPath:string,body:Buffer,type:string){
 const account=process.env.R2_ACCOUNT_ID,bucket=process.env.R2_BUCKET_NAME||"youjiu-media",access=process.env.R2_ACCESS_KEY_ID,secret=process.env.R2_SECRET_ACCESS_KEY;
 if(!account||!access||!secret)throw new Error("R2 credentials are not configured.");
 const endpoint=process.env.R2_ENDPOINT||"https://"+account+".r2.cloudflarestorage.com";
 const url=new URL(endpoint.replace(/\/$/,"")+"/"+bucket+"/"+keyPath.split("/").map(encodeURIComponent).join("/"));
 return fetch(url,{method,headers:sign(method,url,body,type,access,secret),body:method==="PUT"?body:undefined,cache:"no-store"});
}
async function optimize(input:Buffer,preset:keyof typeof IMAGE_PRESETS){
 const config=IMAGE_PRESETS[preset],max=config.maxBytes;
 const meta=await sharp(input,{failOn:"error",limitInputPixels:50_000_000,animated:true}).metadata();
 if(!meta.width||!meta.height||!["jpeg","png","webp","avif","gif","tiff"].includes(meta.format||""))throw new Error("无法识别图片格式或图片数据损坏。");
 if(meta.pages&&meta.pages>1)throw new Error("动态 GIF 不支持直接转成静态 WebP，请先导出静态图片。");
 let w=Math.min(meta.width,config.width),q=84,h=Math.min(meta.height,config.height);
 for(let n=0;n<24;n++){
  const output=await sharp(input,{failOn:"error",limitInputPixels:50_000_000}).rotate().resize({width:w,height:h,fit:config.fit,position:"centre",background:config.background||{r:0,g:0,b:0,alpha:0},withoutEnlargement:true}).webp({quality:q,effort:6,smartSubsample:true}).toBuffer();
  if(output.length<=max){const dimensions=await sharp(output).metadata();return {buffer:output,quality:q,width:dimensions.width||w,height:dimensions.height||h};}
  if(q>70)q-=4;else if(w>640){w=Math.max(640,Math.round(w*.88));q=78;h=Math.max(1,Math.round(meta.height*w/meta.width));}else break;
 }
 throw new Error("优化后仍超过大小限制。请裁剪图片尺寸后重试，系统不会强行生成明显模糊的图片。");
}
export async function POST(req:NextRequest){
 try{
  const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token)return NextResponse.json({error:"Login required."},{status:401});
  const headers={apikey:SUPABASE_KEY,Authorization:"Bearer "+token};
  const ur=await fetch(SUPABASE_URL+"/auth/v1/user",{headers,cache:"no-store"});if(!ur.ok)return NextResponse.json({error:"Session expired."},{status:401});
  const user=await ur.json() as {id?:string};if(!user.id)return NextResponse.json({error:"Session expired."},{status:401});
  const pr=await fetch(SUPABASE_URL+"/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers,cache:"no-store"});
  const profiles=await pr.json() as Array<{role:string;is_active:boolean}>,profile=profiles[0];
  const isCrmAdmin=Boolean(profile?.is_active&&["admin","sales"].includes(profile.role));
  if(!isCrmAdmin){
   const cms=await fetch(SUPABASE_URL+"/rest/v1/cms_admins?select=user_id&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers,cache:"no-store"});
   if(!cms.ok||(await cms.json() as Array<{user_id:string}>).length===0)return NextResponse.json({error:"Image library access denied."},{status:403});
  }
  const body=await req.json() as {asset_id?:string};if(!body.asset_id)return NextResponse.json({error:"Missing asset_id."},{status:400});
  const ar=await fetch(SUPABASE_URL+"/rest/v1/crm_media_assets?select=id,object_key,original_object_key,public_url,collection,file_size,image_role&id=eq."+encodeURIComponent(body.asset_id)+"&status=eq.active&limit=1",{headers,cache:"no-store"});
  if(!ar.ok)return NextResponse.json({error:"读取图片资产失败："+await ar.text()},{status:400});
  const assets=await ar.json() as Array<{id:string;object_key:string;original_object_key:string|null;public_url:string;collection:string;file_size:number;image_role:string|null}>,asset=assets[0];
  if(!asset)return NextResponse.json({error:"图片不存在或已归档。"},{status:404});
  const sourceKey=asset.object_key;
  const download=await r2("GET",sourceKey,Buffer.alloc(0),"application/octet-stream");
  if(!download.ok)return NextResponse.json({error:"读取 R2 原图失败："+download.status},{status:502});
  const input=Buffer.from(await download.arrayBuffer()),preset=resolveImagePreset(asset.collection,asset.image_role||"other");
  const optimized=await optimize(input,preset);
  const newKey=asset.collection+"/"+new Date().toISOString().slice(0,10)+"/"+randomUUID()+".webp";
  const uploaded=await r2("PUT",newKey,optimized.buffer,"image/webp");
  if(!uploaded.ok)throw new Error("WebP 文件写入 R2 失败："+uploaded.status);
  const publicBase=(process.env.R2_PUBLIC_URL||"https://img.almcp.com").replace(/\/$/,"");
  const patch=await fetch(SUPABASE_URL+"/rest/v1/crm_media_assets?id=eq."+encodeURIComponent(asset.id),{method:"PATCH",headers:{...headers,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({object_key:newKey,original_object_key:null,public_url:publicBase+"/"+newKey,mime_type:"image/webp",file_size:optimized.buffer.length,width:optimized.width,height:optimized.height,optimization_status:"optimized",optimization_quality:optimized.quality}),cache:"no-store"});
  if(!patch.ok){await r2("DELETE",newKey,Buffer.alloc(0),"application/octet-stream").catch(()=>undefined);throw new Error("更新图片资产记录失败："+await patch.text());}
  await r2("DELETE",sourceKey,Buffer.alloc(0),"application/octet-stream").catch(()=>undefined);
  if(asset.original_object_key && asset.original_object_key !== sourceKey) await r2("DELETE",asset.original_object_key,Buffer.alloc(0),"application/octet-stream").catch(()=>undefined);
  return NextResponse.json({success:true,format:"webp",file_size:optimized.buffer.length,quality:optimized.quality,public_url:publicBase+"/"+newKey});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Image optimization failed."},{status:500});}
}
