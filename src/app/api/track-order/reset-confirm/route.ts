import { NextRequest,NextResponse } from "next/server";
import { hashOpaqueToken, hashPortalPassword, requireTrackOrderConfig, serviceFetch, TrackOrderConfigError } from "@/lib/track-order/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const body=await request.json() as {token?:string;password?:string};
  const token=String(body.token||"");
  const password=String(body.password||"");
  if(!token||password.length<10||password.length>200)return NextResponse.json({success:false,error:"Invalid reset request or password. Password must contain at least 10 characters."},{status:400});
  const rows=await serviceFetch<Array<{id:string;order_id:string;expires_at:string;used_at:string|null}>>(`crm_order_portal_reset_tokens?select=id,order_id,expires_at,used_at&token_hash=eq.${encodeURIComponent(hashOpaqueToken(token))}&limit=1`);
  const row=rows[0];
  if(!row||row.used_at||new Date(row.expires_at).getTime()<Date.now())return NextResponse.json({success:false,error:"This reset link is invalid or has expired. Request a new link."},{status:400});
  const now=new Date().toISOString();
  await serviceFetch(`crm_order_portal_reset_tokens?id=eq.${encodeURIComponent(row.id)}&used_at=is.null`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({used_at:now})});
  await serviceFetch(`crm_order_portal_credentials?order_id=eq.${encodeURIComponent(row.order_id)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({password_hash:hashPortalPassword(password),password_changed_at:now,failed_attempts:0,locked_until:null,updated_at:now})});
  await serviceFetch("crm_order_security_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({order_id:row.order_id,event_type:"password_reset_completed",actor_type:"customer",details:{}})});
  return NextResponse.json({success:true,message:"Password reset successfully. You can now sign in with your new password."});
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:500;
  console.error("Track Order reset confirmation failed:",error);
  return NextResponse.json({success:false,error:status===503?"Track Order service is not configured.":"Unable to reset your password."},{status});
 }
}
