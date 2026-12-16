"use client";

import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
type SocialLink = { platform: "facebook" | "instagram" | "linkedin"; url: string; enabled: boolean };
const labels: Record<SocialLink["platform"], string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn" };
const marks: Record<SocialLink["platform"], string> = { facebook: "f", instagram: "◎", linkedin: "in" };

export default function SocialLinks({ variant = "footer" }: { variant?: "header" | "footer" }) {
  const [links, setLinks] = useState<SocialLink[]>([]);
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ select: "platform,url,enabled", enabled: "eq.true", url: "not.is.null", order: "platform.asc" });
    void fetch(`${API}/rest/v1/site_social_links?${query}`, { headers: { apikey: KEY }, cache: "no-store" })
      .then(response => response.ok ? response.json() : [])
      .then((rows: SocialLink[]) => { if (active && Array.isArray(rows)) setLinks(rows.filter(row => row.url && /^https:\/\//i.test(row.url))); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  if (!links.length) return null;
  return <div className={variant === "header" ? "flex items-center gap-2" : "mt-5 flex flex-wrap items-center gap-2"} aria-label="YOUJIU social media">
    {links.map(link => <a key={link.platform} href={link.url} target="_blank" rel="noopener noreferrer" aria-label={`YOUJIU on ${labels[link.platform]}`} title={labels[link.platform]}
      className={variant === "header" ? "inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-500/40 text-xs font-bold text-slate-300 transition hover:border-[#A3E635] hover:text-[#A3E635]" : "inline-flex h-9 min-w-9 items-center justify-center rounded-full border border-white/15 px-2 text-xs font-bold text-slate-300 transition hover:border-[#A3E635] hover:text-[#A3E635]"}>
      {marks[link.platform]}
    </a>)}
  </div>;
}
