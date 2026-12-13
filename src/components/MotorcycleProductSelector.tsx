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
  const match = value.replace(/,/g, "").match(/[0-9]+(?:\.[0-9]+)?/);
  return match ? Number(match[0]) : null;
}

function uniqueValues(products: Product[], key: FilterKey) {
  return Array.from(new Set(products.map(product => valueFor(product, key)).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

export default function MotorcycleProductSelector({ products, copy = {} }: { products: Product[]; copy?: Record<string, string | string[]> }) {
  const t = (key: string, fallback: string) => typeof copy[key] === "string" ? copy[key] as string : fallback;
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
      <span className="mb-2 block text-[10px] font-extrabold uppercase tracking-[.13em] text-slate-500">{label}</span>
      <select value={value} onChange={event => onChange(event.target.value)} className="w-full rounded-md border border-slate-200 bg-[#f8faf9] px-3 py-3 text-sm font-semibold text-[#101923] outline-none transition focus:border-[#a3e635] focus:ring-2 focus:ring-[#a3e635]/20">
        <option value="all">{placeholder}</option>
        {items.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>;
  }

  const preview = filtered.slice(0, 3);
  return <section className="home-snap-section bg-[#edf1ef] py-16 md:py-20" aria-labelledby="motorcycle-selector-title">
    <div className="container">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-2xl">
          <div className="eyebrow mb-3">{t("eyebrow","FIND THE RIGHT ELECTRIC MOTORCYCLE · SMART BUYER TOOL")}</div>
          <h2 id="motorcycle-selector-title" className="text-3xl font-black tracking-tight text-[#101923] md:text-5xl">{t("title","Configure Your Electric Motorcycle")}</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600 md:text-base">{t("description","Set your market requirements and shortlist models by performance, battery, price and container loading.")}</p>
        </div>
        <Link href="/products/electric-motorcycles" className="border-b-2 border-[#a3e635] pb-2 text-xs font-extrabold tracking-widest text-[#101923]">{t("browse","BROWSE ALL MODELS")} ↗</Link>
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,.85fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
          <div className="mb-6 flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div><div className="text-[10px] font-black tracking-[.18em] text-[#6d941e]">{t("requirementsEyebrow","01 / YOUR REQUIREMENTS")}</div><h3 className="mt-1 text-lg font-black text-[#101923]">{t("requirementsTitle","Configure your ideal model")}</h3></div>
            <button type="button" onClick={clearFilters} className="text-xs font-bold text-slate-500 underline underline-offset-4 hover:text-[#101923]">{t("reset","Reset")}</button>
          </div>
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <Filter label={t("motorPower","Motor power")} value={power} onChange={setPower} items={options.power} placeholder={t("anyMotorPower","Any motor power")}/>
            <Filter label={t("topSpeed","Top speed")} value={speed} onChange={setSpeed} items={options.speed} placeholder={t("anyTopSpeed","Any top speed")}/>
            <Filter label={t("range","Range per charge")} value={range} onChange={setRange} items={options.range} placeholder={t("anyRange","Any range")}/>
            <Filter label={t("batteryType","Battery type")} value={battery} onChange={setBattery} items={options.battery} placeholder={t("anyBatteryType","Any battery type")}/>
            <Filter label={t("tireSize","Tire size")} value={tire} onChange={setTire} items={options.tire} placeholder={t("anyTireSize","Any tire size")}/>
            <div className="min-w-0">
              <span className="mb-2 block text-[10px] font-extrabold uppercase tracking-[.13em] text-slate-500">{t("targetPrice","Target price range (USD)")}</span>
              <div className="grid grid-cols-2 gap-2">
                <input aria-label="Minimum target price in USD" type="number" min="0" value={priceMin} onChange={event => setPriceMin(event.target.value)} placeholder={t("minPrice","Min USD")} className="min-w-0 rounded-md border border-slate-200 bg-[#f8faf9] px-3 py-3 text-sm font-semibold text-[#101923] outline-none focus:border-[#a3e635]"/>
                <input aria-label="Maximum target price in USD" type="number" min="0" value={priceMax} onChange={event => setPriceMax(event.target.value)} placeholder={t("maxPrice","Max USD")} className="min-w-0 rounded-md border border-slate-200 bg-[#f8faf9] px-3 py-3 text-sm font-semibold text-[#101923] outline-none focus:border-[#a3e635]"/>
              </div>
            </div>
            <Filter label="{t("loadingQuantity","40HQ loading quantity")}" value={container} onChange={setContainer} items={options.container} placeholder={t("anyLoadingQuantity","Any loading quantity")}/>
          </div>
          <div className="mt-6 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">{t("specificationNote","Results are matched against specifications of products currently published from the YOUJIU CRM catalogue.")}</div>
        </div>

        <aside className="flex flex-col rounded-xl bg-[#07111f] p-5 text-white shadow-sm md:p-7">
          <div className="text-[10px] font-black tracking-[.18em] text-[#a3e635]">{t("resultsEyebrow","02 / MATCHING RESULTS")}</div>
          <div className="mt-4 flex items-end gap-3">
            <div className="text-6xl font-black leading-none tracking-tight text-[#a3e635]">{filtered.length.toString().padStart(2, "0")}</div>
            <div className="pb-1 text-xs font-bold uppercase tracking-widest text-slate-300">{t("modelsFound","models found")}</div>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-400">{filtered.length ? "{t("matchingDescription","Models matching your current requirements.")}" : models.length ? "{t("noExactMatch","No exact match yet. Adjust your requirements or reset the filters.")}" : "{t("noModels","New electric motorcycle models will appear here when published in the CRM.")}"}</p>
          <div className="my-5 h-px bg-white/10"/>
          {preview.length > 0 ? <div className="space-y-3">
            {preview.map((product, index) => <Link key={product.id} href={`/products/${product.category}/${product.slug}`} className="group flex items-center gap-3 rounded-lg border border-white/10 bg-white/[.04] p-3 transition hover:border-[#a3e635]/60 hover:bg-white/[.08]">
              <div className="h-16 w-20 shrink-0 overflow-hidden rounded-md bg-white/10">
                {product.hero_image || product.image ? <img src={product.hero_image || product.image || ""} alt={product.name} loading="lazy" decoding="async" className="h-full w-full object-contain"/> : <div className="flex h-full items-center justify-center text-[8px] text-slate-500">YOUJIU</div>}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[9px] font-bold tracking-widest text-[#a3e635]">{product.model_code || `MATCH 0${index + 1}`}</div>
                <div className="mt-1 truncate text-sm font-extrabold text-white">{product.name}</div>
                <div className="mt-1 truncate text-[10px] text-slate-400">{valueFor(product, "power") || "—"} · {valueFor(product, "speed") || "—"} · {valueFor(product, "range") || "—"}</div>
              </div>
              <span className="text-lg text-[#a3e635] transition group-hover:translate-x-1">↗</span>
            </Link>)}
          </div> : <div className="rounded-lg border border-dashed border-white/20 px-4 py-7 text-center text-xs text-slate-400">{t("noMatchingModels","No matching models to display")}</div>}
          <div className="mt-auto pt-6">
            <Link href="/inquiry?category=electric-motorcycles" className="flex w-full items-center justify-center rounded-md bg-[#a3e635] px-4 py-3.5 text-xs font-black tracking-widest text-[#101923] transition hover:bg-[#b8ed36]">{t("discuss","DISCUSS YOUR REQUIREMENTS")} ↗</Link>
            <p className="mt-3 text-center text-[10px] text-slate-500">{t("customSpec","Need a custom specification or target FOB price?")}</p>
          </div>
        </aside>
      </div>
    </div>
  </section>;
}
