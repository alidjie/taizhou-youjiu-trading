import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "../../../components/Header";
import Footer from "../../../components/Footer";
import { getPublishedFAQ } from "../../../lib/cms";
import { getLocale, SUPPORTED_LOCALES } from "../../../lib/i18n";

const siteUrl = "https://www.almcp.com";
type Props = { params: Promise<{ slug: string }> };

  return value.replace(/!\[([^\]]*)\]\(https?:\/\/[^\s)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return value.replace(/!\\[([^\\]]*)\\]\\(https?:\\/\\/[^\\s)]+\\)/g, "$1").replace(/\\s+/g, " ").trim();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getLocale();
  const item = await getPublishedFAQ(slug, locale);
  const fallback = !item && locale !== "en" ? await getPublishedFAQ(slug, "en") : null;
  const content = item || fallback;
  if (!content) return { title: "FAQ not found", robots: { index:false, follow:false } };
  const isFallback = !item;
  const description = plainText(content.answer).slice(0,155);
  const title = `${content.question} | YOUJIU Buyer FAQ`;
  const canonicalPath = isFallback || locale === "en" ? `/faq/${content.slug}` : `/${locale}/faq/${content.slug}`;
  const languages: Record<string,string> = { en:`${siteUrl}/faq/${content.slug}` };
  const translations = await Promise.all(SUPPORTED_LOCALES.filter(code=>code!=="en").map(async code=>({code,item:await getPublishedFAQ(content.slug,code)})));
  for (const translation of translations) if (translation.item) languages[translation.code] = `${siteUrl}/${translation.code}/faq/${translation.item.slug}`;
  return {
    title,
    description,
    alternates:{canonical:`${siteUrl}${canonicalPath}`,languages},
    openGraph:{type:"article",url:`${siteUrl}${canonicalPath}`,title,description,siteName:"YOUJIU"},
    twitter:{card:"summary",title,description},
    robots:isFallback?{index:false,follow:true}:{index:true,follow:true}
  };
}

export default async function FAQDetailPage({ params }: Props) {
  const { slug } = await params;
  const locale = await getLocale();
  const localized = await getPublishedFAQ(slug,locale);
  const fallback = !localized && locale !== "en" ? await getPublishedFAQ(slug,"en") : null;
  const item = localized || fallback;
  if (!item) notFound();
  const isFallback = !localized;
  const description = plainText(item.answer).slice(0,155);
  const schema = {
    "@context":"https://schema.org",
    "@type":"FAQPage",
    "inLanguage":isFallback?"en":locale,
    "mainEntity":{"@type":"Question",name:item.question,acceptedAnswer:{ "@type":"Answer",text:item.answer }}
  };
  return <><Header/><main className="min-h-screen bg-[#f7f8f6] text-[#101923]">
    <article className="max-w-4xl mx-auto px-5 md:px-8 py-14 md:py-20">
      <Link href="/faq" className="text-xs font-bold tracking-widest text-slate-500 hover:text-[#789b1e]">← ALL BUYER FAQs</Link>
      {isFallback&&<p lang="en" className="mt-8 border-l-2 border-[#a3e635] pl-4 text-sm text-slate-600">This FAQ is currently available in English. The localized version is being prepared.</p>}
      <div className="mt-10 text-[10px] font-black tracking-widest uppercase text-[#789b1e]">{item.category}</div>
      <h1 className="text-3xl md:text-5xl font-black tracking-tight leading-tight mt-4">{item.question}</h1>
      <p className="text-xs text-slate-500 mt-5">YOUJIU Buyer Knowledge Centre · Updated {item.updated_at?new Date(item.updated_at).toLocaleDateString(locale==="zh"?"zh-CN":locale):"as reviewed"}</p>
      <div className="mt-10 bg-white border border-slate-200 p-6 md:p-10 text-sm md:text-base leading-8 text-slate-700 whitespace-pre-line">{item.answer}</div>
      {!!item.keywords?.length&&<div className="flex flex-wrap gap-2 mt-7">{item.keywords.map(keyword=><span key={keyword} className="bg-slate-100 text-slate-600 px-3 py-2 text-xs">{keyword}</span>)}</div>}
      {!!item.sources?.length&&<section className="mt-9 border-t border-slate-200 pt-6"><h2 className="text-xs font-black tracking-widest text-slate-500">REFERENCES & FURTHER READING</h2><ul className="mt-3 space-y-2">{item.sources.map((source,index)=><li key={index}><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm text-[#557b10] underline underline-offset-2">{source.title}{source.publisher? ` — ${source.publisher}`:""}</a>{source.verified_on&&<span className="ml-2 text-xs text-slate-400">Verified {source.verified_on}</span>}</li>)}</ul></section>}
      <section className="mt-12 bg-[#101923] text-white p-7 md:p-10"><div className="text-[10px] tracking-[.2em] text-[#b8ed36] font-black">NEED A CONFIGURATION-SPECIFIC ANSWER?</div><h2 className="text-2xl font-black mt-3">Discuss your sourcing requirements with YOUJIU.</h2><p className="text-sm text-slate-300 leading-7 mt-3">Share your destination market, vehicle class, product configuration and expected order quantity.</p><Link href="/inquiry" className="inline-flex mt-6 bg-[#b8ed36] text-[#101923] px-6 py-4 text-xs font-black tracking-widest">SEND AN INQUIRY ↗</Link></section>
    </article>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema).replace(/</g,"\\u003c")}}/>
  </main><Footer/></>;
}
