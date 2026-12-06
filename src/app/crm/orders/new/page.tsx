import CRMIndependentRoot from "../../../../components/crm/CRMIndependentRoot";
import Page from "../../../../components/crm/orders/OrdersPage";
export const metadata = { robots: { index: false, follow: false } };
export default function NewOrderPage() { return <CRMIndependentRoot><Page /></CRMIndependentRoot>; }
