import Link from "@/components/LocaleLink";
import ProductMarketingSections from "@/components/ProductMarketingSections";
import ProductInquiryForm from "@/components/ProductInquiryForm";
import type { CmsProduct, CmsMarketingBlock } from "@/lib/cms";

type Props = { product: CmsProduct; blocks?: CmsMarketingBlock[] | null; preview?: boolean };

function getSpecRows(product: CmsProduct) {
  const supplied = Object.entries(product.specifications || {}).filter(([, value]) => value !== null && value !== undefined && String(value).trim());
  if (supplied.length) return supplied.map(([label, value]) => [label, String(value)] as [string, string]);
  const source = `${product.name || ""} ${product.short_description || ""}`;
  const rows: Array<[string, string]> = [];
  const voltage = source.match(/\b(\d{2,3})\s*V\b/i);
  const power = source.match(/\b(\d{3,4})\s*W\b/i);
  const tire = source.match(/\b(\d{1,2})\s*(?:INCH|IN\.?|")\s*TIRE?/i);
  const frontBrake = source.match(/Front\s*:\s*([^;,]+)/i);
  const rearBrake = source.match(/Rear\s*:\s*([^;,]+)/i);
  if (voltage) rows.push(["Rated Voltage", voltage[1] + "V"]);
  if (power) rows.push(["Rated Motor Power", power[1] + "W"]);
  if (tire) rows.push(["Tire Size", tire[1] + " inch"]);
  if (frontBrake) rows.push(["Front Brake", frontBrake[1].trim()]);
  if (rearBrake) rows.push(["Rear Brake", rearBrake[1].replace(/ELECTRIC MOTORCYCLE/i, "").trim()]);
  return rows;
}

function SectionHeading({ eyebrow, title, body }: { eyebrow?: string; title: string; body?: string | null }) {
  return <div className="mb-8 max-w-3xl">
    {eyebrow && <div className="mb-3 text-[10px] font-black uppercase tracking-[.24em] text-[#84B82A]">{eyebrow}</div>}
    <h2 className="text-2xl font-black tracking-tight text-[#07111F] sm:text-3xl">{title}</h2>
    {body && <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">{body}</p>}
  </div>;
}

export default function ProductDetailTemplate({ product, blocks, preview = false }: Props) {
  const image = product.hero_image || product.image || "";
  const images = Array.from(new Set([image, ...(product.gallery || [])].filter(Boolean))) as string[];
  const specs = getSpecRows(product);
  const primarySpecs = specs.slice(0, 4);
  const inquiryHref = `/inquiry?category=${encodeURIComponent(product.category)}&product=${encodeURIComponent(product.name)}`;
  const model = product.model_code || "YOUJIU ELECTRIC MOTORCYCLE";
  return <div className="bg-white text-[#07111F]">
    <div className="border-b border-white/10 bg-[#07111F] text-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <div className="text-[11px] font-black tracking-[.22em] text-[#A3E635]">YOUJIU <span className="text-slate-500">/</span> ELECTRIC MOBILITY</div>
        <div className="hidden gap-5 text-[11px] font-semibold text-slate-300 md:flex">
          <a href="#overview" className="hover:text-[#A3E635]">Overview</a><a href="#specifications" className="hover:text-[#A3E635]">Specifications</a><a href="#supply" className="hover:text-[#A3E635]">Supply</a><a href="#faq" className="hover:text-[#A3E635]">FAQ</a><a href="#inquiry" className="hover:text-[#A3E635]">Inquiry</a>
        </div>
        <Link href={inquiryHref} className="rounded-md bg-[#A3E635] px-3 py-2 text-[11px] font-black text-[#07111F]">GET QUOTE ↗</Link>
      </div>
    </div>

    <section id="overview" className="relative overflow-hidden bg-[#07111F] text-white">
      <div className="absolute inset-0 opacity-30" style={{ background: "radial-gradient(circle at 75% 42%, rgba(163,230,53,.22), transparent 36%)" }}/>
      <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[.9fr_1.1fr] lg:gap-12 lg:px-8 lg:py-20">
        <div className="order-2 lg:order-1">
          <div className="mb-4 inline-flex rounded-full border border-[#A3E635]/40 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.2em] text-[#A3E635]">ELECTRIC MOTORCYCLE · {model}</div>
          <h1 className="max-w-2xl text-3xl font-black leading-[1.08] tracking-tight sm:text-4xl lg:text-6xl">{product.name}</h1>
          <p className="mt-5 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">{product.short_description || "A two-wheel electric motorcycle platform for international wholesale and market-specific sourcing."}</p>
          <p className="mt-5 max-w-xl text-xs leading-6 text-slate-400">Wholesale supply coordination · CBU / SKD / CKD options by model · OEM / ODM project discussion</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#inquiry" className="rounded-lg bg-[#A3E635] px-5 py-3 text-sm font-black text-[#07111F] hover:bg-lime-300">REQUEST A QUOTE →</a>
            <a href="#specifications" className="rounded-lg border border-white/20 px-5 py-3 text-sm font-bold text-white hover:border-[#A3E635]">VIEW SPECIFICATIONS</a>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {primarySpecs.map(([label, value]) => <div key={label} className="border-l-2 border-[#A3E635] pl-3">
              <div className="text-lg font-black text-white sm:text-xl">{value}</div><div className="mt-1 text-[10px] uppercase tracking-wide text-slate-400">{label}</div>
            </div>)}
            {!primarySpecs.length && <div className="col-span-2 text-xs text-slate-400">Detailed specifications are being confirmed for this model.</div>}
          </div>
        </div>
        <div className="order-1 lg:order-2">
          {image ? <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#101D2D] p-3 shadow-2xl shadow-black/30">
            <img src={image} alt={`${product.name} electric motorcycle product view`} width="1200" height="1200" fetchPriority="high" className="aspect-square w-full rounded-xl object-contain"/>
            <div className="absolute bottom-6 left-6 rounded-md border border-white/10 bg-[#07111F]/90 px-3 py-2 text-[10px] font-bold tracking-widest text-[#A3E635]">{model}</div>
          </div> : <div className="flex aspect-square items-center justify-center rounded-2xl border border-white/10 bg-[#101D2D] text-sm text-slate-400">Product image will be added soon</div>}
        </div>
      </div>
    </section>

    <section className="border-b border-slate-200 bg-[#F7F9F6]">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-px bg-slate-200 sm:grid-cols-4">
        {[
          ["MARKET FIT", "Target-market configuration"],
          ["SUPPLY OPTIONS", "CBU / SKD / CKD by model"],
          ["CUSTOMIZATION", "OEM / ODM discussion"],
          ["SOURCING", "Taizhou & Wuxi supply network"]
        ].map(([label, value]) => <div key={label} className="bg-[#F7F9F6] px-4 py-5 sm:px-6"><div className="text-[9px] font-black tracking-[.18em] text-[#729D25]">{label}</div><div className="mt-2 text-xs font-bold text-[#07111F] sm:text-sm">{value}</div></div>)}
      </div>
    </section>

    <section id="specifications" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <SectionHeading eyebrow="TECHNICAL OVERVIEW" title="Specifications at a Glance" body="Review the key product data first. Final specifications, performance figures and packing details must be confirmed against the approved configuration and supplier datasheet."/>
      {specs.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {specs.map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{label}</div><div className="mt-3 text-xl font-black text-[#07111F]">{value}</div></div>)}
      </div> : <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">Technical specifications are being prepared. Contact us for the latest confirmed datasheet.</div>}
      <div className="mt-6 rounded-xl bg-[#F1F5ED] p-5 text-xs leading-6 text-slate-600">Performance values such as maximum speed, riding range and charging time depend on the final battery, controller, load and test conditions. We only confirm these values in the approved product specification.</div>
    </section>

    <section className="bg-[#F7F9F6] py-12 lg:py-16">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[.75fr_1.25fr] lg:px-8">
        <div><div className="text-[10px] font-black tracking-[.2em] text-[#729D25]">WHY SOURCE WITH YOUJIU</div><h2 className="mt-3 text-2xl font-black sm:text-3xl">Product sourcing backed by an industrial supply network.</h2></div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            ["Taizhou, Zhejiang", "Access to electric motorcycle and component manufacturing resources."],
            ["Wuxi, Jiangsu", "Access to motor and related component supply resources."],
            ["Five core supply partners", "Product matching and coordinated sourcing across established partner factories."],
            ["B2B project coordination", "Support for model selection, configuration review, quotation and export coordination."]
          ].map(([title, body]) => <article key={title} className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-black">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></article>)}
        </div>
      </div>
    </section>

    {images.length > 1 && <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><SectionHeading eyebrow="PRODUCT GALLERY" title="Explore the Details"/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{images.map((src, index) => <img key={src} src={src} alt={`${product.name} product view ${index + 1}`} loading="lazy" className="w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"/></div></section>}

    <div id="supply"><ProductMarketingSections blocks={blocks} productName={product.name} productCategory={product.category}/></div>

    <section className="bg-[#07111F] py-12 text-white sm:py-16">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[.85fr_1.15fr] lg:px-8">
        <div id="inquiry" className="scroll-mt-8">
          <div className="text-[10px] font-black tracking-[.22em] text-[#A3E635]">B2B WHOLESALE · OEM / ODM</div>
          <h2 className="mt-4 text-3xl font-black leading-tight sm:text-4xl">Let's discuss the right configuration for your market.</h2>
          <p className="mt-5 text-sm leading-7 text-slate-300">Tell us your destination country, preferred specifications, target price and estimated order quantity. YOUJIU will review suitable product and supply options with its partner network.</p>
          <div className="mt-7 space-y-3 text-xs text-slate-300">
            <p><span className="font-bold text-[#A3E635]">01</span> Share your target market and purchasing plan.</p>
            <p><span className="font-bold text-[#A3E635]">02</span> Review available configurations and supply formats.</p>
            <p><span className="font-bold text-[#A3E635]">03</span> Confirm specifications, quotation and delivery scope.</p>
          </div>
        </div>
        <ProductInquiryForm productName={product.name} category={product.category} preview={preview}/>
      </div>
    </section>

    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#07111F]/95 p-3 backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-xl gap-2">
        <a href="#inquiry" className="flex-1 rounded-lg bg-[#A3E635] px-3 py-3 text-center text-xs font-black text-[#07111F]">GET WHOLESALE QUOTE</a>
        <a href={inquiryHref} className="rounded-lg border border-white/20 px-4 py-3 text-xs font-bold text-white">DETAILS</a>
      </div>
    </div>
    <div className="h-16 md:hidden"/>
  </div>;
}
