"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
const options = [["en","EN"],["zh","简体中文"],["fr","FR"],["de","DE"],["es","ES"],["ar","AR"],["ru","RU"],["pt","PT"]];
const localeRegex = new RegExp("^/(en|zh|fr|de|es|ar|ru|pt)(?=/|$)");
export default function LanguageSwitcher() {
  const pathname = usePathname() || "/";
  const [locale, setLocale] = useState("en");
  useEffect(() => {
    const match = pathname.match(localeRegex);
    const saved = document.cookie.match(/(?:^|; )youjiu-locale=([^;]+)/)?.[1];
    setLocale(match?.[1]?.toLowerCase() || saved || "en");
  }, [pathname]);
  function changeLanguage(nextLocale: string) {
    document.cookie = `youjiu-locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
    const alternate = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${nextLocale}"]`);
    if (alternate?.href) {
      const target = new URL(alternate.href);
      target.search = window.location.search;
      target.hash = window.location.hash;
      window.location.assign(target.toString());
      return;
    }
    const clean = pathname.replace(localeRegex, "") || "/";
    const destination = nextLocale === "en" ? clean : `/${nextLocale}${clean === "/" ? "" : clean}`;
    window.location.assign(destination + window.location.search + window.location.hash);
  }
  return <label className="youjiu-language-switcher" aria-label="Select website language"><span className="sr-only">Language</span><select value={locale} onChange={event => changeLanguage(event.target.value)}>{options.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>;
}
