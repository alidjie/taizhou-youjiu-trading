"use client";

import dynamic from "next/dynamic";
import { CRMAuthProvider } from "./auth/CRMAuthProvider";
import type { CRMInitialModule } from "./CRMApp";

const CRMApp = dynamic(() => import("./CRMApp"), {
  ssr: false,
  loading: () => (
    <main className="flex min-h-screen items-center justify-center bg-[#07111F] text-[#A3E635]">
      <div className="text-sm font-semibold">YOUJIU CRM 正在加载…</div>
    </main>
  ),
});

export default function CRMClientRoot({ initialModule = "dashboard" }: { initialModule?: CRMInitialModule }) {
  return <CRMAuthProvider><CRMApp initialModule={initialModule} /></CRMAuthProvider>;
}
