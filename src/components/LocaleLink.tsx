"use client";
import NextLink, { type LinkProps } from "next/link";
import { usePathname } from "next/navigation";
import type { AnchorHTMLAttributes } from "react";

type Props = LinkProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps>;
const localePattern = /^\/(fr|de|es|ar|ru|pt)(?=\/|$)/i;

export default function LocaleLink({ href, ...props }: Props) {
  const pathname = usePathname() || "/";
  const locale = pathname.match(localePattern)?.[1];
  let localizedHref = href;
  if (locale && typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !localePattern.test(href)) {
    localizedHref = href === "/" ? "/" + locale : "/" + locale + href;
  }
  return <NextLink href={localizedHref} {...props} />;
}