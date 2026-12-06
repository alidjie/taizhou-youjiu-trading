import "../globals.css";
import CRMApp from "../../components/crm/CRMApp";
import { CRMAuthProvider } from "../../components/crm/auth/CRMAuthProvider";

export const metadata = { robots: { index: false, follow: false } };

export default function CRMRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body><CRMAuthProvider><CRMApp />{children}</CRMAuthProvider></body></html>;
}
