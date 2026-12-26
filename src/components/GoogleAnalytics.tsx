"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const GA_MEASUREMENT_ID = "G-PXBWG4P02T";

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
  }
}

export default function GoogleAnalytics() {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ready || !pathname) return;
    // Keep internal CRM/admin traffic out of public website acquisition reports.
    if (/^\\/(crm|admin)(\\/|$)/i.test(pathname)) return;

    window.gtag("event", "page_view", {
      page_path: pathname + window.location.search,
      page_title: document.title,
      page_location: window.location.href,
    });
  }, [pathname, ready]);

  return (
    <>
      <Script id="youjiu-ga4-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
          function gtag(){window.dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}', { send_page_view: false });`}
      </Script>
      <Script
        id="youjiu-ga4-src"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        // Load analytics only after the browser's initial work has settled.
        // The inline initializer queues config/page_view calls until gtag.js arrives.
        strategy="lazyOnload"
        onLoad={() => setReady(true)}
      />
    </>
  );
}
