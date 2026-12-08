import { NextRequest,NextResponse } from "next/server";
import { requireTrackOrderConfig,serviceFetch,TrackOrderConfigError,verifyCrmActor } from "@/lib/track-order/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Order={id:string;order_no:string;commercial_invoice_no:string;owner_id:string};
type Event={id:string;order_id:string;event_type:string;created_at:string;notified_owner_at:string|null};
export async function GET(request:NextRequest){
 try{
  requireTrackOrderConfig();
  const actor=await verifyCrmActor(request);
  let orders:Order[];
  if(actor.role==="admin"){
   orders=await serviceFetch<Order[]>("crm_orders?select=id,order_no,commercial_invoice_no,owner_id&limit=1000");
  }else{
   orders=await serviceFetch<Order[]>(`crm_orders?select=id,order_no,commercial_invoice_no,owner_id&owner_id=eq.${encodeURIComponent(actor.user_id)}&limit=1000`);
  }
  const ids=orders.map(o=>o.id);
  if(!ids.length)return NextResponse.json({success:true,events:[]});
  const events=await serviceFetch<Event[]>(`crm_order_security_events?select=id,order_id,event_type,created_at,notified_owner_at&event_type=in.(login_locked,password_reset_requested,password_reset_completed)&created_at=gte.${encodeURIComponent(new Date(Date.now()-30*86400000).toISOString())}&order=created_at.desc&limit=100`);
  const allowed=new Set(ids);
  const orderMap=new Map(orders.map(o=>[o.id,o]));
  const safe=events.filter(e=>allowed.has(e.order_id)).map(e=>({id:e.id,event_type:e.event_type,created_at:e.created_at,notified_owner_at:e.notified_owner_at,order_no:orderMap.get(e.order_id)?.order_no||"",commercial_invoice_no:orderMap.get(e.order_id)?.commercial_invoice_no||""}));
  return NextResponse.json({success:true,events:safe});
 }catch(error){
  const status=error instanceof TrackOrderConfigError?503:error instanceof Error&&error.message==="Unauthorized"?401:error instanceof Error&&error.message==="Forbidden"?403:500;
  console.error("Track Order security alerts failed:",error);
  return NextResponse.json({success:false,error:"Unable to load security alerts."},{status});
 }
}
