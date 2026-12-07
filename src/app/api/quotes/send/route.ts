import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
type QuoteItemData = { model_code:string|null; product_name:string; price_basis:string; quantity:number|string; unit_price:number|string; line_total?:number|string|null; packing_quantity:number|null; image_url:string|null; product_snapshot?:{ currency?:string; min_order_quantity?:number; specifications?:Record<string,unknown> } };

const reply = (body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const esc=(value:unknown)=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));

export async function POST(request:NextRequest){
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL||"https://fsqpeuulaglnnwfyxndj.supabase.co";
 const anonKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
 const resendKey=process.env.RESEND_API_KEY;
 const authorization=request.headers.get("authorization")||"";
 if(!url||!anonKey||!resendKey)return reply({error:"Quotation email service is not configured."},503);
 if(!authorization.startsWith("Bearer "))return reply({error:"CRM login required."},401);
 const token=authorization.slice(7);
 const headers={apikey:anonKey,Authorization:"Bearer "+token,"Content-Type":"application/json"};
 try{
  const userResponse=await fetch(url+"/auth/v1/user",{headers:{apikey:anonKey,Authorization:"Bearer "+token},cache:"no-store"});
  if(!userResponse.ok)return reply({error:"CRM session expired."},401);
  const user=await userResponse.json() as {id:string};
  const profileResponse=await fetch(url+"/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers,cache:"no-store"});
  const profiles=await profileResponse.json() as Array<{role:string;is_active:boolean}>;
  if(!profileResponse.ok||!profiles[0]?.is_active||!["admin","sales"].includes(profiles[0].role))return reply({error:"You are not authorized to send quotations."},403);
  const body=await request.json() as {quoteId?:string};
  const quoteId=String(body.quoteId||"");
  if(!/^[0-9a-f-]{36}$/i.test(quoteId))return reply({error:"Invalid quotation ID."},400);
  const quoteResponse=await fetch(url+"/rest/v1/crm_quotes?select=*&id=eq."+encodeURIComponent(quoteId)+"&limit=1",{headers,cache:"no-store"});
  const quoteRows=await quoteResponse.json();
  const quote=quoteRows[0];
  if(!quoteResponse.ok||!quote)return reply({error:"Quotation not found or access denied."},404);
  if(profiles[0].role==="sales"&&quote.owner_id!==user.id)return reply({error:"Sales users can only send their own quotations."},403);
  if(quote.status!=="draft")return reply({error:"Only draft quotations can be sent. Sent, accepted, rejected, expired or converted quotations cannot be sent again.",status:quote.status},409);
  if(quote.valid_until&&String(quote.valid_until)<new Date().toISOString().slice(0,10))return reply({error:"This draft quotation has expired. Edit its validity date before sending."},409);
  // Recover a prior provider-accepted send if the previous request failed before updating quote status.
  const priorLogResponse=await fetch(url+"/rest/v1/crm_quote_email_logs?select=id,recipient,provider_message_id,metadata&quote_id=eq."+encodeURIComponent(quoteId)+"&method=eq.resend&metadata->>provider_accepted=eq.true&order=sent_at.desc&limit=1",{headers,cache:"no-store"});
  if(!priorLogResponse.ok)return reply({error:"Unable to verify previous quotation email attempts. Do not retry until the quotation email log can be checked."},502);
  const priorLogs=await priorLogResponse.json() as Array<{id:string;recipient:string;provider_message_id:string|null}>;
  if(priorLogs[0]){
   const recovery=await fetch(url+"/rest/v1/crm_quotes?id=eq."+encodeURIComponent(quoteId),{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({status:"sent",sent_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
   const recoveredRows=recovery.ok?await recovery.json().catch(()=>[]):[];
   return reply({success:true,quoteNo:quote.quote_no,recipient:priorLogs[0].recipient, messageId:priorLogs[0].provider_message_id||null,recovered:true,warning:!recovery.ok||!recoveredRows.length?"The email provider had already accepted this quotation. The CRM status could not be confirmed; do not send it again until the record is checked.":null},200);
  }
  const [itemsResponse,customerResponse]=await Promise.all([
   fetch(url+"/rest/v1/crm_quote_items?select=*&quote_id=eq."+encodeURIComponent(quoteId)+"&order=line_no.asc",{headers,cache:"no-store"}),
   fetch(url+"/rest/v1/crm_customers?select=email,contact_name,company_name&id=eq."+encodeURIComponent(quote.customer_id)+"&limit=1",{headers,cache:"no-store"})
  ]);
  const items=await itemsResponse.json() as QuoteItemData[];const customers=await customerResponse.json();
  const buyer=quote.buyer_snapshot||customers[0]||{};
  const recipient=String(buyer.email||customers[0]?.email||"").trim();
  if(!recipient||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))return reply({error:"The customer record has no valid email address."},400);
  if(!itemsResponse.ok||!customerResponse.ok||!items.length)return reply({error:"Quotation product details could not be loaded."},502);
  const money=(n:unknown,currency:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency,maximumFractionDigits:2}).format(Number(n||0));
  const rows=items.map((item:QuoteItemData)=>{
   const snap=item.product_snapshot||{};const currency=String(item.price_basis).endsWith("CNY")?"CNY":"USD";
   const specs=snap.specifications&&typeof snap.specifications==="object"?Object.entries(snap.specifications).slice(0,8).map(([k,v])=>esc(k)+": "+esc(v)).join(" · "):"";
   return `<tr><td style="padding:10px;border-bottom:1px solid #e2e8f0">${item.image_url?`<img src="${esc(item.image_url)}" width="100" style="width:100px;height:72px;object-fit:contain;background:#f8fafc">`:"—"}</td><td style="padding:10px;border-bottom:1px solid #e2e8f0"><b>${esc(item.model_code||item.product_name)}</b><br>${esc(item.product_name)}<br><small style="color:#64748b">${specs}</small></td><td style="padding:10px;text-align:right;border-bottom:1px solid #e2e8f0">${esc(item.price_basis)}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #e2e8f0">${esc(item.quantity)}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #e2e8f0">${money(item.unit_price,currency)}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #e2e8f0">${money(item.line_total??Number(item.quantity)*Number(item.unit_price),currency)}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #e2e8f0">${esc(snap.min_order_quantity||"—")}</td><td style="padding:10px;text-align:right;border-bottom:1px solid #e2e8f0">${esc(item.packing_quantity||"—")}</td></tr>`;
  }).join("");
  const seller=quote.seller_snapshot||{};
  const terms=[["Price term / Incoterm",quote.incoterm],["Loading port",quote.loading_port],["Destination port",quote.destination_port],["Payment terms",quote.payment_terms],["Valid until",quote.valid_until],["Delivery terms",quote.delivery_terms],["Packaging",quote.packaging_terms],["Warranty",quote.warranty_terms]].filter(([,v])=>v);
  const subject="YOUJIU Quotation "+quote.quote_no+" | "+String(buyer.company_name||"Business Enquiry");
  const html=`<div style="font-family:Arial,sans-serif;color:#0f172a;max-width:900px;margin:auto;border:1px solid #e2e8f0"><header style="background:#07111f;color:white;padding:28px;border-bottom:5px solid #a3e635"><div style="color:#a3e635;font-size:11px;letter-spacing:3px">YOUJIU · INTERNATIONAL MOBILITY</div><h1 style="margin:12px 0 4px">QUOTATION</h1><div>Quotation No.: <b>${esc(quote.quote_no)}</b> · Date: ${esc(String(quote.created_at).slice(0,10))}</div></header><main style="padding:26px"><div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:22px"><div style="flex:1;min-width:220px"><b>SELLER</b><p>${esc(seller.company_name||"YOUJIU")}<br>${esc(seller.address)}<br>${esc(seller.telephone)} · ${esc(seller.email)}<br>${esc(seller.website||"https://www.almcp.com")}</p></div><div style="flex:1;min-width:220px"><b>BUYER</b><p>${esc(buyer.company_name||buyer.contact_name)}<br>${esc(buyer.contact_name)}<br>${esc(buyer.country)} · ${esc(buyer.city)}<br>${esc(recipient)}</p></div></div><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#eaf0f5;text-align:left"><th style="padding:10px">IMAGE</th><th style="padding:10px">MODEL / SPECIFICATIONS</th><th style="padding:10px">BASIS</th><th style="padding:10px">QTY</th><th style="padding:10px">UNIT PRICE</th><th style="padding:10px">LINE TOTAL</th><th style="padding:10px">MOQ</th><th style="padding:10px">40HQ</th></tr></thead><tbody>${rows}</tbody></table><div style="text-align:right;font-weight:bold;line-height:1.8;margin:20px 0">TOTAL USD: ${money(quote.total_usd,"USD")}<br>TOTAL CNY: ${money(quote.total_cny,"CNY")}</div><div style="background:#f8fafc;border-left:3px solid #a3e635;padding:14px 18px;font-size:12px;line-height:1.8"><b>COMMERCIAL TERMS</b>${terms.map(([k,v])=>`<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join("")}</div>${seller.bank_name||seller.beneficiary||seller.account_number?`<div style="margin-top:18px;font-size:12px;line-height:1.8"><b>PAYMENT BENEFICIARY</b><div>Bank: ${esc(seller.bank_name)}</div><div>Bank address: ${esc(seller.bank_address)}</div><div>Beneficiary: ${esc(seller.beneficiary)}</div><div>Account: ${esc(seller.account_number)}</div><div>SWIFT: ${esc(seller.swift_code)}</div></div>`:""}<p style="margin-top:24px;font-size:12px">Please reply to this email if you would like to adjust the configuration or quantities.</p></main><footer style="background:#07111f;color:#94a3b8;padding:16px 28px;font-size:11px">YOUJIU · www.almcp.com</footer></div>`;
  const text=[`Quotation ${quote.quote_no}`,`Buyer: ${buyer.company_name||buyer.contact_name}`,...items.map((item:QuoteItemData)=>`${item.model_code||item.product_name} | ${item.price_basis} | Qty ${item.quantity} | Unit ${item.unit_price} | Line total ${item.line_total??Number(item.quantity)*Number(item.unit_price)} | MOQ ${item.product_snapshot?.min_order_quantity||"—"} | 40HQ ${item.packing_quantity||"—"}`),`Total USD: ${money(quote.total_usd,"USD")}`,`Total CNY: ${money(quote.total_cny,"CNY")}`,...terms.map(([k,v])=>`${k}: ${v}`),`Bank: ${seller.bank_name||""}`,`Bank address: ${seller.bank_address||""}`,`Beneficiary: ${seller.beneficiary||""}`,`Account: ${seller.account_number||""}`,`SWIFT: ${seller.swift_code||""}`].join("\n");
  const mail=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+resendKey,"Content-Type":"application/json","Idempotency-Key":"youjiu-quote-"+quoteId},body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL||"YOUJIU <onboarding@resend.dev>",to:[recipient],reply_to:seller.email||process.env.INQUIRY_TO_EMAIL||"alidjie@gmail.com",subject,html,text})});
  const mailData=await mail.json().catch(()=>({}));
  const logResponse=await fetch(url+"/rest/v1/crm_quote_email_logs",{method:"POST",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({quote_id:quoteId,customer_id:quote.customer_id,logged_by:user.id,recipient,subject,body:text,method:"resend",sent_at:new Date().toISOString(),provider_message_id:mail.ok?mailData.id||null:null,metadata:{provider_accepted:mail.ok,source:"crm_quote",error:mail.ok?null:mailData.message||"Resend failed"}})});
  if(!mail.ok)return reply({error:"Email sending failed. The quotation remains a draft.",detail:mailData.message||"Resend rejected the email.",auditWarning:!logResponse.ok?"The failed attempt could not be written to the CRM email log.":null},502);
  const update=await fetch(url+"/rest/v1/crm_quotes?id=eq."+encodeURIComponent(quoteId),{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({status:"sent",sent_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
  const updatedRows=update.ok?await update.json().catch(()=>[]):[];
  const warnings:string[]=[];
  if(!logResponse.ok)warnings.push("Email was accepted by the provider, but the CRM email log could not be saved.");
  if(!update.ok||!updatedRows.length)warnings.push("Email was accepted by the provider, but the quotation status could not be confirmed. Do not resend; refresh and check the quotation record.");
  return reply({success:true,quoteNo:quote.quote_no,recipient,messageId:mailData.id||null,warning:warnings.length?warnings.join(" "):null},200);
 }catch(error){console.error("CRM quotation email failed:",error);return reply({error:error instanceof Error?error.message:"Unable to send quotation."},500);}
}
