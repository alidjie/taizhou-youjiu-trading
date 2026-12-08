import { NextRequest, NextResponse } from "next/server";
import {
  createInitialPassword,
  escapeHtml,
  hashPortalPassword,
  requireTrackOrderEmailConfig,
  sendTrackOrderEmail,
  serviceFetch,
  TrackOrderConfigError,
  verifyCrmActor,
} from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OrderRow = { id: string; customer_id: string; owner_id: string; commercial_invoice_no: string };
type CustomerRow = { company_name: string; contact_name: string; email: string | null };
type CredentialRow = { order_id: string; password_changed_at: string | null };

export async function POST(request: NextRequest) {
  try {
    requireTrackOrderEmailConfig();
    const actor = await verifyCrmActor(request);
    const body = await request.json() as { orderId?: string };
    if (!body.orderId || !/^[0-9a-f-]{36}$/i.test(body.orderId)) {
      return NextResponse.json({ success: false, error: "Invalid order." }, { status: 400 });
    }

    const orders = await serviceFetch<OrderRow[]>(
      `crm_orders?select=id,customer_id,owner_id,commercial_invoice_no&id=eq.${encodeURIComponent(body.orderId)}&limit=1`,
    );
    const order = orders[0];
    if (!order || (actor.role !== "admin" && order.owner_id !== actor.user_id)) {
      return NextResponse.json({ success: false, error: "Order not found or access denied." }, { status: 404 });
    }

    const customers = await serviceFetch<CustomerRow[]>(
      `crm_customers?select=company_name,contact_name,email&id=eq.${encodeURIComponent(order.customer_id)}&limit=1`,
    );
    const customer = customers[0];
    if (!customer?.email || !customer.email.includes("@")) {
      return NextResponse.json({ success: false, error: "Please add the customer's work email in CRM first." }, { status: 400 });
    }

    const existing = await serviceFetch<CredentialRow[]>(
      `crm_order_portal_credentials?select=order_id,password_changed_at&order_id=eq.${encodeURIComponent(order.id)}&limit=1`,
    );
    if (existing[0]?.password_changed_at) {
      return NextResponse.json({ success: false, error: "The customer has already changed this password. Use the password reset workflow instead." }, { status: 409 });
    }

    const password = createInitialPassword();
    const passwordHash = hashPortalPassword(password);
    await serviceFetch(
      "crm_order_portal_credentials?on_conflict=order_id",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          order_id: order.id,
          password_hash: passwordHash,
          failed_attempts: 0,
          locked_until: null,
          password_changed_at: null,
          initial_password_sent_at: null,
          updated_at: new Date().toISOString(),
        }),
      },
    );

    const invoiceNo = escapeHtml(order.commercial_invoice_no);
    const customerName = escapeHtml(customer.contact_name || customer.company_name);
    const passwordText = escapeHtml(password);
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6">
        <h2 style="color:#07111F">Your YOUJIU Track Order Access</h2>
        <p>Dear ${customerName},</p>
        <p>Your order tracking account is ready. Use the credentials below to view your order progress, payment status and shipping updates.</p>
        <div style="background:#f3f6f8;padding:20px;border-radius:8px">
          <p><strong>Commercial Invoice No.:</strong> ${invoiceNo}</p>
          <p><strong>Initial Password:</strong> ${passwordText}</p>
        </div>
        <p><a href="${process.env.NEXT_PUBLIC_SITE_URL || "https://www.almcp.com"}/about" style="display:inline-block;background:#A3E635;color:#07111F;padding:12px 20px;text-decoration:none;font-weight:bold;border-radius:6px">Track Your Order</a></p>
        <p>For security, please sign in and change your password after your first login. Do not share these credentials with others.</p>
        <p>Best regards,<br/>YOUJIU Team</p>
      </div>`;

    const messageId = await sendTrackOrderEmail(customer.email, "YOUJIU Order Tracking – Your Login Details", html);
    const sentAt = new Date().toISOString();
    await serviceFetch(
      `crm_order_portal_credentials?order_id=eq.${encodeURIComponent(order.id)}`,
      { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ initial_password_sent_at: sentAt, updated_at: sentAt }) },
    );
    await serviceFetch("crm_order_security_events", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        order_id: order.id,
        event_type: "initial_password_issued",
        actor_type: "system",
        details: { issued_by: actor.user_id, email_message_id: messageId, recipient_masked: customer.email.replace(/^(.).+(@.*)$/, "$1***$2") },
      }),
    });

    return NextResponse.json({ success: true, message: "Track Order login details sent to the customer's registered work email." });
  } catch (error) {
    if (error instanceof TrackOrderConfigError) {
      return NextResponse.json({ success: false, error: "Track Order service is not configured." }, { status: 503 });
    }
    const message = error instanceof Error ? error.message : "Unable to issue Track Order access.";
    const status = message === "Unauthorized" ? 401 : message === "Forbidden" ? 403 : 500;
    console.error("Track Order provisioning failed:", message);
    return NextResponse.json({ success: false, error: status === 500 ? "Unable to issue Track Order access. Check server configuration and logs." : message }, { status });
  }
}
