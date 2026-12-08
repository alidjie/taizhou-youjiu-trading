import { NextRequest, NextResponse } from "next/server";
import { createPortalSession, requireTrackOrderConfig, serviceFetch, TrackOrderConfigError, verifyPortalPassword, notifyOrderOwner } from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "youjiu_track_order";

type OrderRow = { id:string; commercial_invoice_no:string };
type Credential = { password_hash:string; failed_attempts:number; locked_until:string|null; password_changed_at:string|null };

export async function POST(request:NextRequest) {
  try {
    requireTrackOrderConfig();
    if (!process.env.TRACK_ORDER_SESSION_SECRET) throw new TrackOrderConfigError("Missing TRACK_ORDER_SESSION_SECRET");
    const body = await request.json() as { invoiceNo?:string; password?:string };
    const invoiceNo = String(body.invoiceNo||"").trim().toUpperCase();
    const password = String(body.password||"");
    if (!invoiceNo || !password || invoiceNo.length > 80 || password.length > 200) {
      return NextResponse.json({success:false,error:"Enter your Commercial Invoice No. and password."},{status:400});
    }
    const orders = await serviceFetch<OrderRow[]>(`crm_orders?select=id,commercial_invoice_no&commercial_invoice_no=eq.${encodeURIComponent(invoiceNo)}&limit=1`);
    const order = orders[0];
    const credentials = order ? await serviceFetch<Credential[]>(`crm_order_portal_credentials?select=password_hash,failed_attempts,locked_until,password_changed_at&order_id=eq.${encodeURIComponent(order.id)}&limit=1`) : [];
    const credential = credentials[0];
    if (!order || !credential) return NextResponse.json({success:false,error:"The login details are incorrect. Check your Commercial Invoice No. and password."},{status:401});
    if (credential.locked_until && new Date(credential.locked_until).getTime() > Date.now()) {
      return NextResponse.json({success:false,error:"Access is temporarily locked after three unsuccessful attempts. Use the password reset link or try again after 30 minutes.",lockedUntil:credential.locked_until},{status:423});
    }
    if (!verifyPortalPassword(password,credential.password_hash)) {
      const result = await serviceFetch<{attempts:number;locked:boolean;locked_until:string|null}>("rpc/crm_track_order_failed_login",{
        method:"POST",body:JSON.stringify({p_order_id:order.id})
      });
      if (result.locked) {
        try {
          const origin = new URL(request.url).origin;
          await fetch(origin+"/api/track-order/notify-owner",{method:"POST",headers:{"Content-Type":"application/json","x-track-order-internal":process.env.TRACK_ORDER_SESSION_SECRET||""},body:JSON.stringify({orderId:order.id,eventType:"login_locked"})});
        } catch {}
        return NextResponse.json({success:false,error:"Your access is locked for 30 minutes after three unsuccessful attempts. You can restore access earlier using the password reset email.",lockedUntil:result.locked_until},{status:423});
      }
      return NextResponse.json({success:false,error:`The login details are incorrect. ${Math.max(0,3-result.attempts)} attempt(s) remaining.`},{status:401});
    }
    const now = new Date().toISOString();
    await serviceFetch(`crm_order_portal_credentials?order_id=eq.${encodeURIComponent(order.id)}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({failed_attempts:0,locked_until:null,last_login_at:now,updated_at:now})});
    await serviceFetch("crm_order_security_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({order_id:order.id,event_type:"login_succeeded",actor_type:"customer",details:{}})});
    const response = NextResponse.json({success:true,forcePasswordChange:!credential.password_changed_at});
    response.cookies.set(COOKIE,createPortalSession(order.id,!credential.password_changed_at),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/api/track-order",maxAge:60*60*12});
    return response;
  } catch(error) {
    const status = error instanceof TrackOrderConfigError ? 503 : 500;
    console.error("Track Order login failed:",error);
    return NextResponse.json({success:false,error:status===503?"Track Order service is not configured.":"Unable to sign in right now."},{status});
  }
}
