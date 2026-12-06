"use client";
import { CRMAuthProvider } from "../auth/CRMAuthProvider";
import ProductFormPage from "./ProductFormPage";
export default function CRMProductFormRoot({ productId }: { productId?: string }) {
  return <CRMAuthProvider><ProductFormPage productId={productId}/></CRMAuthProvider>;
}
