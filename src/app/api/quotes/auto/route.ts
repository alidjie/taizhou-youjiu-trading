import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char)
);

type CustomerInput = {
  contact_name: string; company_name?: string; email: string; country: string;
  city?: string; phone?: string; whatsapp?: string;
};
type ItemInput = { product_id: string; price_basis: "SKD_USD"|"CKD_USD"|"SKD_CNY"|"CKD_CNY"; quantity: number };

export async function POST(request: NextRequest) {
  let quoteId = "";
  let recipient = "";
  let subject = "";
  const serviceUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const resendKey = process.env.RESEND_API_KEY;

  if (!serviceUrl || !serviceKey || !anonKey) {
    return json({ success: false, error: "Quotation service is not fully configured. Please submit a normal enquiry instead." }, 503);
  }

  try {
    const body = await request.json();
    if (String(body.website || "").trim()) return json({ success: true, ignored: true });
    const customer = body.customer as CustomerInput;
    const items = body.items as ItemInput[];
    if (!customer || !Array.isArray(items) || items.length < 1 || items.length > 20) {
      return json({ success: false, error: "Please provide customer details and select 1–20 products." }, 400);
    }
    const email = String(customer.email || "").trim().toLowerCase();
    const contactName = String(customer.contact_name || "").trim();
    const country = String(customer.country || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || contactName.length < 2 || country.length < 2) {
      return json({ success: false, error: "A valid business email, contact name and country are required." }, 400);
    }
    for (const item of items) {
      if (!item.product_id || !["SKD_USD","CKD_USD","SKD_CNY","CKD_CNY"].includes(item.price_basis) ||
          !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 || Number(item.quantity) > 100000) {
        return json({ success: false, error: "One or more product selections are invalid." }, 400);
      }
    }
    if (!resendKey) {
      return json({ success: false, error: "Automatic quotation email is temporarily unavailable. Please contact our sales team." }, 503);
    }

    const rpcResponse = await fetch(`${serviceUrl}/rest/v1/rpc/crm_create_public_quote`, {
      method: "POST",
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_customer: {
          contact_name: contactName,
          company_name: String(customer.company_name || "").slice(0, 200),
          email,
          country,
          city: String(customer.city || "").slice(0, 100),
          phone: String(customer.phone || "").slice(0, 100),
          whatsapp: String(customer.whatsapp || "").slice(0, 100)
        },
        p_items: items
      }),
      cache: "no-store"
    });
    const quoteResult = await rpcResponse.json().catch(() => null);
    if (!rpcResponse.ok || !quoteResult?.id) {
      const detail = quoteResult?.message || quoteResult?.details || quoteResult?.hint || "Unable to generate a quotation for the selected products.";
      const status = /approved public quotation price|minimum order quantity/i.test(detail) ? 409 : 400;
      return json({ success: false, error: detail }, status);
    }

    quoteId = String(quoteResult.id);
    recipient = String(quoteResult.recipient || email);
    const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    const [quoteRes, itemsRes] = await Promise.all([
      fetch(`${serviceUrl}/rest/v1/crm_quotes?select=*&id=eq.${encodeURIComponent(quoteId)}&limit=1`, { headers, cache: "no-store" }),
      fetch(`${serviceUrl}/rest/v1/crm_quote_items?select=*&quote_id=eq.${encodeURIComponent(quoteId)}&order=line_no.asc`, { headers, cache: "no-store" })
    ]);
    if (!quoteRes.ok || !itemsRes.ok) throw new Error("The quotation was created, but its document details could not be loaded.");
    const quoteRows = await quoteRes.json();
    const quoteItems = await itemsRes.json();
    const quote = quoteRows[0];
    if (!quote || !quoteItems.length) throw new Error("The quotation record is incomplete.");

    subject = `YOUJIU Quotation ${quote.quote_no} | ${String(quote.buyer_snapshot?.company_name || "Business Enquiry")}`;
    const money = (amount: unknown, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(amount || 0));
    const rows = quoteItems.map((item: any) => {
      const snapshot = item.product_snapshot || {};
      const specs = snapshot.specifications && typeof snapshot.specifications === "object"
        ? Object.entries(snapshot.specifications).slice(0, 8).map(([key, value]) => `${escapeHtml(key)}: ${escapeHtml(value)}`).join(" · ")
        : "";
      const currency = String(snapshot.currency || (String(item.price_basis).endsWith("CNY") ? "CNY" : "USD"));
      return `<tr>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0;width:110px">${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.model_code || item.product_name)}" width="96" style="display:block;width:96px;height:72px;object-fit:contain;background:#f8fafc;border-radius:6px">` : "—"}</td>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0"><strong>${escapeHtml(item.model_code || item.product_name)}</strong><br>${escapeHtml(item.product_name)}<br><span style="color:#64748b;font-size:12px">${specs}</span></td>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">${escapeHtml(item.price_basis)}</td>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right">${escapeHtml(item.quantity)}</td>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">${money(item.unit_price,currency)}</td>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right">${escapeHtml(snapshot.min_order_quantity || 1)}</td>
        <td style="padding:12px;border-bottom:1px solid #e2e8f0;text-align:right">${escapeHtml(item.packing_quantity || "—")}</td>
      </tr>`;
    }).join("");
    const seller = quote.seller_snapshot || {};
    const buyer = quote.buyer_snapshot || {};
    const terms = [
      ["Price term / Incoterm", quote.incoterm],
      ["Payment terms", quote.payment_terms],
      ["Quotation valid until", quote.valid_until],
      ["Delivery terms", quote.delivery_terms]
    ].filter(([, value]) => value);
    const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
      <div style="max-width:900px;margin:24px auto;background:#fff;border:1px solid #e2e8f0">
       <div style="background:#07111f;color:#fff;padding:28px 32px;border-bottom:5px solid #a3e635">
        <div style="font-size:12px;letter-spacing:3px;color:#a3e635;font-weight:bold">YOUJIU · INTERNATIONAL MOBILITY</div>
        <div style="display:flex;justify-content:space-between;gap:20px;align-items:end"><h1 style="margin:12px 0 0;font-size:28px">QUOTATION</h1><div style="text-align:right;font-size:12px;line-height:1.8">No. <strong>${escapeHtml(quote.quote_no)}</strong><br>Date: ${escapeHtml(String(quote.created_at).slice(0,10))}</div></div>
       </div>
       <div style="padding:26px 32px">
        <div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:22px">
         <div style="flex:1;min-width:230px"><div style="font-size:10px;letter-spacing:1px;color:#64748b;font-weight:bold">SELLER</div><strong>${escapeHtml(seller.company_name || "YOUJIU")}</strong><div>${escapeHtml(seller.address || "")}</div><div>${escapeHtml(seller.telephone || "")} · ${escapeHtml(seller.email || "")}</div><div>${escapeHtml(seller.website || "https://www.almcp.com")}</div></div>
         <div style="flex:1;min-width:230px"><div style="font-size:10px;letter-spacing:1px;color:#64748b;font-weight:bold">BUYER</div><strong>${escapeHtml(buyer.company_name || buyer.contact_name)}</strong><div>${escapeHtml(buyer.contact_name)}</div><div>${escapeHtml(buyer.country)} · ${escapeHtml(buyer.city || "")}</div><div>${escapeHtml(recipient)}</div></div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#eaf0f5;text-align:left"><th style="padding:10px">IMAGE</th><th style="padding:10px">MODEL / SPECIFICATIONS</th><th style="padding:10px;text-align:right">BASIS</th><th style="padding:10px;text-align:right">QTY</th><th style="padding:10px;text-align:right">UNIT PRICE</th><th style="padding:10px;text-align:right">MOQ</th><th style="padding:10px;text-align:right">40HQ QTY</th></tr></thead><tbody>${rows}</tbody></table>
        <div style="margin:20px 0;text-align:right;line-height:1.8;font-weight:bold">TOTAL USD: ${money(quote.total_usd,"USD")}<br>TOTAL CNY: ${money(quote.total_cny,"CNY")}</div>
        <div style="background:#f8fafc;border-left:3px solid #a3e635;padding:14px 18px;font-size:12px;line-height:1.8"><strong>COMMERCIAL TERMS</strong>${terms.map(([k,v])=>`<div><b>${escapeHtml(k)}:</b> ${escapeHtml(v)}</div>`).join("")}</div>
        <p style="font-size:12px;color:#475569;margin-top:24px">Thank you for your interest in YOUJIU. Please reply to this email if you would like to adjust the configuration or quantities.</p>
       </div>
       <div style="background:#07111f;color:#94a3b8;padding:16px 32px;font-size:11px">YOUJIU · <a href="https://www.almcp.com" style="color:#a3e635">www.almcp.com</a> · This quotation is subject to the commercial terms stated above.</div>
      </div></body></html>`;
    const textBody = [
      `QUOTATION ${quote.quote_no}`,
      `Buyer: ${buyer.company_name || buyer.contact_name}`,
      ...quoteItems.map((item: any) => `${item.model_code || item.product_name} | ${item.price_basis} | Qty ${item.quantity} | ${item.unit_price} | MOQ ${item.product_snapshot?.min_order_quantity || 1} | 40HQ ${item.packing_quantity || "—"}`),
      `Total USD: ${money(quote.total_usd,"USD")}`,
      `Total CNY: ${money(quote.total_cny,"CNY")}`,
      ...terms.map(([k,v]) => `${k}: ${v}`)
    ].join("\n");
    const from = process.env.RESEND_FROM_EMAIL || "YOUJIU <onboarding@resend.dev>";
    const mailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [recipient], reply_to: seller.email || process.env.INQUIRY_TO_EMAIL || "alidjie@gmail.com", subject, html, text: textBody })
    });
    const mailData = await mailResponse.json().catch(() => ({}));
    if (!mailResponse.ok) {
      await fetch(`${serviceUrl}/rest/v1/rpc/crm_record_public_quote_email`, {
        method: "POST", headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_quote_id: quoteId, p_recipient: recipient, p_subject: subject, p_message_id: null, p_success: false, p_error: String(mailData.message || "Resend rejected the message").slice(0,500) })
      });
      return json({ success: false, quoteNo: quote.quote_no, error: "The quotation was saved in CRM, but the email could not be sent. Sales follow-up is required." }, 502);
    }
    await fetch(`${serviceUrl}/rest/v1/rpc/crm_record_public_quote_email`, {
      method: "POST", headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_quote_id: quoteId, p_recipient: recipient, p_subject: subject, p_message_id: mailData.id || null, p_success: true, p_error: null })
    });
    return json({ success: true, quoteNo: quote.quote_no, emailSent: true, message: "Your quotation has been emailed." }, 201);
  } catch (error) {
    console.error("Website auto quotation failed:", error);
    return json({ success: false, quoteNo: null, error: error instanceof Error ? error.message : "Unable to process quotation request." }, 500);
  }
}
