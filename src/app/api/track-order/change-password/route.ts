import { NextRequest, NextResponse } from "next/server";
import { hashPortalPassword, requireTrackOrderConfig, serviceFetch, TrackOrderConfigError, verifyPortalSession } from "@/lib/track-order/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="youjiu_track_order";
export async function POST(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const session=verifyPortalSession(request.cookies.get(COOKIE)?.value||"");
  if(!session)return NextResponse.json({success:false,error:"Your session has expired. Please sign in again."},{status:401});
  const credentials=await serviceFetch<Array<{updated_at:string}>>(`crm_order_portal_credentials?select=updated_at&order_id=eq.${encodeURIComponent(session.orderId)}&limit=1`);
  if(!credentials[0]||Date.parse(credentials[0].updated_at)!==Date.parse(session.sessionVersion))return NextResponse.json({success:false,error:"Your session has expired. Please sign in again."},{status:401});
  const body=await request.json() as {password?:string};
  const password=String(body.password||"");
  if(password.length<10||password.length>200)return NextResponse.json({success:false,error:"Password must contain at least 10 characters."},{status:400});
  const now=new Date().toISOString();
  await serviceFetch(`crm_order_portal_credentials?order_id=eq.${encodeURIComponent(session.orderId)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({password_hash:hashPortalPassword(password),password_changed_at:now,failed_attempts:0,locked_until:null,updated_at:now})});
  try{await serviceFetch("crm_order_security_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({order_id:session.orderId,event_type:"password_changed",actor_type:"customer",details:{}})});}catch(eventError){console.error("Track Order password-change event logging failed:",eventError);}
  const response=NextResponse.json({success:true,message:"Your password has been updated."});
  const {createPortalSession}=await import("@/lib/track-order/server");
  response.cookies.set(COOKIE,createPortalSession(session.orderId,false,now),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/api/track-order",maxAge:60*60*12});
  return response;
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:500;
  console.error("Track Order password update failed:",error);
  return NextResponse.json({success:false,error:status===503?"Track Order service is not configured.":"Unable to update your password."},{status});
 }
}
