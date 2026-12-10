"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const options = [["en","EN"],["zh","简体中文"],["fr","FR"],["de","DE"],["es","ES"],["ar","AR"],["ru","RU"],["pt","PT"]];
const localeRegex = /^\/(en|zh|fr|de|es|ar|ru|pt)(?=\/|$)/i;

export default function LanguageSwitcher() {
  const pathname = usePathname() || "/";
  const [locale, setLocale] = useState("en");

  useEffect(() => {
    const pathMatch = window.location.pathname.match(localeRegex);
    const saved = document.cookie.match(/(?:^|; )youjiu-locale=([^;]+)/)?.[1];
    setLocale(pathMatch?.[1]?.toLowerCase() || saved || "en");
  }, [pathname]);

  function changeLanguage(nextLocale: string) {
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
