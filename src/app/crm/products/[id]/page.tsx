import CRMProductDetailRoot from "../../../../components/crm/products/CRMProductDetailRoot";

export const metadata = { robots: { index: false, follow: false } };

export default async function CRMProductDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CRMProductDetailRoot productId={id}/>;
}
