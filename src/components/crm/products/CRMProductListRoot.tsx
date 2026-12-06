"use client";

import { CRMAuthProvider } from "../auth/CRMAuthProvider";
import ProductListPage from "./ProductListPage";

export default function CRMProductListRoot() {
  return <CRMAuthProvider><ProductListPage /></CRMAuthProvider>;
}
