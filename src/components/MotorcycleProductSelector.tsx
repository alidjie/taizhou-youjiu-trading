"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

type Product = {
  id: string;
  slug: string;
  name: string;
  model_code?: string | null;
  category: string;
  image?: string | null;
  hero_image?: string | null;
  short_description?: string | null;
  specifications?: Record<string, string> | null;
};

type FilterKey = "power" | "speed" | "range" | "battery" | "tire" | "price" | "container";

function valueFor(product: Product, key: FilterKey): string {
  const specs = product.specifications || {};
  const patterns: Record<FilterKey, RegExp[]> = {
    power: [/motor.?power/i, /rated.?power/i, /power/i],
    speed: [/top.?speed/i, /max(?:imum)?.?speed/i, /speed/i],
    range: [/range/i, /distance.*charge/i, /mileage/i],
    battery: [/battery.*type/i, /battery/i],
    tire: [/tire.*size/i, /tyre.*size/i, /wheel.*size/i],
    price: [/price/i, /fob/i, /exw/i, /unit.?cost/i],
    container: [/40\s*'?\s*hc/i, /40ft/i, /40.?hq/i, /container.*qty/i, /loading.*qty/i]
  };
  for (const [name, value] of Object.entries(specs)) {
    if (patterns[key].some(pattern => pattern.test(name)) && String(value ?? "").trim()) return String(value).trim();
  }
  return "";
}

function numeric(value: string): number | null {
  const cleaned = value.replace(/,/g, "");
  const match = cleaned.match(/[0-9]+(?:\.[0-9]+)?/);
  return match ? Number(match[0]) : null;
}

function uniqueValues(products: Product[], key: FilterKey) {
  return Array.from(new Set(products.map(product => valueFor(product, key)).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

export default function MotorcycleProductSelector({ products }: { products: Product[] }) {
  const [power, setPower] = useState("all");
  const [speed, setSpeed] = useState("all");
  const [range, setRange] = useState("all");
  const [battery, setBattery] = useState("all");
  const [tire, setTire] = useState("all");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [container, setContainer] = useState("all");

  const models = useMemo(() => products.filter(product => product.category === "electric-motorcycles"), [products]);
  const options = useMemo(() => ({
    power: uniqueValues(models, "power"),
    speed: uniqueValues(models, "speed"),
    range: uniqueValues(models, "range"),
    battery: uniqueValues(models, "battery"),
    tire: uniqueValues(models, "tire"),
    container: uniqueValues(models, "container")
  }), [models]);

  const filtered = useMemo(() => models.filter(product => {
    const checks: Array<[string, string, FilterKey]> = [
      [power, valueFor(product, "power"), "power"],
      [speed, valueFor(product, "speed"), "speed"],
      [range, valueFor(product, "range"), "range"],
      [battery, valueFor(product, "battery"), "battery"],
      [tire, valueFor(product, "tire"), "tire"],
      [container, valueFor(product, "container"), "container"]
    ];
    const actualPrice = numeric(valueFor(product, "price"));
    const minPrice = priceMin === "" ? null : Number(priceMin);
    const maxPrice = priceMax === "" ? null : Number(priceMax);
    const priceMatches = (minPrice === null && maxPrice === null) || (actualPrice !== null && (minPrice === null || actualPrice >= minPrice) && (maxPrice === null || actualPrice <= maxPrice));
    return priceMatches && checks.every(([selected, actual, key]) => {
      if (selected === "all") return true;
      if (key === "speed" || key === "range") {
        const wanted = numeric(selected), found = numeric(actual);
        return wanted !== null && found !== null ? found >= wanted : actual === selected;
      }
      return actual === selected;
    });
  }), [models, power, speed, range, battery, tire, container, priceMin, priceMax]);

  const clearFilters = () => {
    setPower("all"); setSpeed("all"); setRange("all"); setBattery("all");
    setTire("all"); setPriceMin(""); setPriceMax(""); setContainer("all");
  };

  function Filter({ label, value, onChange, items, placeholder }: {
    label: string; value: string; onChange: (value: string) => void; items: string[]; placeholder: string;
  }) {
    return <label className="block min-w-0">
      <span className="mb-2 block text-[10px] font-black uppercase tracking-[.14em] text-slate-500">{label}</span>
      <select value={value} onChange={event => onChange(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#a3e635]">
        <option value="all">{placeholder}</option>
        {items.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>;
  }

  return <section className="bg-[#f4f6f5] py-16 md:py-24" aria-labelledby="motorcycle-selector-title">
    <div className="container">
      <div className="mb-10 max-w-3xl">
        <div className="eyebrow mb-3">FIND THE RIGHT MODEL FOR YOUR MARKET</div>
        <h2 id="motorcycle-selector-title" className="text-3xl font-black tracking-tight text-[#101923] md:text-5xl">Electric Motorcycle Product Selector</h2>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600 md:text-base">Compare key specifications and container loading capacity to shortlist electric motorcycles for your distribution market.</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-black tracking-widest text-slate-900">FILTER BY BUYER REQUIREMENTS</div>
          <button type="button" onClick={clearFilters} className="text-xs font-bold text-slate-500 underline underline-offset-4 hover:text-slate-900">Reset filters</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Filter label="Motor power" value={power} onChange={setPower} items={options.power} placeholder="Any motor power"/>
          <Filter label="Top speed" value={speed} onChange={setSpeed} items={options.speed} placeholder="Any top speed"/>
          <Filter label="Range per charge" value={range} onChange={setRange} items={options.range} placeholder="Any range"/>
          <Filter label="Battery type" value={battery} onChange={setBattery} items={options.battery} placeholder="Any battery type"/>
          <Filter label="Tire size" value={tire} onChange={setTire} items={options.tire} placeholder="Any tire size"/>
          <div className="block min-w-0"><span className="mb-2 block text-[10px] font-black uppercase tracking-[.14em] text-slate-500">Target price range (USD)</span><div className="grid grid-cols-2 gap-2"><input aria-label="Minimum target price in USD" type="number" min="0" value={priceMin} onChange={event => setPriceMin(event.target.value)} placeholder="Min USD" className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#a3e635]"/><input aria-label="Maximum target price in USD" type="number" min="0" value={priceMax} onChange={event => setPriceMax(event.target.value)} placeholder="Max USD" className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#a3e635]"/></div></div>
          <Filter label="40HQ loading quantity" value={container} onChange={setContainer} items={options.container} placeholder="Any loading quantity"/>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500"><strong className="text-slate-900">{filtered.length}</strong> matching models</p>
          <p className="text-[10px] text-slate-400">Specifications are shown as maintained in the product catalogue.</p>
        </div>
      </div>

      {filtered.length ? <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map(product => <article key={product.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-1 hover:border-[#a3e635] hover:shadow-lg">
          <Link href={`/products/${product.category}/${product.slug}`} className="block">
            <div className="flex aspect-[16/10] items-center justify-center overflow-hidden bg-[#edf1f3]">
              {product.hero_image || product.image
                ? <img src={product.hero_image || product.image || ""} alt={product.name} loading="lazy" decoding="async" className="h-full w-full object-contain p-4"/>
                : <span className="text-xs font-bold tracking-widest text-slate-400">YOUJIU ELECTRIC MOTORCYCLE</span>}
            </div>
            <div className="p-5">
              <div className="text-[9px] font-black tracking-[.16em] text-[#6d941e]">{product.model_code || "ELECTRIC MOTORCYCLE"}</div>
              <h3 className="mt-2 text-xl font-black text-[#101923]">{product.name}</h3>
              {product.short_description && <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">{product.short_description}</p>}
            </div>
          </Link>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 px-5 py-4">
            {([
              ["Motor power", "power"], ["Top speed", "speed"], ["Range", "range"], ["Battery", "battery"],
              ["Tire size", "tire"], ["40HQ qty", "container"]
            ] as Array<[string, FilterKey]>).map(([label, key]) => <div key={key} className="min-w-0">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
              <div className="mt-1 truncate text-xs font-bold text-slate-800">{valueFor(product, key) || (key === "price" ? "Request quote" : "Contact us")}</div>
            </div>)}
          </div>
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-600"><span className="font-bold text-slate-400">Price:</span> {valueFor(product, "price") || "Request quotation"}</div>
          <div className="px-5 pb-5">
            <Link href={`/inquiry?product=${encodeURIComponent(product.name)}&model=${encodeURIComponent(product.model_code || "")}`} className="flex w-full items-center justify-center rounded-lg bg-[#a3e635] px-4 py-3 text-xs font-black tracking-widest text-[#101923] hover:bg-[#b8ed36]">REQUEST A QUOTE ↗</Link>
          </div>
        </article>)}
      </div> : <div className="mt-8 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <h3 className="text-lg font-black text-slate-900">{models.length ? "No models match these filters" : "Electric motorcycle models are being added"}</h3>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">{models.length ? "Try changing one or more requirements, or reset the filters to see all published models." : "Publish electric motorcycle products in the YOUJIU CRM catalogue to make them available in this selector."}</p>
        <button type="button" onClick={clearFilters} className="mt-5 rounded-lg border border-slate-300 px-5 py-3 text-xs font-bold">RESET FILTERS</button>
      </div>}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#07111f] p-6 text-white">
        <div><div className="eyebrow !text-[#a3e635] mb-2">OEM / ODM & WHOLESALE</div><h3 className="text-xl font-black">Need a specific configuration or target price?</h3><p className="mt-2 text-sm text-slate-400">Send your required specifications, order quantity and destination port to our sales team.</p></div>
        <Link href="/inquiry?category=electric-motorcycles" className="btn-primary shrink-0">SEND YOUR REQUIREMENTS ↗</Link>
      </div>
    </div>
  </section>;
}
