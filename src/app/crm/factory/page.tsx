import CRMIndependentRoot from "../../../components/crm/CRMIndependentRoot";
import Page from "../../../components/crm/factory/FactoryProductionPage";
export const metadata = { robots: { index: false, follow: false } };
export default function FactoryWorkspaceRoute() { return <CRMIndependentRoot><Page /></CRMIndependentRoot>; }
