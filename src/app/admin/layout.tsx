import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
