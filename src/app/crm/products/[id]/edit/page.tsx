import CRMProductFormRoot from "../../../../../components/crm/products/CRMProductFormRoot";

export const metadata = { robots: { index: false, follow: false } };

export default async function CRMEditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CRMProductFormRoot productId={id}/>;
}
