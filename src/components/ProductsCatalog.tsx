"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { publicCopy, readPublicLocale } from "../lib/public-copy";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type Product = {
  id: string;
  slug: string;
  name: string;
  model_code?: string | null;
  category: string;
  image?: string | null;
  hero_image?: string | null;
  short_description?: string | null;
  description?: string | null;
  specifications?: Record<string, string> | null;
};

type Category = { id: string; name: string };
type HistoryItem = Pick<Product, "id" | "slug" | "name" | "model_code" | "category" | "image" | "hero_image">;

const HISTORY_KEY = "youjiu-product-history-v1";
const PAGE_SIZE = 12;

const specPatterns: Record<string, RegExp[]> = {
  power: [/motor.?power/i, /rated.?power/i, /power/i, /wattage/i],
  battery: [/battery.*type/i, /battery/i, /cell.*type/i],
  tire: [/tire.*size/i, /tyre.*size/i, /wheel.*size/i],
  speed: [/top.?speed/i, /max(?:imum)?.?speed/i, /speed/i],
  range: [/range/i, /distance.*charge/i, /mileage/i],
  price: [/price/i, /fob/i, /exw/i, /unit.?cost/i],
};

function specValue(product: Product, key: keyof typeof specPatterns): string {
  const specs = product.specifications || {};
  for (const [label, raw] of Object.entries(specs)) {
    if (specPatterns[key].some(pattern => pattern.test(label)) && String(raw ?? "").trim()) return String(raw).trim();
  }
  return "";
}

function uniqueOptions(products: Product[], key: keyof typeof specPatterns): string[] {
  return Array.from(new Set(products.map(product => specValue(product, key)).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function ProductImage({ product, className = "" }: { product: Product; className?: string }) {
  const src = product.hero_image || product.image;
  return <div className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-[#101c2b] ${className}`}>
    {src ? <img src={src} alt={product.name} loading="lazy" decoding="async" className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.04]" /> : <span className="text-[10px] font-bold tracking-[.2em] text-slate-500">YOUJIU PRODUCT</span>}
  </div>;
}

function FilterIcon({ type }: { type: "category" | "power" | "battery" | "tire" | "speed" | "range" }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0 text-[#a3e635]" {...common}>
    {type === "category" && <><rect x="3.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.2"/></>}
    {type === "power" && <path d="m13.2 2.8-8 10.1h6l-.4 8.3 8-10.1h-6z"/>}
    {type === "battery" && <><rect x="4" y="7" width="15" height="10" rx="2"/><path d="M21 10v4M8 10v4m4-4v4"/></>}
    {type === "tire" && <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.3"/><path d="m12 3.5 0 2m8.5 6.5h-2M12 20.5v-2M3.5 12h2"/></>}
    {type === "speed" && <><path d="M4 17a9 9 0 1 1 16 0"/><path d="m12 13 4-4"/><circle cx="12" cy="13" r="1"/></>}
    {type === "range" && <><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h3a3 3 0 0 0 3-3v-3a3 3 0 0 1 3-3h1"/></>}
  </svg>;
}

function SelectFilter({ label, type, value, onChange, options, placeholder }: {
  label: string; type: "category" | "power" | "battery" | "tire" | "speed" | "range"; value: string; onChange: (value: string) => void; options: Array<string | { value: string; label: string }>; placeholder: string;
}) {
  return <label className="block">
    <span className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.14em] text-slate-400"><FilterIcon type={type}/>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)} className="w-full rounded-md border border-white/10 bg-[#0d1a2a] px-3 py-3 text-sm text-slate-100 outline-none transition focus:border-[#a3e635] focus:ring-2 focus:ring-[#a3e635]/20">
      <option value="all">{placeholder}</option>
      {options.map(option => typeof option === "string" ? <option key={option} value={option}>{option}</option> : <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}

export default function ProductsCatalog({ products, categories }: { products: Product[]; categories: Category[] }) {
  const [locale, setLocale] = useState("en");
  const [aiCopy, setAiCopy] = useState<Record<string,string>>({});
  const t = { ...publicCopy(locale), ...aiCopy };
  useEffect(() => setLocale(readPublicLocale()), []);
  useEffect(() => { let active = true; if (locale === "en") { setAiCopy({}); return () => { active = false; }; } const query = new URLSearchParams({ select:"translated_content", entity_type:"eq.site_content", entity_id:"eq.global.public.copy", locale:`eq.${locale}`, status:"eq.published", limit:"1" }); void fetch(`${SUPABASE_URL}/rest/v1/site_translations?${query}`, { headers:{apikey:SUPABASE_KEY}, cache:"no-store" }).then(response=>response.ok?response.json():[]).then(rows=>{ if(active&&rows?.[0]?.translated_content) setAiCopy(rows[0].translated_content); }).catch(()=>{}); return()=>{active=false;}; },[locale]);
  const [category, setCategory] = useState("all");
  const [power, setPower] = useState("all");
  const [battery, setBattery] = useState("all");
  const [tire, setTire] = useState("all");
  const [speed, setSpeed] = useState("all");
  const [range, setRange] = useState("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("featured");
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [historyReady, setHistoryReady] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
      if (Array.isArray(saved)) setHistory(saved.slice(0, 6));
    } catch {
      setHistory([]);
    }
    setHistoryReady(true);
  }, []);

  const options = useMemo(() => ({
    power: uniqueOptions(products, "power"),
    battery: uniqueOptions(products, "battery"),
    tire: uniqueOptions(products, "tire"),
    speed: uniqueOptions(products, "speed"),
    range: uniqueOptions(products, "range"),
  }), [products]);

  const filtered = useMemo(() => products.filter(product => {
    if (category !== "all" && product.category !== category) return false;
    if (power !== "all" && specValue(product, "power") !== power) return false;
    if (battery !== "all" && specValue(product, "battery") !== battery) return false;
    if (tire !== "all" && specValue(product, "tire") !== tire) return false;
    if (speed !== "all" && specValue(product, "speed") !== speed) return false;
    if (range !== "all" && specValue(product, "range") !== range) return false;
    const query = search.trim().toLowerCase();
    if (query && ![product.name, product.model_code, product.short_description, product.category]
      .some(value => String(value || "").toLowerCase().includes(query))) return false;
    return true;
  }), [products, category, power, battery, tire, speed, range, search]);

  const sortedProducts = useMemo(() => {
    const rows = [...filtered];
    if (sortBy === "name-asc") rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === "name-desc") rows.sort((a, b) => b.name.localeCompare(a.name));
    if (sortBy === "model") rows.sort((a, b) => String(a.model_code || "").localeCompare(String(b.model_code || "")));
    return rows;
  }, [filtered, sortBy]);
  const totalPages = Math.max(1, Math.ceil(sortedProducts.length / PAGE_SIZE));
  const visibleProducts = sortedProducts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasFilters = category !== "all" || power !== "all" || battery !== "all" || tire !== "all" || speed !== "all" || range !== "all" || search.trim() !== "";

  useEffect(() => { setPage(1); }, [category, power, battery, tire, speed, range, search]);

  const clearFilters = () => {
    setCategory("all"); setPower("all"); setBattery("all"); setTire("all");
    setSpeed("all"); setRange("all"); setSearch("");
  };

  useEffect(() => {
    setHistoryIndex(current => history.length ? Math.min(current, history.length - 1) : 0);
  }, [history.length]);

  const clearHistory = () => {
    window.localStorage.removeItem(HISTORY_KEY);
    setHistory([]);
    setHistoryIndex(0);
  };

  return <section className="container pb-20 pt-12">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><div className="eyebrow mb-2">{t.catalogue}</div><h2 className="text-3xl font-black text-white md:text-4xl">{t.exploreProducts}</h2><p className="mt-2 text-sm text-slate-400">{t.filterIntro}</p></div>
      <div className="text-sm text-slate-400"><strong className="text-[#a3e635]">{filtered.length}</strong> {t.modelsAvailable}</div>
    </div>

    <div className="grid items-start gap-7 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="rounded-xl border border-white/10 bg-[#0b1726] p-5 lg:sticky lg:top-24">
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-4">
          <div><div className="text-[10px] font-black tracking-[.18em] text-[#a3e635]">{t.filters}</div><h3 className="mt-1 text-lg font-black text-white">{t.filters}</h3></div>
          <button type="button" onClick={clearFilters} className="text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-[#a3e635]">{t.reset}</button>
        </div>
        <div className="space-y-5">
          <SelectFilter label={t.category} type="category" value={category} onChange={setCategory} options={categories.map(item => ({ value: item.id, label: item.name }))} placeholder={t.allCategories} />
          <SelectFilter label={t.power} type="power" value={power} onChange={setPower} options={options.power} placeholder={t.anyPower} />
          <SelectFilter label={t.battery} type="battery" value={battery} onChange={setBattery} options={options.battery} placeholder={t.anyBattery} />
          <SelectFilter label={t.tireSize} type="tire" value={tire} onChange={setTire} options={options.tire} placeholder={t.anyTire} />
          <SelectFilter label={t.maxSpeed} type="speed" value={speed} onChange={setSpeed} options={options.speed} placeholder={t.anySpeed} />
          <SelectFilter label={t.range} type="range" value={range} onChange={setRange} options={options.range} placeholder={t.anyRange} />
        </div>
        <div className="mt-6 border-t border-white/10 pt-4 text-[11px] leading-5 text-slate-500">{t.filterNote}</div>

        <div className="mt-6 border-t border-white/10 pt-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-black tracking-[.16em] text-[#a3e635]">{t.recentlyViewed}</div>
              <h4 className="mt-1 text-sm font-black text-white">{t.recentlyViewed}</h4>
            </div>
            {history.length > 0 && <button type="button" onClick={clearHistory} className="text-[10px] font-semibold text-slate-400 underline underline-offset-4 hover:text-[#a3e635]">{t.clear}</button>}
          </div>
          {!historyReady ? <p className="text-xs text-slate-500">{t.loadingHistory}</p> : history.length > 0 ? (
            <div className="rounded-lg border border-white/10 bg-white/[.03] p-2.5">
              {(() => {
                const item = history[historyIndex];
                return <Link href={`/products/${item.category}/${item.slug}`} className="group flex min-h-[68px] items-center gap-3">
                  <div className="h-14 w-16 shrink-0 overflow-hidden rounded bg-[#101c2b]">
                    {(item.hero_image || item.image) ? <img src={item.hero_image || item.image || ""} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-[8px] font-bold text-slate-600">YOUJIU</div>}
                  </div>
                  <div className="min-w-0">
                    <div className="line-clamp-2 text-xs font-semibold text-slate-200 group-hover:text-[#a3e635]">{item.name}</div>
                    <div className="mt-1 truncate text-[9px] uppercase tracking-wider text-slate-500">{item.model_code || item.category.replace(/-/g, " ")}</div>
                    <div className="mt-1 text-[9px] font-bold tracking-wider text-[#a3e635]">{t.viewProduct}</div>
                  </div>
                </Link>;
              })()}
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
                <span className="text-[10px] tabular-nums text-slate-500">{historyIndex + 1} / {history.length}</span>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Previous recently viewed product" disabled={history.length < 2} onClick={() => setHistoryIndex(current => (current - 1 + history.length) % history.length)} className="flex h-7 w-7 items-center justify-center rounded border border-white/10 text-slate-300 transition hover:border-[#a3e635]/60 hover:text-[#a3e635] disabled:opacity-30">‹</button>
                  <button type="button" aria-label="Next recently viewed product" disabled={history.length < 2} onClick={() => setHistoryIndex(current => (current + 1) % history.length)} className="flex h-7 w-7 items-center justify-center rounded border border-white/10 text-slate-300 transition hover:border-[#a3e635]/60 hover:text-[#a3e635] disabled:opacity-30">›</button>
                </div>
              </div>
            </div>
          ) : <p className="rounded-md border border-dashed border-white/10 bg-white/[.02] px-3 py-3 text-xs leading-5 text-slate-500">{t.noHistory}</p>}
        </div>
      </aside>

      <div className="min-w-0">
        <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 flex-wrap gap-2">
            <button type="button" onClick={() => setCategory("all")} className={`rounded-md border px-3 py-2 text-[10px] font-extrabold transition ${category === "all" ? "border-[#a3e635] bg-[#a3e635] text-[#07111f]" : "border-white/15 bg-[#0b1726] text-slate-300 hover:border-[#a3e635]/60 hover:text-white"}`}>{t.allCategories} <span className="ml-1 opacity-70">({products.length})</span></button>
            {categories.map(item => {
              const count = products.filter(product => product.category === item.id).length;
              return <button key={item.id} type="button" onClick={() => setCategory(item.id)} className={`rounded-md border px-3 py-2 text-[10px] font-bold transition ${category === item.id ? "border-[#a3e635] bg-[#a3e635] text-[#07111f]" : "border-white/15 bg-[#0b1726] text-slate-300 hover:border-[#a3e635]/60 hover:text-white"}`}>{item.name} <span className="ml-1 opacity-70">({count})</span></button>;
            })}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t.searchProducts} aria-label={t.searchProducts} className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#0d1a2a] px-3 py-2.5 text-xs text-white outline-none placeholder:text-slate-500 focus:border-[#a3e635] xl:w-48" />
            <label className="flex items-center gap-2 rounded-md border border-white/10 bg-[#0d1a2a] px-3 py-2 text-[10px] font-bold text-slate-400">
              <span className="whitespace-nowrap">{locale === "zh" ? "排序" : "Sort by"}</span>
              <select value={sortBy} onChange={event => { setSortBy(event.target.value); setPage(1); }} className="min-w-0 bg-transparent text-xs text-white outline-none">
                <option value="featured">{locale === "zh" ? "推荐" : "Featured"}</option>
                <option value="name-asc">{locale === "zh" ? "名称 A–Z" : "Name A–Z"}</option>
                <option value="name-desc">{locale === "zh" ? "名称 Z–A" : "Name Z–A"}</option>
                <option value="model">{locale === "zh" ? "型号" : "Model"}</option>
              </select>
            </label>
          </div>
        </div>
        <div className="mb-4 flex items-center justify-between gap-3 text-[11px] text-slate-500">
          <span><strong className="text-[#a3e635]">{filtered.length}</strong> {t.modelsAvailable}</span>
          <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-[#a3e635]"/>{hasFilters ? t.filtersApplied : t.allProducts}</span>
        </div>
        {visibleProducts.length > 0 ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {visibleProducts.map(product => {
            const specs = [
              [t.power, specValue(product, "power")],
              [t.battery, specValue(product, "battery")],
              [t.maxSpeed, specValue(product, "speed")],
              [t.range, specValue(product, "range")],
            ].filter(([, value]) => value).slice(0, 4);
            const categoryName = categories.find(item => item.id === product.category)?.name || product.category.replace(/-/g, " ");
            return <Link key={product.id} href={`/products/${product.category}/${product.slug}`} className="group flex min-w-0 flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0b1726] transition duration-300 hover:-translate-y-0.5 hover:border-[#a3e635]/60 hover:shadow-[0_16px_38px_rgba(0,0,0,.3)]">
              <div className="relative">
                <ProductImage product={product} className="aspect-[16/10] w-full bg-gradient-to-br from-[#111f30] to-[#091321]" />
                <span className="absolute left-2 top-2 max-w-[58%] truncate rounded-full border border-[#a3e635]/50 bg-[#a3e635] px-2 py-1 text-[8px] font-black uppercase tracking-wider text-[#07111f]">{locale === "zh" ? "已发布" : "Published"}</span>
                <span className="absolute right-2 top-2 max-w-[48%] truncate rounded-full border border-white/15 bg-[#07111f]/85 px-2 py-1 text-[8px] font-semibold text-slate-300 backdrop-blur">{categoryName}</span>
              </div>
              <div className="flex flex-1 flex-col p-3">
                <div className="mb-1 flex items-start justify-between gap-2">
                  <h3 className="line-clamp-2 min-h-[34px] text-[13px] font-black leading-5 text-white">{product.name}</h3>
                  {product.model_code && <span className="shrink-0 text-[8px] font-bold text-slate-500">{product.model_code}</span>}
                </div>
                <p className="mb-3 line-clamp-2 min-h-[34px] text-[10px] leading-[1.55] text-slate-400">{product.short_description || product.description || t.productFallback}</p>
                <div className="mt-auto grid grid-cols-2 gap-1.5">
                  {specs.map(([label, value]) => <div key={label} className="min-w-0 rounded border border-white/10 bg-[#07111f]/75 px-2 py-1.5">
                    <div className="truncate text-[8px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
                    <div className="mt-0.5 truncate text-[10px] font-extrabold text-slate-100">{value}</div>
                  </div>)}
                  {specs.length === 0 && <div className="col-span-2 rounded border border-white/10 bg-[#07111f]/75 px-2 py-3 text-[9px] text-slate-500">{t.productFallback}</div>}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                  <span className="text-[9px] font-extrabold tracking-wide text-slate-300">{t.viewDetails}</span>
                  <span className="text-sm text-[#a3e635] transition-transform group-hover:translate-x-1">→</span>
                </div>
              </div>
            </Link>;
          })}
        </div> : <div className="rounded-xl border border-dashed border-white/15 bg-white/[.03] px-6 py-16 text-center"><h3 className="text-xl font-black text-white">{t.noMatches}</h3><p className="mt-2 text-sm text-slate-400">{t.adjustFilters}</p><button type="button" onClick={clearFilters} className="mt-5 rounded-md bg-[#a3e635] px-5 py-3 text-xs font-black uppercase tracking-widest text-[#07111f]">{t.clearFilters}</button></div>}
        {filtered.length > PAGE_SIZE && <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
          <p className="text-xs text-slate-500">{t.showing} {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} {t.of} {filtered.length}</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 1} onClick={() => setPage(current => Math.max(1, current - 1))} className="rounded border border-white/15 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-30">{t.previous}</button>
            <span className="px-2 text-xs text-slate-400">{page} / {totalPages}</span>
            <button type="button" disabled={page === totalPages} onClick={() => setPage(current => Math.min(totalPages, current + 1))} className="rounded border border-white/15 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-30">{t.next}</button>
          </div>
        </div>}
      </div>
    </div>
  </section>;
}
