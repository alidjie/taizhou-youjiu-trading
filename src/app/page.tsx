import { headers } from "next/headers";
import CRMApp from "../components/crm/CRMApp";
import Link from "next/link";
import Image from "next/image";
import Header from "../components/Header";
import Footer from "../components/Footer";
import MotorcycleProductSelector from "../components/MotorcycleProductSelector";
import { productCategories } from "../data/company";
import { getCmsBlock, getPublishedProducts } from "../lib/cms";
import { applyTranslation, getLocale } from "../lib/i18n";

const highlights = [
  ["01", "Manufacturing Network", "Connected production resources across electric vehicles, motors and suspension components."],
  ["02", "OEM & Customization", "Product configurations, branding and packaging adapted to local market requirements."],
  ["03", "Export Coordination", "Practical support across specifications, documentation, inspection and shipment."],
  ["04", "Component Integration", "Vehicle and key component sourcing through one coordinated supply partner."]
];
const images = [
  "https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=900&q=80"
];
const fallbackHero = {
  eyebrow: "YOUR GLOBAL MOBILITY & COMPONENTS PARTNER", headline_before: "MOVE THE", headline_accent: "FUTURE", headline_after: "FORWARD.",
  body: "Electric mobility products and industrial components, built around the needs of global distributors, importers and OEM partners.",
  primary_label: "Explore Products", primary_href: "/products", secondary_label: "Talk to Our Team", secondary_href: "/inquiry"
};
export const dynamic = "force-dynamic";

export default async function Home() {
  // Defensive host-based rendering: even if middleware host rewriting is bypassed,
  // the CRM apex route must never fall through to the public marketing homepage.
  const requestHeaders = await headers();
  const hostCandidates = [requestHeaders.get("host"), requestHeaders.get("x-forwarded-host")]
    .filter((value): value is string => Boolean(value))
    .flatMap(value => value.split(","))
    .map(value => value.trim().split(":")[0].toLowerCase());
  if (hostCandidates.includes("crm.almcp.com")) return <CRMApp />;

  const locale = await getLocale();
  const [heroBlock, whyBlock, ctaBlock, featuredProducts] = await Promise.all([
    getCmsBlock("home.hero"), getCmsBlock("home.why"), getCmsBlock("home.cta"), getPublishedProducts()
  ]);
  const [heroContent, whyContent, ctaContent, products] = await Promise.all([
    applyTranslation(locale, "site_content", "home.hero", heroBlock?.content || {}),
    applyTranslation(locale, "site_content", "home.why", whyBlock?.content || {}),
    applyTranslation(locale, "site_content", "home.cta", ctaBlock?.content || {}),
    Promise.all(featuredProducts.map(product => applyTranslation(locale, "product", product.id, product)))
  ]);
  const hero = { ...fallbackHero, ...heroContent };
  const why = { eyebrow: "WHY YOUJIU", headline: "More than a supplier. A partner in execution.", body: "We coordinate product sourcing and manufacturing resources to help overseas buyers build competitive mobility businesses with dependable product and component support.", ...whyContent };
  const cta = { eyebrow: "LET&apos;S BUILD YOUR MARKET", headline: "Looking for a reliable mobility supply partner?", primary_label: "Send Your Inquiry", primary_href: "/inquiry", ...ctaContent };
  return <><Header/><main className="home-scroll-main">
    <section className="home-snap-section home-intro-section">
    <section className="hero"><Image src="https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=2200&q=85" alt="" fill priority quality={75} sizes="100vw" className="hero-media object-cover object-[center_55%]" /><div className="container hero-grid"><div className="max-w-[650px] py-20">
      <div className="eyebrow !text-[#b8ed36] mb-7">{hero.eyebrow}</div>
      <h1 className="text-5xl md:text-[76px] leading-[.98] tracking-[-.055em] font-black">{hero.headline_before}<br/><span className="text-[#b8ed36]">{hero.headline_accent}</span><br/>{hero.headline_after}</h1>
      <p className="text-slate-300 text-base md:text-lg leading-8 max-w-xl mt-8 whitespace-pre-line">{hero.body}</p>
      <div className="flex flex-wrap gap-3 mt-9"><Link href={hero.primary_href || "/products"} className="btn-primary">{hero.primary_label || "Explore Products"} <span>↗</span></Link><Link href={hero.secondary_href || "/inquiry"} className="btn-outline">{hero.secondary_label || "Talk to Our Team"}</Link></div>
      <div className="mt-14 flex items-center gap-4 text-[10px] tracking-[.2em] text-slate-400 uppercase"><span className="w-10 h-px bg-[#b8ed36]"/> Engineered supply. Global ambition.</div>
    </div><div className="hidden md:block"/></div></section>
    <section className="stat-strip"><div className="container grid grid-cols-2 md:grid-cols-4 divide-x divide-white/10 py-8">{[["4","CORE PRODUCT LINES"],["OEM","CUSTOMIZATION"],["B2B","WHOLESALE FOCUS"],["GLOBAL","EXPORT ORIENTATION"]].map(x=><div key={x[0]} className="px-5 first:pl-0"><div className="text-2xl font-black text-[#b8ed36]">{x[0]}</div><div className="text-[9px] tracking-[.15em] text-slate-400 mt-2">{x[1]}</div></div>)}</div></section>
    </section>
    <section className="home-snap-section relative overflow-hidden bg-[#050b14] py-12 text-white md:py-14">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_78%_32%,rgba(59,130,246,.20),transparent_42%),radial-gradient(ellipse_at_12%_90%,rgba(163,230,53,.09),transparent_36%),linear-gradient(180deg,#050b14_0%,#0a1727_100%)]"/>
      <div className="container relative flex min-h-full flex-col justify-center gap-7">
        <div className="grid items-end gap-6 lg:grid-cols-[.9fr_3.1fr]">
          <div className="max-w-sm">
            <div className="mb-3 flex items-center gap-3 text-[10px] font-black tracking-[.2em] text-[#a3e635]"><span className="h-px w-8 bg-[#a3e635]"/> OUR PRODUCT ECOSYSTEM</div>
            <h2 className="text-3xl font-black italic leading-[1.02] tracking-tight md:text-[38px]">Smart Designs.<br/>Connected Solutions.</h2>
            <p className="mt-3 text-[13px] leading-6 text-slate-300">From complete electric vehicles to the motors and suspension systems inside them, we connect the products and components that move businesses forward.</p>
            <Link href="/products" className="mt-4 inline-flex items-center gap-3 rounded-full border border-slate-400/60 px-5 py-2.5 text-[11px] font-bold text-white transition hover:border-[#a3e635] hover:bg-[#a3e635] hover:text-[#07111f]">Explore All Products <span className="text-base">→</span></Link>
          </div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {productCategories.map((cat,i)=><Link key={cat.id} href={`/products/${cat.id}`} className="group relative isolate h-[190px] overflow-hidden rounded-xl border border-white/15 bg-[#101e30] transition duration-300 hover:-translate-y-1 hover:border-[#a3e635]/80 hover:shadow-[0_0_28px_rgba(163,230,53,.16)] md:h-[220px]">
              <Image src={images[i]} alt={cat.name} fill sizes="(max-width: 760px) 50vw, 25vw" quality={75} className="object-cover transition duration-700 group-hover:scale-105"/>
              <div className="absolute inset-0 bg-gradient-to-t from-[#030914] via-[#07111f]/25 to-[#07111f]/5"/>
              <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3"><span className="text-[9px] font-black tracking-widest text-[#a3e635]">0{i+1} / SOLUTION</span><span className="text-[10px] font-black italic text-white">{["VEHICLES","E-BIKES","POWERTRAIN","COMPONENTS"][i]}</span></div>
              <div className="absolute inset-x-0 bottom-0 p-4"><h3 className="text-sm font-black italic text-white md:text-base">{cat.name}</h3><p className="mt-1 line-clamp-2 text-[10px] leading-4 text-slate-300">{cat.description}</p><div className="mt-3 flex items-center justify-between border-t border-white/20 pt-2 text-[9px] font-bold tracking-widest text-slate-300"><span>VIEW CATEGORY</span><span className="text-base text-[#a3e635] transition group-hover:translate-x-1">→</span></div></div>
            </Link>)}
          </div>
        </div>
        <div className="grid gap-4 rounded-xl border border-white/10 bg-white/[.035] p-5 md:grid-cols-[1.1fr_2.9fr] md:items-center md:px-7">
          <div><div className="text-[9px] font-black tracking-[.2em] text-[#a3e635]">ONE CONNECTED PLATFORM</div><div className="mt-1 text-lg font-black">ALMCP — Advanced Lightweight Mobility & Components Platform</div></div>
          <div className="grid grid-cols-2 gap-3 text-xs leading-5 text-slate-300 md:grid-cols-4">
            <div><span className="mb-1 block text-[10px] font-black tracking-widest text-white">VEHICLES</span>Electric motorcycles and e-bikes</div>
            <div><span className="mb-1 block text-[10px] font-black tracking-widest text-white">POWER</span>Motors and drive systems</div>
            <div><span className="mb-1 block text-[10px] font-black tracking-widest text-white">COMPONENTS</span>Suspension and key parts</div>
            <div><span className="mb-1 block text-[10px] font-black tracking-widest text-white">OEM / ODM</span>Product and brand customization</div>
          </div>
        </div>
      </div>
    </section>
    <MotorcycleProductSelector products={products.filter(p => p.category === "electric-motorcycles")} />
    <section className="home-snap-section bg-[#e9edef] py-24"><div className="container grid md:grid-cols-2 gap-14 items-center"><div><div className="eyebrow mb-4">{why.eyebrow}</div><h2 className="section-title whitespace-pre-line">{why.headline}</h2><p className="text-slate-600 leading-8 mt-6 max-w-lg whitespace-pre-line">{why.body}</p><Link href="/about" className="btn-primary mt-8">Discover YOUJIU ↗</Link></div><div className="grid sm:grid-cols-2 gap-7">{highlights.map(h=><div key={h[0]} className="border-t-2 border-[#b8ed36] pt-5"><div className="text-xs text-slate-400 font-bold">{h[0]}</div><h3 className="font-extrabold text-lg mt-4">{h[1]}</h3><p className="text-sm leading-6 text-slate-500 mt-3">{h[2]}</p></div>)}</div></div></section>
    <section className="home-snap-section relative isolate overflow-hidden bg-[#07111f] py-12 text-white md:py-14">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_82%_18%,rgba(163,230,53,.14),transparent_35%),radial-gradient(ellipse_at_15%_85%,rgba(37,99,235,.17),transparent_42%)]"/>
      <div className="container flex min-h-full flex-col justify-center gap-7">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
          <div>
            <div className="mb-3 flex items-center gap-3 text-[10px] font-black tracking-[.2em] text-[#a3e635]"><span className="h-px w-8 bg-[#a3e635]"/> THE YOUJIU BRAND IDEA</div>
            <h2 className="max-w-3xl text-4xl font-black leading-[1.02] tracking-tight md:text-6xl">YOUR JOURNEY.<br/><span className="text-[#a3e635]">YOUR FUTURE.</span></h2>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-slate-300 md:text-base">YOUJIU starts with a simple belief: mobility should open possibilities. “YOU” puts every rider, distributor and business partner at the centre. “JIU” draws on the Chinese idea of 久 — lasting quality, enduring progress and long-term cooperation. Together, the name expresses mobility built around people and partnerships designed to last.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#101e30]/80 p-6 md:p-7">
            <div className="text-[10px] font-black tracking-[.2em] text-[#a3e635]">OUR PROMISE</div>
            <div className="mt-3 text-2xl font-black italic md:text-3xl">Built for the journey.<br/>Designed to last.</div>
            <p className="mt-4 text-sm leading-6 text-slate-300">We bring together electric mobility products, essential components and export coordination to help partners develop their markets with confidence.</p>
            <Link href="/about" className="mt-5 inline-flex items-center gap-2 text-xs font-extrabold tracking-widest text-[#a3e635] hover:text-white">DISCOVER OUR STORY <span>↗</span></Link>
          </div>
        </div>
        <div className="grid gap-4 border-y border-white/10 py-5 sm:grid-cols-2 lg:grid-cols-4">
          <div><div className="text-[10px] font-black tracking-[.18em] text-[#a3e635]">01 / CUSTOMER FIRST</div><p className="mt-2 text-sm leading-5 text-slate-300">Solutions shaped around local markets and real buyer requirements.</p></div>
          <div><div className="text-[10px] font-black tracking-[.18em] text-[#a3e635]">02 / ENGINEERED MOBILITY</div><p className="mt-2 text-sm leading-5 text-slate-300">Vehicles, motors and components considered as one ecosystem.</p></div>
          <div><div className="text-[10px] font-black tracking-[.18em] text-[#a3e635]">03 / BUILT TO LAST</div><p className="mt-2 text-sm leading-5 text-slate-300">A focus on dependable products and long-term working relationships.</p></div>
          <div><div className="text-[10px] font-black tracking-[.18em] text-[#a3e635]">04 / GLOBAL PARTNERSHIP</div><p className="mt-2 text-sm leading-5 text-slate-300">Practical OEM, sourcing and export support for international buyers.</p></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl border border-[#a3e635]/25 bg-[#a3e635]/[.06] p-5 md:px-7">
          <div><div className="text-[10px] font-black tracking-[.2em] text-[#a3e635]">LET&apos;S BUILD YOUR MARKET</div><h3 className="mt-2 text-2xl font-black md:text-3xl">Looking for a reliable mobility supply partner?</h3><p className="mt-2 text-sm text-slate-300">Tell us your target market, product range and sourcing requirements.</p></div>
          <Link href={cta.primary_href||"/inquiry"} className="btn-primary shrink-0">{cta.primary_label||"Send Your Inquiry"} ↗</Link>
        </div>
      </div>
    </section>
    <section className="home-snap-section home-footer-section"><Footer/></section>
  </main><Link href="/inquiry" className="floating-quote btn-primary">Quick Inquiry ↗</Link></>;
}
