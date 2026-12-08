import { NextRequest,NextResponse } from "next/server";
import { createOpaqueToken, escapeHtml, hashOpaqueToken, requireTrackOrderConfig, requireTrackOrderEmailConfig, sendTrackOrderEmail, serviceFetch, TrackOrderConfigError, notifyOrderOwner } from "@/lib/track-order/server";
import { createHash } from "node:crypto";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:NextRequest){
 const generic={success:true,message:"If the order details match our records, a password reset link will be sent to the registered work email."};
 try{
  requireTrackOrderEmailConfig();
  const body=await request.json() as {invoiceNo?:string;email?:string};
  const invoiceNo=String(body.invoiceNo||"").trim().toUpperCase();
  const email=String(body.email||"").trim().toLowerCase();
  if(!invoiceNo||!email||invoiceNo.length>80||email.length>254)return NextResponse.json(generic);
  const orders=await serviceFetch<Array<{id:string;commercial_invoice_no:string;customer_id:string;owner_id:string;order_no:string}>>(`crm_orders?select=id,commercial_invoice_no,customer_id,owner_id,order_no&commercial_invoice_no=eq.${encodeURIComponent(invoiceNo)}&limit=1`);
  const order=orders[0];
  if(!order)return NextResponse.json(generic);
  const customers=await serviceFetch<Array<{email:string|null;contact_name:string|null;company_name:string}>>(`crm_customers?select=email,contact_name,company_name&id=eq.${encodeURIComponent(order.customer_id)}&limit=1`);
  const customer=customers[0];
  if(!customer?.email||customer.email.trim().toLowerCase()!==email)return NextResponse.json(generic);
  const recent=await serviceFetch<Array<{id:string}>>(`crm_order_portal_reset_tokens?select=id&order_id=eq.${encodeURIComponent(order.id)}&requested_at=gte.${encodeURIComponent(new Date(Date.now()-2*60*1000).toISOString())}&limit=1`);
  if(recent.length)return NextResponse.json(generic);
  await serviceFetch(`crm_order_portal_reset_tokens?order_id=eq.${encodeURIComponent(order.id)}&used_at=is.null`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({used_at:new Date().toISOString()})});
  const token=createOpaqueToken(32);
  const tokenHash=hashOpaqueToken(token);
  const expiresAt=new Date(Date.now()+30*60*1000).toISOString();
  const forwarded=request.headers.get("x-forwarded-for")||"";
  await serviceFetch("crm_order_portal_reset_tokens",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({order_id:order.id,token_hash:tokenHash,expires_at:expiresAt,request_ip_hash:createHash("sha256").update(forwarded).digest("hex")})});
  const resetUrl=new URL("/about",process.env.NEXT_PUBLIC_SITE_URL||"https://www.almcp.com");
  resetUrl.searchParams.set("reset",token);
  const html=`<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6"><h2>Reset your YOUJIU Track Order password</h2><p>We received a request to restore access to the order tracking portal for Commercial Invoice No. <strong>${escapeHtml(order.commercial_invoice_no)}</strong>.</p><p><a href="${resetUrl.toString()}" style="display:inline-block;background:#A3E635;color:#07111F;padding:12px 20px;text-decoration:none;font-weight:bold;border-radius:6px">Reset Password</a></p><p>This single-use link expires in 30 minutes. If you did not request it, you can ignore this email.</p><p>YOUJIU Team</p></div>`;
  const messageId=await sendTrackOrderEmail(customer.email,"YOUJIU Track Order – Password Reset",html);
  await serviceFetch("crm_order_security_events",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({order_id:order.id,event_type:"password_reset_requested",actor_type:"customer",details:{email_message_id:messageId,recipient_masked:email.replace(/^(.).+(@.*)$/,"$1***$2")}})});
  await notifyOrderOwner(order.id,"password_reset_requested");
  return NextResponse.json(generic);
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:500;
  console.error("Track Order reset request failed:",error);
  return NextResponse.json(status===503?{success:false,error:"Password reset email service is not configured."}:generic,{status});
 }
}
