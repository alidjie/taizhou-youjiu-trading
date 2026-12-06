"use client";
import type { ReactNode } from "react";
import { CRMAuthProvider } from "./auth/CRMAuthProvider";
export default function CRMIndependentRoot({ children }: { children: ReactNode }) { return <CRMAuthProvider>{children}</CRMAuthProvider>; }
