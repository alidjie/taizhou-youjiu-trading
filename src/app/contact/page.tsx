import Header from "../../components/Header";
import Footer from "../../components/Footer";
import Link from "next/link";
import { companyInfo } from "../../data/company";
import { getCmsBlock } from "../../lib/cms";
import { applyTranslation, getLocale } from "../../lib/i18n";
import { publicCopy } from "../../lib/public-copy";
import { contactStaticCopy } from "../../lib/contact-copy";

export const dynamic = "force-dynamic";
export default async function Contact() {
  const locale = await getLocale();
  const t = publicCopy(locale);
  const [heroBlock, introBlock] = await Promise.all([getCmsBlock("contact.hero"), getCmsBlock("contact.intro")]);
  const [heroContent, introContent, uiCopy, publicUi] = await Promise.all([
    applyTranslation(locale, "site_content", "contact.hero", heroBlock?.content || {}),
    applyTranslation(locale, "site_content", "contact.intro", introBlock?.content || {}),
    applyTranslation(locale, "site_content", "contact.static.ui", contactStaticCopy),
    applyTranslation(locale, "site_content", "global.public.copy", publicCopy("en"))
  ]);
  const localizedPublicCopy = { ...t, ...publicUi };
  const hero = { eyebrow: localizedPublicCopy.contactTitle, headline: localizedPublicCopy.contactHeadline, body: localizedPublicCopy.contactBody, ...heroContent };
  const intro = { eyebrow: localizedPublicCopy.contactSales.toUpperCase(), headline: localizedPublicCopy.contactSales, body: localizedPublicCopy.contactDescription, primary_label: localizedPublicCopy.openInquiry, primary_href: "/inquiry", secondary_headline: localizedPublicCopy.sendRequirements, secondary_body: localizedPublicCopy.inquiryGuidance, ...introContent };
  return <><Header/><main>
    <section className="bg-[#101923] text-white py-20"><div className="container"><div className="eyebrow !text-[#b8ed36] mb-4">{hero.eyebrow}</div><h1 className="text-5xl font-black whitespace-pre-line">{hero.headline}</h1><p className="text-slate-400 mt-5 whitespace-pre-line">{hero.body}</p></div></section>
    <section className="container py-20 grid md:grid-cols-2 gap-12">
      <div><h2 className="text-3xl font-black">{intro.headline}</h2><div className="eyebrow mt-5">{intro.eyebrow}</div><p className="text-slate-500 leading-7 mt-4 whitespace-pre-line">{intro.body}</p><div className="mt-8 border-t border-slate-200 py-5"><div className="eyebrow">{uiCopy.emailLabel}</div><a href={`mailto:${companyInfo.email}`} className="text-xl font-bold mt-2 block">{companyInfo.email}</a></div><div className="border-t border-slate-200 py-5"><div className="eyebrow">{uiCopy.locationLabel}</div><p className="mt-2 font-semibold">{companyInfo.address}</p></div></div>
      <div className="bg-[#eef1f1] p-8"><div className="eyebrow mb-4">{uiCopy.helpEyebrow}</div><h3 className="text-2xl font-black">{intro.secondary_headline}</h3><p className="text-sm text-slate-500 leading-6 mt-4 whitespace-pre-line">{intro.secondary_body}</p><Link href={intro.primary_href || "/inquiry"} className="btn-primary mt-8">{intro.primary_label || "Open Inquiry Form"} ↗</Link><div className="text-xs text-slate-400 mt-6">{uiCopy.socialNote}</div></div>
    </section>
  </main><Footer/></>;
}
