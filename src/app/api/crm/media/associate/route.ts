import { NextRequest, NextResponse } from "next/server";
const URL=process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
async function actorFor(token:string){
 const headers={apikey:KEY,Authorization:"Bearer "+token};
 const u=await fetch(URL+"/auth/v1/user",{headers,cache:"no-store"});if(!u.ok)return null;
 const user=await u.json() as {id?:string};if(!user.id)return null;
 const p=await fetch(URL+"/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers,cache:"no-store"});
 if(!p.ok)return null;const rows=await p.json() as Array<{role:string;is_active:boolean}>;
 return rows[0]?.is_active&&["admin","sales"].includes(rows[0].role)?{id:user.id,headers}:null;
}
export async function POST(req:NextRequest){
 try{
  const token=(req.headers.get("authorization")||"").replace(/^Bearer\\s+/i,"").trim();if(!token)return NextResponse.json({error:"Login required."},{status:401});
  const actor=await actorFor(token);if(!actor)return NextResponse.json({error:"Image library access denied."},{status:403});
  const body=await req.json() as {asset_id?:string;link_type?:string;linked_record_id?:string;link_label?:string};
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(!uuid.test(body.asset_id||"")||!uuid.test(body.linked_record_id||"")||!["product","blog","seo"].includes(body.link_type||""))return NextResponse.json({error:"图片 ID、关联记录 ID 或关联类型无效。"},{status:400});
  const asset=await fetch(URL+"/rest/v1/crm_media_assets?id=eq."+body.asset_id+"&status=eq.active&select=id",{headers:actor.headers,cache:"no-store"});
  if(!asset.ok||!(await asset.json() as unknown[]).length)return NextResponse.json({error:"图片不存在或已归档。"},{status:404});
  const saved=await fetch(URL+"/rest/v1/crm_media_asset_links?on_conflict=asset_id,link_type,linked_record_id",{method:"POST",headers:{...actor.headers,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=representation"},body:JSON.stringify({asset_id:body.asset_id,link_type:body.link_type,linked_record_id:body.linked_record_id,link_label:(body.link_label||"").trim().slice(0,160)||null,created_by:actor.id}),cache:"no-store"});
  if(!saved.ok)return NextResponse.json({error:"关联保存失败："+(await saved.text()).slice(0,300)},{status:500});
  return NextResponse.json({links:await saved.json()},{status:201});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Association failed."},{status:500});}
}
