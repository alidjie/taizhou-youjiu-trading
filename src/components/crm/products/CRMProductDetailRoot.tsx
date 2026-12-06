"use client";
import { CRMAuthProvider } from "../auth/CRMAuthProvider";
import ProductDetailPage from "./ProductDetailPage";
export default function CRMProductDetailRoot({ productId }: { productId: string }) {
  return <CRMAuthProvider><ProductDetailPage productId={productId}/></CRMAuthProvider>;
}
