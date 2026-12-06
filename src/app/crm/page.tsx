import type { Metadata } from "next";
import CRMApp from "../../components/crm/CRMApp";
import { CRMAuthProvider } from "../../components/crm/auth/CRMAuthProvider";

export const metadata: Metadata = {
  title: "YOUJIU Trade CRM",
  description: "Internal trade quotation, customer and order management workspace.",
  robots: { index: false, follow: false },
};

export default function CRMPage() {
  return <CRMAuthProvider><CRMApp /></CRMAuthProvider>;
}
