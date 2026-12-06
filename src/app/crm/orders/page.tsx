import CRMClientRoot from "../../../components/crm/CRMClientRoot";

export const metadata = { robots: { index: false, follow: false } };

export default function CRMOrdersPage() {
  return <CRMClientRoot initialModule="orders" />;
}
