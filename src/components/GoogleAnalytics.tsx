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
    if (/^\/(crm|admin)(\/|$)/i.test(pathname)) return;

    window.gtag("event", "page_view", {
      page_path: pathname + window.location.search,
      page_title: document.title,
      page_location: window.location.href,
    });
  }, [pathname, ready]);

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
        onLoad={() => {
          window.dataLayer = window.dataLayer || [];
          window.gtag = function (...args: unknown[]) {
            window.dataLayer.push(args);
          };
          window.gtag("js", new Date());
          window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
          setReady(true);
        }}
      />
    </>
  );
}
