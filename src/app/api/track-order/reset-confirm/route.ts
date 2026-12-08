import { NextRequest,NextResponse } from "next/server";
import { hashOpaqueToken, hashPortalPassword, requireTrackOrderConfig, serviceFetch, TrackOrderConfigError, notifyOrderOwner } from "@/lib/track-order/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const body=await request.json() as {token?:string;password?:string};
  const token=String(body.token||"");
  const password=String(body.password||"");
  if(!token||password.length<10||password.length>200)return NextResponse.json({success:false,error:"Invalid reset request or password. Password must contain at least 10 characters."},{status:400});
  const consumed=await serviceFetch<boolean>("rpc/crm_track_order_consume_reset_token",{
   method:"POST",body:JSON.stringify({p_token_hash:hashOpaqueToken(token),p_password_hash:hashPortalPassword(password)})
  });
  if(!consumed)return NextResponse.json({success:false,error:"This reset link is invalid, has expired, or has already been used. Request a new link."},{status:400});\n  const tokenRows=await serviceFetch<Array<{order_id:string}>>(`crm_order_portal_reset_tokens?select=order_id&token_hash=eq.${encodeURIComponent(hashOpaqueToken(token))}&limit=1`);\n  if(tokenRows[0])await notifyOrderOwner(tokenRows[0].order_id,"password_reset_completed");
  return NextResponse.json({success:true,message:"Password reset successfully. You can now sign in with your new password."});
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:500;
  console.error("Track Order reset confirmation failed:",error);
  return NextResponse.json({success:false,error:status===503?"Track Order service is not configured.":"Unable to reset your password."},{status});
 }
}
