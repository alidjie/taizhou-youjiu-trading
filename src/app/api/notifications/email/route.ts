import { NextResponse } from "next/server";

// This legacy endpoint only logged a simulated email and returned a fabricated message ID.
// It must not report delivery success. Real CRM communication is handled by the authenticated
// server-side permission gateway and provider-specific adapters after they pass release checks.
export async function POST() {
  return NextResponse.json({
    success: false,
    error: "This legacy email endpoint is disabled. No email was sent. Use the authenticated CRM messaging workflow."
  }, { status: 410 });
}
