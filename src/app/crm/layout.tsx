import "../globals.css";

export const metadata = { robots: { index: false, follow: false } };

export default function CRMRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
