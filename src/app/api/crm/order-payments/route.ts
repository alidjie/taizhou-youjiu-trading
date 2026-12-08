import { NextRequest,NextResponse } from "next/server";
import { requireTrackOrderConfig,serviceFetch,TrackOrderConfigError,verifyCrmActor } from "@/lib/track-order/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Order={id:string;owner_id:string};
type Payment={id:string;order_id:string;payment_type:"deposit"|"balance"|"other";amount:number;currency:"USD"|"CNY";status:"pending"|"received"|"overdue"|"cancelled";due_date:string|null;received_date:string|null;reference:string|null;customer_visible_note:string|null;created_by:string|null;created_at:string};
async function actorOrder(request:NextRequest,orderId:string){
 const actor=await verifyCrmActor(request);
 const rows=await serviceFetch<Order[]>(`crm_orders?select=id,owner_id&id=eq.${encodeURIComponent(orderId)}&limit=1`);
 const order=rows[0];
 if(!order||(actor.role!=="admin"&&order.owner_id!==actor.user_id))throw new Error("Forbidden");
 return actor;
}
export async function GET(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const orderId=request.nextUrl.searchParams.get("orderId")||"";
  if(!/^[0-9a-f-]{36}$/i.test(orderId))return NextResponse.json({success:false,error:"Invalid order."},{status:400});
  await actorOrder(request,orderId);
  const payments=await serviceFetch<Payment[]>(`crm_order_payments?select=*&order_id=eq.${encodeURIComponent(orderId)}&order=due_date.asc,created_at.asc&limit=100`);
  return NextResponse.json({success:true,payments});
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:error instanceof Error&&error.message==="Unauthorized"?401:error instanceof Error&&error.message==="Forbidden"?403:500;
  console.error("CRM order payment read failed:",error);
  return NextResponse.json({success:false,error:status===500?"Unable to load order payments.":"Access denied or service unavailable."},{status});
 }
}
export async function POST(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const body=await request.json() as Partial<Payment>;
  if(!body.order_id||!["deposit","balance","other"].includes(String(body.payment_type))||!["USD","CNY"].includes(String(body.currency))||!["pending","received","overdue","cancelled"].includes(String(body.status))||!Number.isFinite(Number(body.amount))||Number(body.amount)<=0)return NextResponse.json({success:false,error:"Please provide a valid payment type, amount, currency and status."},{status:400});
  const actor=await actorOrder(request,body.order_id);
  const rows=await serviceFetch<Payment[]>("crm_order_payments",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({order_id:body.order_id,payment_type:body.payment_type,amount:Number(body.amount),currency:body.currency,status:body.status,due_date:body.due_date||null,received_date:body.status==="received"?(body.received_date||new Date().toISOString().slice(0,10)):null,reference:body.reference?.trim()||null,customer_visible_note:body.customer_visible_note?.trim()||null,created_by:actor.user_id})});
  return NextResponse.json({success:true,payment:rows[0]});
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:error instanceof Error&&error.message==="Unauthorized"?401:error instanceof Error&&error.message==="Forbidden"?403:500;
  console.error("CRM order payment create failed:",error);
  return NextResponse.json({success:false,error:status===500?"Unable to save payment record.":"Access denied or service unavailable."},{status});
 }
}
export async function PATCH(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const body=await request.json() as {id?:string;order_id?:string;status?:string;due_date?:string|null;received_date?:string|null;customer_visible_note?:string|null;reference?:string|null};
  if(!body.id||!body.order_id||!["pending","received","overdue","cancelled"].includes(String(body.status)))return NextResponse.json({success:false,error:"Invalid payment update."},{status:400});
  await actorOrder(request,body.order_id);
  const rows=await serviceFetch<Payment[]>(`crm_order_payments?id=eq.${encodeURIComponent(body.id)}&order_id=eq.${encodeURIComponent(body.order_id)}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status:body.status,due_date:body.due_date||null,received_date:body.status==="received"?(body.received_date||new Date().toISOString().slice(0,10)):null,customer_visible_note:body.customer_visible_note?.trim()||null,reference:body.reference?.trim()||null,updated_at:new Date().toISOString()})});
  if(!rows[0])return NextResponse.json({success:false,error:"Payment record not found."},{status:404});
  return NextResponse.json({success:true,payment:rows[0]});
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:error instanceof Error&&error.message==="Unauthorized"?401:error instanceof Error&&error.message==="Forbidden"?403:500;
  console.error("CRM order payment update failed:",error);
  return NextResponse.json({success:false,error:status===500?"Unable to update payment record.":"Access denied or service unavailable."},{status});
 }
}
