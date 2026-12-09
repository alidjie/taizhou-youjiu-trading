import { NextRequest, NextResponse } from "next/server";
import {
  requireTrackOrderEmailConfig,
  sendTrackOrderEmail,
  TrackOrderConfigError,
  verifyCrmActor,
} from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Restricted to active CRM administrators and one pre-approved mailbox.
const TEST_RECIPIENT = "alidjie@gmail.com";
const SITE_URL = "https://www.almcp.com";

export async function POST(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") {
      return NextResponse.json({ success: false, error: "Administrator access is required." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({})) as { confirm?: string };
    if (body.confirm !== "SEND_TEST_EMAIL") {
      return NextResponse.json({ success: false, error: "Explicit confirmation is required." }, { status: 400 });
    }

    requireTrackOrderEmailConfig();
    const from = process.env.RESEND_FROM_EMAIL || "";
    const sentAt = new Date().toISOString();
    const safeFrom = from.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background:#07111F;font-family:Arial,sans-serif;color:#e5e7eb">
    <main style="max-width:600px;margin:0 auto;padding:32px;background:#0f1b2d;border:1px solid #26364b;border-radius:12px">
      <div style="color:#A3E635;font-size:13px;font-weight:700;letter-spacing:2px">YOUJIU · EMAIL SYSTEM TEST</div>
      <h1 style="font-size:24px;color:#ffffff;margin:20px 0 12px">Email delivery test successful</h1>
      <p style="line-height:1.7">This is a test message from the YOUJIU website email system. It confirms that the application submitted a message to Resend using the configured sender.</p>
      <p style="line-height:1.7"><strong>Test recipient:</strong> ${TEST_RECIPIENT}<br/>
      <strong>Submitted at (UTC):</strong> ${sentAt}<br/>
      <strong>Configured sender:</strong> ${safeFrom}</p>
      <p style="line-height:1.7">The button below opens the Track Order page. This is a navigation check, not a password-reset link and does not reset any customer password.</p>
      <p style="margin:28px 0"><a href="${SITE_URL}/about" style="display:inline-block;padding:12px 20px;background:#A3E635;color:#07111F;text-decoration:none;font-weight:700;border-radius:6px">Open Track Order</a></p>
      <p style="font-size:12px;color:#9ca3af;line-height:1.6">No order, customer record, password, or reset token was created by this test.</p>
      <p style="margin-top:24px">YOUJIU Team</p>
    </main>
  </body>
</html>`;

    const messageId = await sendTrackOrderEmail(
      TEST_RECIPIENT,
      "YOUJIU – Email Delivery Test",
      html,
    );

    return NextResponse.json({
      success: true,
      recipient: TEST_RECIPIENT,
      from,
      messageId,
      submittedAt: sentAt,
      note: "Resend accepted the test email. Inbox delivery and sender display must still be checked in the recipient mailbox.",
    });
  } catch (error) {
    const status = error instanceof TrackOrderConfigError
      ? 503
      : error instanceof Error && error.message === "Unauthorized"
        ? 401
        : error instanceof Error && error.message === "Forbidden"
          ? 403
          : 500;
    console.error("YOUJIU email test failed:", error);
    return NextResponse.json({
      success: false,
      error: status === 503
        ? "Email service configuration is incomplete."
        : status === 401
          ? "Sign in to CRM and try again."
          : status === 403
            ? "Administrator access is required."
            : "Unable to submit the test email.",
    }, { status });
  }
}
