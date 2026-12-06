"use client";

import dynamic from "next/dynamic";
import { CRMAuthProvider } from "../../components/crm/auth/CRMAuthProvider";

// CRMApp consumes the auth context and accesses browser-only session APIs.
// Keep it behind a client-only boundary so it is never pre-rendered on the server.
const CRMApp = dynamic(() => import("../../components/crm/CRMApp"), {
  ssr: false,
  loading: () => (
    <main className="flex min-h-screen items-center justify-center bg-[#07111F] text-[#A3E635]">
      <div className="text-sm font-semibold">YOUJIU CRM 正在加载…</div>
    </main>
  ),
});

export default function CRMClientRoot() {
  return (
    <CRMAuthProvider>
      <CRMApp />
    </CRMAuthProvider>
  );
}
