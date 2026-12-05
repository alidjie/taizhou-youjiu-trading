import Link from "@/components/LocaleLink";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductMarketingSections from "@/components/ProductMarketingSections";
import AddToQuoteListButton from "@/components/AddToQuoteListButton";
import { productCategories } from "@/data/company";
import { getPublishedProduct } from "@/lib/cms";
import { applyTranslation, getLocale } from "@/lib/i18n";

type PageProps = { params: Promise<{ locale: string; category: string; slug: string }> };

function productFacts(product: NonNullable<Awaited<ReturnType<typeof getPublishedProduct>>>) {
  const facts = Object.entries(product.specifications || {})
    .filter(([label, value]) => Boolean(label && value))
    .map(([label, value]) => ({ label, value: String(value) }));
  const raw = [product.short_description, product.description].filter(Boolean).join(" ");
  const add = (label: string, value?: string | null) => {
    if (value && !facts.some((fact) => fact.label.toLowerCase() === label.toLowerCase())) facts.push({ label, value });
  };
  const voltage = raw.match(/\b(\d{2,3})\s?V\b/i);
  const power = raw.match(/\b(\d{3,5})\s?W\b/i);
  const tire = raw.match(/\b(\d{2})\s?(?:INCH|IN)\b/i);
  const frontBrake = raw.match(/front\s*:\s*(disc|drum)(?:\s+brake)?/i);
  const rearBrake = raw.match(/rear\s*:\s*(disc|drum)(?:\s+brake)?/i);
  add("Rated Voltage", voltage ? voltage[1] + "V" : null);
  add("Motor Power", power ? power[1] + "W" : null);
  add("Tire Size", tire ? tire[1] + " inch" : null);
  add("Front Brake", frontBrake?.[1] ? frontBrake[1] + " brake" : null);
  add("Rear Brake", rearBrake?.[1] ? rearBrake[1] + " brake" : null);
  return facts;
}

function productFaqs(blocks: NonNullable<Awaited<ReturnType<typeof getPublishedProduct>>>["marketing_blocks"]) {
  return (blocks || []).filter((block) => block.type === "faq" && block.enabled !== false).flatMap((block) =>
    (block.content.items || "").replace(/\\n/g, "\n").split(/\r?\n/).map((line) => {
      const separator = line.indexOf("|");
      if (separator < 1) return null;
      const question = line.slice(0, separator).trim();
      const answer = line.slice(separator + 1).trim();
      return question && answer ? { question, answer } : null;
    }).filter((item): item is { question: string; answer: string } => Boolean(item))
  );
}

function SpecIcon({ label }: { label: string }) {
  const key = label.toLowerCase();
  let drawing = <><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></>;
  if (/motor|power|watt/.test(key)) drawing = <path d="M13 2 4 13h6l-1 9 11-13h-6l-1-7Z"/>;
  else if (/battery|voltage|capacity/.test(key)) drawing = <><rect x="4" y="6" width="15" height="12" rx="2"/><path d="M19 10h2v4h-2M11 8l-2 4h3l-1 4 4-6h-3l1-2"/></>;
  else if (/tire|wheel/.test(key)) drawing = <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5m8 3h-5m-3 8v-5m-8-3h5"/></>;
  else if (/brake/.test(key)) drawing = <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v3m8 5h-3m-5 8v-3m-8-5h3"/></>;
  else if (/speed/.test(key)) drawing = <><path d="M4 17a9 9 0 1 1 16 0"/><path d="m12 13 4-4M7 17h10"/></>;
  return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#a3e635]/25 bg-[#a3e635]/[.08]"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 text-[#a3e635]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{drawing}</svg></span>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { category, slug, locale: requestedLocale } = await params;
  const rawProduct = await getPublishedProduct(category, slug);
  const product = rawProduct ? await applyTranslation(await getLocale(requestedLocale), "product", rawProduct.id, rawProduct) : null;
  if (!product) return { title: "Product not found | YOUJIU" };
  const title = product.seo_title || `${product.name} | YOUJIU Electric Motorcycle Supplier`;
  const description = product.seo_description || product.short_description || product.description || `${product.name} electric motorcycle for international B2B buyers. Contact YOUJIU for product specifications, OEM options and wholesale supply.`;
  return {
    title,
    description,
    alternates: { canonical: `/${requestedLocale}/products/${category}/${slug}` },
    openGraph: { type: "website", title, description, images: product.hero_image || product.image ? [product.hero_image || product.image || ""] : [] },
    twitter: { card: "summary_large_image", title, description, images: product.hero_image || product.image ? [product.hero_image || product.image || ""] : [] }
  };
}

export default async function ProductDetailPage({ params }: PageProps) {
  const { locale: requestedLocale, category, slug } = await params;
  const locale = await getLocale(requestedLocale);
  const [rawProduct, rawCategoryInfo] = await Promise.all([
    getPublishedProduct(category, slug),
    Promise.resolve(productCategories.find((item) => item.id === category))
  ]);
  const product = rawProduct ? await applyTranslation(locale, "product", rawProduct.id, rawProduct) : null;
  const categoryInfo = rawCategoryInfo ? await applyTranslation(locale, "category", rawCategoryInfo.id, rawCategoryInfo) : null;
  if (!product || !categoryInfo) notFound();

  const images = Array.from(new Set([product.hero_image, product.image, ...(product.gallery || [])].filter((value): value is string => Boolean(value))));
  const facts = productFacts(product);
  const inquiryHref = `/${requestedLocale}/quote-request?productId=${encodeURIComponent(product.id)}`;
  const faqs = productFaqs(product.marketing_blocks);
  const faqJsonLd = faqs.length ? { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })) } : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.model_code || undefined,
    description: product.seo_description || product.short_description || product.description || undefined,
    image: images,
    category: categoryInfo.name,
    brand: { "@type": "Brand", name: "YOUJIU" },
    manufacturer: { "@type": "Organization", name: "YOUJIU", url: "https://www.almcp.com" }
  };

  return <><Header/><main className="bg-white pb-20 md:pb-0">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}/>
    {faqJsonLd&&<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}/>}
    <section className="relative overflow-hidden bg-[#07111f] text-white">
      <div className="pointer-events-none absolute -right-24 -top-32 h-[520px] w-[520px] rounded-full bg-[#a3e635]/[.07] blur-3xl"/>
      <div className="container relative grid min-h-[600px] items-center gap-8 py-12 lg:grid-cols-[.9fr_1.1fr] lg:py-20">
        <div className="order-2 lg:order-1">
          <div className="mb-6 flex flex-wrap items-center gap-3 text-[10px] font-black tracking-[.2em] text-slate-400"><Link href="/products" className="hover:text-[#a3e635]">PRODUCTS</Link><span>/</span><Link href={`/products/${category}`} className="hover:text-[#a3e635]">{categoryInfo.name.toUpperCase()}</Link><span>/</span><span className="text-[#a3e635]">{product.model_code || "MODEL"}</span></div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#a3e635]/30 bg-[#a3e635]/10 px-3 py-2 text-[10px] font-black tracking-[.18em] text-[#c8f77a]">ELECTRIC MOTORCYCLE · B2B SUPPLY</div>
          <h1 className="max-w-2xl text-4xl font-black leading-[1.05] tracking-tight md:text-6xl">{product.name}</h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-slate-300">{product.short_description || `A two-wheel electric motorcycle platform for distributors, importers and mobility brands sourcing from China.`}</p>
          <p className="mt-4 max-w-xl text-sm leading-7 text-slate-400">Sourced and coordinated by YOUJIU through our partner network in Taizhou and Wuxi. Product configuration and export requirements can be reviewed for your target market.</p>
          <div className="mt-8 flex flex-wrap items-center gap-3"><Link href={inquiryHref} className="inline-flex items-center rounded-md bg-[#a3e635] px-6 py-4 text-sm font-black text-[#07111f] transition hover:bg-white">REQUEST A QUOTE <span className="ml-3">↗</span></Link><AddToQuoteListButton productId={product.id} name={product.name} modelCode={product.model_code||""} locale={requestedLocale}/><a href="#technical-overview" className="inline-flex items-center rounded-md border border-white/20 px-6 py-4 text-sm font-bold text-white transition hover:border-[#a3e635]">VIEW SPECIFICATIONS</a></div>
          <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[10px] font-bold tracking-[.12em] text-slate-400"><span>WHOLESALE</span><span>OEM / ODM DISCUSSION</span><span>CBU / SKD / CKD SUBJECT TO MODEL</span></div>
        </div>
        <div className="order-1 lg:order-2">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white p-3 shadow-2xl shadow-black/30">
            {images[0] ? <img src={images[0]} alt={`${product.name} electric motorcycle main product view`} fetchPriority="high" className="aspect-[4/3] w-full object-contain md:aspect-[5/4]"/> : <div className="flex aspect-[4/3] items-center justify-center text-slate-400">Product image coming soon</div>}
            <div className="absolute bottom-6 left-6 rounded-lg bg-[#07111f]/90 px-4 py-3 text-white backdrop-blur"><div className="text-[9px] font-bold tracking-[.2em] text-[#a3e635]">MODEL</div><div className="mt-1 text-lg font-black">{product.model_code || product.slug}</div></div>
          </div>
          {images.length > 1 && <div className="mt-3 grid grid-cols-3 gap-3">{images.slice(1,4).map((src,index)=><div key={src} className="overflow-hidden rounded-lg border border-white/10 bg-white p-2"><img src={src} alt={`${product.name} detail view ${index+2}`} loading="lazy" className="aspect-[4/3] w-full object-contain"/></div>)}</div>}
        </div>
      </div>
    </section>

    <section aria-label="YOUJIU sourcing capabilities" className="border-b border-slate-200 bg-white">
      <div className="container grid gap-4 py-6 sm:grid-cols-3 md:py-8">
        <div className="border-l-2 border-[#a3e635] pl-4"><div className="text-2xl font-black text-[#07111f]">5</div><div className="mt-1 text-[10px] font-bold tracking-[.14em] text-slate-500">CLOSE SUPPLY PARTNERS</div><p className="mt-1 text-xs text-slate-500">Coordinated sourcing network</p></div>
        <div className="border-l-2 border-[#a3e635] pl-4"><div className="text-2xl font-black text-[#07111f]">TAIZHOU + WUXI</div><div className="mt-1 text-[10px] font-bold tracking-[.14em] text-slate-500">INDUSTRIAL SOURCING HUBS</div><p className="mt-1 text-xs text-slate-500">Zhejiang and Jiangsu, China</p></div>
        <div className="border-l-2 border-[#a3e635] pl-4"><div className="text-2xl font-black text-[#07111f]">EV + MOTOR</div><div className="mt-1 text-[10px] font-bold tracking-[.14em] text-slate-500">PRODUCT & COMPONENT SOURCING</div><p className="mt-1 text-xs text-slate-500">Motorcycles, motors and related parts</p></div>
      </div>
    </section>

    <nav aria-label="Product page sections" className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="container flex items-center justify-between gap-4"><div className="flex min-w-0 gap-6 overflow-x-auto py-4 text-[10px] font-black tracking-[.12em] text-slate-500"><a href="#technical-overview" className="whitespace-nowrap hover:text-[#789d22]">SPECIFICATIONS</a><a href="#product-content" className="whitespace-nowrap hover:text-[#789d22]">PRODUCT DETAILS</a>{images.length > 1 && <a href="#product-gallery" className="whitespace-nowrap hover:text-[#789d22]">GALLERY</a>}<a href="#buyer-inquiry" className="whitespace-nowrap hover:text-[#789d22]">INQUIRY</a></div><Link href={inquiryHref} className="hidden shrink-0 rounded-md bg-[#a3e635] px-4 py-2.5 text-[10px] font-black text-[#07111f] transition hover:bg-[#07111f] hover:text-white md:inline-flex">REQUEST A QUOTE ↗</Link></div>
    </nav>

    <section id="technical-overview" className="bg-[#0b1725] py-14 text-white md:py-20">
      <div className="container"><div className="flex flex-wrap items-end justify-between gap-4"><div><div className="text-[10px] font-black tracking-[.22em] text-[#a3e635]">TECHNICAL OVERVIEW</div><h2 className="mt-3 text-3xl font-black md:text-4xl">Key Specifications</h2><p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">The key product data currently confirmed in the product record. Ask us for the complete supplier datasheet and any missing specifications.</p></div><span className="rounded-full border border-white/15 px-3 py-2 text-[10px] text-slate-400">{facts.length} CONFIRMED DATA POINTS</span></div>
        {facts.length ? <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{facts.map((fact)=><div key={fact.label} className="flex min-h-[104px] items-center gap-3 rounded-lg border border-white/10 bg-white/[.035] px-3 py-3 transition-colors hover:border-[#a3e635]/35 hover:bg-white/[.06]"><SpecIcon label={fact.label}/><div className="min-w-0"><div className="text-[10px] font-semibold uppercase tracking-[.08em] text-slate-400">{fact.label}</div><div className="mt-1 break-words text-sm font-extrabold leading-5 text-white sm:text-base">{fact.value}</div></div></div>)}</div> : <div className="mt-8 rounded-xl border border-dashed border-white/20 p-6 text-sm text-slate-400">Detailed specifications are being confirmed. Contact YOUJIU for the latest technical datasheet.</div>}
        <p className="mt-5 text-[10px] leading-5 text-slate-500">Specifications shown here are based on the currently approved product data. Performance figures such as maximum speed, range, payload and charging time will only be displayed after confirmation.</p>
      </div>
    </section>

    <div id="product-content"><ProductMarketingSections blocks={product.marketing_blocks} inquiryHref={inquiryHref}/></div>

    {images.length > 1 && <section id="product-gallery" className="container py-16 md:py-20"><div className="text-[10px] font-black tracking-[.22em] text-[#7b9f24]">PRODUCT VISUALS</div><h2 className="mt-3 text-3xl font-black text-[#07111f] md:text-4xl">Product Gallery</h2><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{images.slice(1).map((src,index)=><figure key={src} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"><img src={src} alt={`${product.name} product image ${index+1}`} loading="lazy" className="aspect-[4/3] w-full object-contain"/><figcaption className="bg-white px-4 py-3 text-xs font-semibold text-slate-500">{`Product detail view ${index+2}` }</figcaption></figure>)}</div></section>}

    <section id="buyer-inquiry" className="bg-[#07111f] py-16 text-white md:py-24"><div className="container grid items-center gap-8 md:grid-cols-[1fr_auto]"><div><div className="text-[10px] font-black tracking-[.22em] text-[#a3e635]">B2B WHOLESALE · OEM / ODM</div><h2 className="mt-3 max-w-3xl text-3xl font-black md:text-5xl">Discuss This Model for Your Market.</h2><p className="mt-5 max-w-2xl text-sm leading-7 text-slate-300">Share your destination country, target specifications and estimated order quantity. Our team will coordinate product details, available configurations and supply options with our partners.</p></div><Link href={inquiryHref} className="inline-flex items-center justify-center rounded-md bg-[#a3e635] px-7 py-4 text-sm font-black text-[#07111f] transition hover:bg-white">REQUEST A QUOTE ↗</Link></div></section>
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur md:hidden"><Link href={inquiryHref} className="flex w-full items-center justify-center rounded-md bg-[#a3e635] px-5 py-3.5 text-sm font-black text-[#07111f]">REQUEST A QUOTE ↗</Link></div>
  </main><Footer/></>;
}
