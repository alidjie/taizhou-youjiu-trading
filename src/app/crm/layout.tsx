import "../globals.css";
import CRMApp from "../../components/crm/CRMApp";

export const metadata = { robots: { index: false, follow: false } };

export default function CRMRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body><CRMApp />{children}</body></html>;
}
