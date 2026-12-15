"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Public website languages currently supported by the routing middleware.
// Chinese (zh) and Urdu (ur, Pakistan) are intentionally not offered.
const options = [["en","EN"],["fr","FR"],["de","DE"],["es","ES"],["ar","AR"],["ru","RU"],["pt","PT"]];
const supportedLocales = new Set(options.map(([value]) => value));
const localeRegex = /^\\/(en|fr|de|es|ar|ru|pt)(?=\\/|$)/i;

export default function LanguageSwitcher() {
  const pathname = usePathname() || "/";
  const [locale, setLocale] = useState("en");

  useEffect(() => {
    const pathMatch = window.location.pathname.match(localeRegex)?.[1]?.toLowerCase();
    const saved = document.cookie.match(/(?:^|; )youjiu-locale=([^;]+)/)?.[1]?.toLowerCase();
    const validSaved = saved && supportedLocales.has(saved) ? saved : null;

    setLocale(pathMatch || validSaved || "en");

    // Remove legacy unsupported locale preferences so they cannot leave
    // the selector displaying a language that is no longer available.
    if (saved && !supportedLocales.has(saved) && !pathMatch) {
      document.cookie = "youjiu-locale=; path=/; max-age=0; samesite=lax";
    }
  }, [pathname]);

  function changeLanguage(nextLocale: string) {
    if (!supportedLocales.has(nextLocale)) return;
    document.cookie = `youjiu-locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;

    // Use the browser-visible path, not usePathname(): Next.js may expose the
    // middleware-rewritten internal path (for example "/" instead of "/fr").
    // Build the destination on the current origin so Preview never jumps to
    // the production canonical domain through an absolute hreflang link.
    const currentPath = window.location.pathname || "/";
    const cleanPath = currentPath.replace(localeRegex, "") || "/";
    const destinationPath = nextLocale === "en"
      ? cleanPath
      : `/${nextLocale}${cleanPath === "/" ? "" : cleanPath}`;
    window.location.assign(destinationPath + window.location.search + window.location.hash);
  }

  return (
    <label className="youjiu-language-switcher" aria-label="Select website language">
      <span className="sr-only">Language</span>
      <select value={locale} onChange={event => changeLanguage(event.target.value)}>
        {options.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
}
