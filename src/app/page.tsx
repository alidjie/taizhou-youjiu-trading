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
  const cta = { eyebrow: "LET'S BUILD YOUR MARKET", headline: "Looking for a reliable mobility supply partner?", primary_label: "Send Your Inquiry", primary_href: "/inquiry", ...ctaContent };
  return <><Header/><main>
    <section className="hero"><Image src="https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=2200&q=85" alt="" fill priority quality={75} sizes="100vw" className="hero-media object-cover object-[center_55%]" /><div className="container hero-grid"><div className="max-w-[650px] py-20">
      <div className="eyebrow !text-[#b8ed36] mb-7">{hero.eyebrow}</div>
      <h1 className="text-5xl md:text-[76px] leading-[.98] tracking-[-.055em] font-black">{hero.headline_before}<br/><span className="text-[#b8ed36]">{hero.headline_accent}</span><br/>{hero.headline_after}</h1>
      <p className="text-slate-300 text-base md:text-lg leading-8 max-w-xl mt-8 whitespace-pre-line">{hero.body}</p>
      <div className="flex flex-wrap gap-3 mt-9"><Link href={hero.primary_href || "/products"} className="btn-primary">{hero.primary_label || "Explore Products"} <span>↗</span></Link><Link href={hero.secondary_href || "/inquiry"} className="btn-outline">{hero.secondary_label || "Talk to Our Team"}</Link></div>
      <div className="mt-14 flex items-center gap-4 text-[10px] tracking-[.2em] text-slate-400 uppercase"><span className="w-10 h-px bg-[#b8ed36]"/> Engineered supply. Global ambition.</div>
    </div><div className="hidden md:block"/></div></section>
    <section className="stat-strip"><div className="container grid grid-cols-2 md:grid-cols-4 divide-x divide-white/10 py-8">{[["4","CORE PRODUCT LINES"],["OEM","CUSTOMIZATION"],["B2B","WHOLESALE FOCUS"],["GLOBAL","EXPORT ORIENTATION"]].map(x=><div key={x[0]} className="px-5 first:pl-0"><div className="text-2xl font-black text-[#b8ed36]">{x[0]}</div><div className="text-[9px] tracking-[.15em] text-slate-400 mt-2">{x[1]}</div></div>)}</div></section>
    <section className="relative overflow-hidden bg-[#07111f] py-20 text-white md:py-24">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_72%_45%,rgba(59,130,246,.16),transparent_42%),radial-gradient(ellipse_at_18%_80%,rgba(163,230,53,.10),transparent_38%)]"/>
      <div className="container relative">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6 md:mb-12">
          <div className="max-w-xl">
            <div className="mb-4 flex items-center gap-3 text-[10px] font-black tracking-[.2em] text-[#a3e635]"><span className="h-px w-8 bg-[#a3e635]"/> WHAT WE SUPPLY</div>
            <h2 className="text-4xl font-black leading-[1.02] tracking-tight md:text-5xl">Mobility products.<br/>Critical components.</h2>
            <p className="mt-4 max-w-md text-sm leading-6 text-slate-400">Explore our electric mobility range and the components that power it.</p>
          </div>
          <Link href="/products" className="border-b border-[#a3e635] pb-2 text-xs font-extrabold tracking-[.16em] text-white transition hover:text-[#a3e635]">VIEW ALL PRODUCTS ↗</Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {products.filter(p=>p.category==="electric-motorcycles").slice(0,4).map((p,i)=><Link key={p.id} href={`/products/${p.category}/${p.slug}`} className="group relative isolate min-h-[310px] overflow-hidden rounded-xl border border-white/10 bg-[#101e30] transition duration-300 hover:-translate-y-1 hover:border-[#a3e635]/70 hover:shadow-[0_0_32px_rgba(163,230,53,.14)]">
            <div className="absolute inset-0">
              {(p.hero_image||p.image)?<img src={p.hero_image||p.image||""} alt={p.name} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-700 group-hover:scale-105"/>:<div className="flex h-full items-center justify-center text-sm font-bold tracking-widest text-slate-500">YOUJIU ELECTRIC MOBILITY</div>}
              <div className="absolute inset-0 bg-gradient-to-t from-[#030914] via-[#07111f]/15 to-[#07111f]/25"/>
              <div className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 bg-[linear-gradient(135deg,rgba(163,230,53,.10),transparent_48%)]"/>
            </div>
            <div className="absolute inset-x-0 top-0 flex items-center justify-between p-5">
              <span className="text-[9px] font-black tracking-[.18em] text-[#a3e635]">0{i+1} / ELECTRIC MOTORCYCLE</span>
              <span className="text-xs font-black italic text-white/90">{p.model_code||"YOUJIU"}</span>
            </div>
            <div className="absolute inset-x-0 bottom-0 p-5">
              <div className="mb-2 h-px w-10 bg-[#a3e635] transition-all duration-300 group-hover:w-16"/>
              <h3 className="text-xl font-black tracking-tight text-white">{p.name}</h3>
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-300">{p.short_description||"Electric mobility engineered for global markets."}</p>
              <div className="mt-5 flex items-center justify-between border-t border-white/15 pt-3">
                <span className="text-[9px] font-extrabold tracking-[.16em] text-slate-300">EXPLORE MODEL</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/40 text-lg text-white transition group-hover:border-[#a3e635] group-hover:bg-[#a3e635] group-hover:text-[#07111f]">→</span>
              </div>
            </div>
          </Link>)}
          {products.filter(p=>p.category==="electric-motorcycles").length===0&&productCategories.map((c,i)=><Link key={c.id} href={`/products/${c.id}`} className="group relative min-h-[310px] overflow-hidden rounded-xl border border-white/10 bg-[#101e30] transition hover:-translate-y-1 hover:border-[#a3e635]/70">
            <Image src={images[i]} alt={c.name} fill sizes="(max-width: 760px) 100vw, 25vw" quality={75} className="object-cover transition duration-700 group-hover:scale-105"/>
            <div className="absolute inset-0 bg-gradient-to-t from-[#030914] via-[#07111f]/20 to-transparent"/>
            <div className="absolute inset-x-0 top-0 p-5 text-[9px] font-black tracking-[.18em] text-[#a3e635]">0{i+1} / PRODUCT LINE</div>
            <div className="absolute inset-x-0 bottom-0 p-5"><h3 className="text-xl font-black text-white">{c.name}</h3><p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-300">{c.description}</p><div className="mt-5 flex items-center justify-between border-t border-white/15 pt-3 text-[9px] font-extrabold tracking-widest text-slate-300"><span>DISCOVER RANGE</span><span className="text-lg text-[#a3e635]">→</span></div></div>
          </Link>)}
        </div>
      </div>
    </section>
    <MotorcycleProductSelector products={products.filter(p => p.category === "electric-motorcycles")} />
    <section className="bg-[#e9edef] py-24"><div className="container grid md:grid-cols-2 gap-14 items-center"><div><div className="eyebrow mb-4">{why.eyebrow}</div><h2 className="section-title whitespace-pre-line">{why.headline}</h2><p className="text-slate-600 leading-8 mt-6 max-w-lg whitespace-pre-line">{why.body}</p><Link href="/about" className="btn-primary mt-8">Discover YOUJIU ↗</Link></div><div className="grid sm:grid-cols-2 gap-7">{highlights.map(h=><div key={h[0]} className="border-t-2 border-[#b8ed36] pt-5"><div className="text-xs text-slate-400 font-bold">{h[0]}</div><h3 className="font-extrabold text-lg mt-4">{h[1]}</h3><p className="text-sm leading-6 text-slate-500 mt-3">{h[2]}</p></div>)}</div></div></section>
    <section className="bg-[#101923] text-white py-20"><div className="container flex flex-wrap justify-between items-center gap-8"><div><div className="eyebrow !text-[#b8ed36] mb-4">{cta.eyebrow}</div><h2 className="text-3xl md:text-5xl font-black tracking-tight max-w-3xl">{cta.headline}</h2></div><Link href={cta.primary_href||"/inquiry"} className="btn-primary">{cta.primary_label||"Send Your Inquiry"} ↗</Link></div></section>
  </main><Footer/><Link href="/inquiry" className="floating-quote btn-primary">Quick Inquiry ↗</Link></>;
}
