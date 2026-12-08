import { NextRequest, NextResponse } from "next/server";
import { requireTrackOrderConfig, serviceFetch, TrackOrderConfigError, verifyPortalSession } from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "youjiu_track_order";

type OrderRow = { id:string; customer_id:string; order_no:string; commercial_invoice_no:string; status:string; total_usd:number; total_cny:number; order_date:string; expected_delivery_date:string|null; actual_delivery_date:string|null; payment_terms:string|null; incoterm:string|null; loading_port:string|null; destination_port:string|null };
type Customer = { company_name:string; contact_name:string };
type Update = { id:string; status:string|null; progress_description:string; expected_delivery_date:string|null; actual_delivery_date:string|null; customer_visible:boolean; created_at:string };
type Item = { id:string; model_code:string|null; product_name:string; description:string|null; quantity:number; price_basis:string; image_url:string|null };
type Payment = { id:string; payment_type:string; amount:number; currency:string; status:string; due_date:string|null; received_date:string|null; customer_visible_note:string|null };
type Product = { id:string; slug:string; name:string; model_code:string|null; category:string; image:string|null; hero_image:string|null; short_description:string|null };

export async function GET(request:NextRequest) {
  try {
    requireTrackOrderConfig();
    const session = verifyPortalSession(request.cookies.get(COOKIE)?.value||"");
    if (!session) return NextResponse.json({success:false,error:"Your session has expired. Please sign in again."},{status:401});
    const orders = await serviceFetch<OrderRow[]>(`crm_orders?select=id,customer_id,order_no,commercial_invoice_no,status,total_usd,total_cny,order_date,expected_delivery_date,actual_delivery_date,payment_terms,incoterm,loading_port,destination_port&id=eq.${encodeURIComponent(session.orderId)}&limit=1`);
    const order = orders[0];
    if (!order) return NextResponse.json({success:false,error:"Order record not found."},{status:404});
    const credentials=await serviceFetch<Array<{updated_at:string;password_changed_at:string|null}>>(`crm_order_portal_credentials?select=updated_at,password_changed_at&order_id=eq.${encodeURIComponent(order.id)}&limit=1`);
    const credential=credentials[0];
    if(!credential||Date.parse(credential.updated_at)!==Date.parse(session.sessionVersion))return NextResponse.json({success:false,error:"Your session has expired. Please sign in again."},{status:401});
    // Enforce first-login password change on the server. Never return order, payment,
    // shipment, or product data while the credential still has its initial password.
    if(session.forcePasswordChange||!credential.password_changed_at){
      return NextResponse.json({success:true,forcePasswordChange:true});
    }
    const [customers,updates,items,payments,products,docs] = await Promise.all([
      serviceFetch<Customer[]>(`crm_customers?select=company_name,contact_name&id=eq.${encodeURIComponent(order.customer_id)}&limit=1`),
      serviceFetch<Update[]>(`crm_order_updates?select=id,status,progress_description,expected_delivery_date,actual_delivery_date,customer_visible,created_at&customer_visible=eq.true&order_id=eq.${encodeURIComponent(order.id)}&order=created_at.desc&limit=100`),
      serviceFetch<Item[]>(`crm_order_items?select=id,model_code,product_name,description,quantity,price_basis,image_url&order_id=eq.${encodeURIComponent(order.id)}&order=line_no.asc&limit=200`),
      serviceFetch<Payment[]>(`crm_order_payments?select=id,payment_type,amount,currency,status,due_date,received_date,customer_visible_note&order_id=eq.${encodeURIComponent(order.id)}&order=due_date.asc&limit=100`),
      serviceFetch<Product[]>(`products?select=id,slug,name,model_code,category,image,hero_image,short_description&published=eq.true&order=sort_order.asc&limit=6`),
      serviceFetch<Array<{document_type:string;shipping_fields:Record<string,unknown>}>>(`crm_trade_documents?select=document_type,shipping_fields&order_id=eq.${encodeURIComponent(order.id)}&document_type=in.(CI,PL)&order=created_at.desc&limit=5`)
    ]);
    const shipping = docs.map(doc=>doc.shipping_fields||{}).map(fields=>({
      carrier:fields.carrier||fields.shipping_company||null,
      vessel:fields.vessel||fields.vessel_name||null,
      voyage:fields.voyage||null,
      container_no:fields.container_no||fields.container_number||null,
      bill_of_lading_no:fields.bill_of_lading_no||fields.bl_no||null,
      tracking_no:fields.tracking_no||fields.tracking_number||null,
      etd:fields.etd||fields.estimated_departure||null,
      eta:fields.eta||fields.estimated_arrival||null
    })).filter(row=>Object.values(row).some(Boolean));
    return NextResponse.json({success:true,forcePasswordChange:session.forcePasswordChange,order,customer:customers[0]||{company_name:"",contact_name:""},updates,items,payments,shipping,recommendedProducts:products});
  } catch(error) {
    const status = error instanceof TrackOrderConfigError ? 503 : 500;
    console.error("Track Order session load failed:",error);
    return NextResponse.json({success:false,error:status===503?"Track Order service is not configured.":"Unable to load order information."},{status});
  }
}

export async function DELETE() {
  const response=NextResponse.json({success:true});
  response.cookies.set(COOKIE,"",{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/api/track-order",maxAge:0});
  return response;
}
