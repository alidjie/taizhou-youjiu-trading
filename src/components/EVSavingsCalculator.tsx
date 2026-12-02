"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

type Model = {
  id: string;
  slug: string;
  category: string;
  name: string;
  image?: string | null;
  hero_image?: string | null;
  short_description?: string | null;
  specifications?: Record<string, string> | null;
};

type Props = { products: Model[] };

function numberFrom(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const match = value.replace(/,/g, "").match(/[0-9]+(?:\.[0-9]+)?/);
  return match ? Number(match[0]) : null;
}

function findSpec(specs: Record<string, string> | null | undefined, patterns: RegExp[], fallback: number) {
  if (!specs) return fallback;
  for (const [key, value] of Object.entries(specs)) {
    if (patterns.some(pattern => pattern.test(key))) {
      const parsed = numberFrom(value);
      if (parsed && parsed > 0) return parsed;
    }
  }
  return fallback;
}

const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

export default function EVSavingsCalculator({ products }: Props) {
  const models = useMemo(() => products.filter(p => /electric[-_ ]?(motorcycle|bicycle)|e[-_ ]?bike/i.test(p.category)), [products]);
  const [distance, setDistance] = useState(30);
  const [petrolPrice, setPetrolPrice] = useState(1.00);
  const [petrolMileage, setPetrolMileage] = useState(40);
  const [electricityPrice, setElectricityPrice] = useState(0.20);
  const [selectedId, setSelectedId] = useState(models[0]?.id || "");
  const selected = models.find(p => p.id === selectedId) || models[0];

  const range = findSpec(selected?.specifications, [/range/i, /driving distance/i], 120);
  const energy = findSpec(selected?.specifications, [/energy.*100/i, /consumption/i, /kwh/i], 2.6);
  const price = selected?.specifications
    ? Object.entries(selected.specifications).find(([key]) => /price|retail|msrp/i.test(key))?.[1]
    : undefined;

  const monthlyPetrol = (distance * 30 / petrolMileage) * petrolPrice;
  const monthlyElectric = (distance * 30 * energy / 100) * electricityPrice;
  const monthlySavings = monthlyPetrol - monthlyElectric;
  const maxCost = Math.max(monthlyPetrol, monthlyElectric, 1);

  function Slider({ label, value, min, max, step = 1, unit, onChange }: {
    label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (value: number) => void;
  }) {
    return <label className="block min-w-0">
      <span className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-800">
        <span>{label}</span><span className="text-sm font-black tabular-nums">{unit.startsWith("USD") ? `${value.toFixed(2)} ${unit.slice(3)}` : `${value.toLocaleString("en-US")} ${unit}`}</span>
      </span>
      <input aria-label={label} type="range" min={min} max={max} step={step} value={value}
        onChange={event => onChange(Number(event.target.value))}
        className="mt-3 h-2 w-full cursor-pointer accent-[#86c65b]" />
      <span className="mt-1 flex justify-between text-[9px] text-slate-500"><span>{unit.startsWith("USD") ? `${min.toFixed(2)} ${unit.slice(3)}` : `${min} ${unit}`}</span><span>{unit.startsWith("USD") ? `${max.toFixed(2)} ${unit.slice(3)}` : `${max} ${unit}`}</span></span>
    </label>;
  }

  return <section className="bg-[#f5f7f7] py-16 md:py-24" aria-labelledby="ev-savings-title">
    <div className="container">
      <div className="mx-auto mb-10 max-w-3xl text-center">
        <div className="eyebrow mb-3">TOTAL COST OF OWNERSHIP</div>
        <h2 id="ev-savings-title" className="text-3xl font-black tracking-tight text-[#101923] md:text-5xl">Make the Switch. See the Difference.</h2>
        <p className="mt-3 text-sm leading-6 text-slate-600 md:text-base">Estimate how much you could save by switching from a petrol motorcycle to electric mobility.</p>
      </div>

      <div className="grid gap-6 border-b border-slate-300 pb-8 md:grid-cols-4 md:gap-7">
        <Slider label="Daily distance" value={distance} min={5} max={150} unit="km" onChange={setDistance}/>
        <Slider label="Petrol price / litre" value={petrolPrice} min={0.20} max={2.00} step={0.01} unit="USD/L" onChange={setPetrolPrice}/>
        <Slider label="Petrol bike mileage" value={petrolMileage} min={10} max={100} unit="km/L" onChange={setPetrolMileage}/>
        <Slider label="Electricity price / unit" value={electricityPrice} min={0.02} max={1.00} step={0.01} unit="USD/kWh" onChange={setElectricityPrice}/>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-10">
        <div className="min-w-0">
          <label className="eyebrow" htmlFor="ev-model-select">CHOOSE YOUR MODEL</label>
          <select id="ev-model-select" value={selected?.id || ""} onChange={event => setSelectedId(event.target.value)}
            className="mt-2 w-full border-0 border-b-2 border-slate-900 bg-transparent px-0 py-2 text-xl font-black text-slate-900 outline-none focus:border-[#86c65b]">
            {models.length ? models.map(model => <option key={model.id} value={model.id}>{model.name}</option>) : <option value="">Electric model – sample estimate</option>}
          </select>
          <div className="mt-4 flex min-h-[250px] items-center justify-center overflow-hidden rounded-2xl bg-[#eaf1f6] p-6">
            {selected?.hero_image || selected?.image
              ? <img src={selected.hero_image || selected.image || ""} alt={selected.name} loading="lazy" className="max-h-[260px] w-full object-contain"/>
              : <div className="text-center"><div className="text-sm font-bold tracking-widest text-slate-400">YOUJIU ELECTRIC MOBILITY</div><div className="mt-2 text-xs text-slate-400">Model image appears after a product is published</div></div>}
          </div>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div><div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Selected model</div><div className="mt-1 text-lg font-black text-slate-900">{selected?.name || "Illustrative electric motorcycle"}</div></div>
            <div className="flex gap-6 text-right">
              <div><div className="text-[10px] text-slate-500">{selected ? "Published range" : "Sample range"}</div><div className="font-black text-slate-900">{Math.round(range)} km</div></div>
              <div><div className="text-[10px] text-slate-500">{selected ? "Published energy use" : "Sample energy use"}</div><div className="font-black text-slate-900">{energy} kWh/100km</div></div>
            </div>
          </div>
          <p className="mt-3 text-[10px] leading-5 text-slate-500">{selected ? "Vehicle specifications are based on the selected published product when available. Running costs are estimates and vary by riding conditions and local tariffs." : "Illustrative assumptions only. Publish an electric motorcycle or e-bike in the website product catalogue to display its actual image and specifications here."}</p>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl bg-[#83c65e] p-6 text-[#102018] md:p-7">
            <div><div className="text-[10px] font-black tracking-[.16em]">YOU SAVE EVERY MONTH</div><div className="mt-1 text-4xl font-black tabular-nums md:text-5xl">${money(monthlySavings)}</div></div>
            <div className="text-right"><div className="text-[10px] font-black tracking-widest">PER YEAR</div><div className="mt-1 text-xl font-black tabular-nums">${money(monthlySavings * 12)}</div></div>
          </div>

          <div className="mt-10">
            <div className="eyebrow mb-4">MONTHLY RUNNING COST</div>
            <div className="mb-5">
              <div className="mb-2 flex justify-between gap-3 text-xs font-bold"><span>Petrol motorcycle</span><span className="tabular-nums">${money(monthlyPetrol)}</span></div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-300"><div className="h-full rounded-full bg-red-600" style={{width: `${monthlyPetrol / maxCost * 100}%`}}/></div>
            </div>
            <div>
              <div className="mb-2 flex justify-between gap-3 text-xs font-bold"><span>Electric · {selected?.name || "Sample electric model"}</span><span className="tabular-nums">${money(monthlyElectric)}</span></div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-300"><div className="h-full rounded-full bg-[#83c65e]" style={{width: `${monthlyElectric / maxCost * 100}%`}}/></div>
            </div>
          </div>

          <div className="mt-10">
            <div className="eyebrow mb-4">TOTAL SAVINGS OVER TIME</div>
            <div className="grid grid-cols-2 divide-x divide-y divide-slate-300 border-y border-slate-300 sm:grid-cols-4 sm:divide-y-0">
              {[["3 months", 3], ["6 months", 6], ["1 year", 12], ["3 years", 36]].map(([label, months]) =>
                <div key={label} className="px-3 py-4 first:pl-0"><div className="text-[10px] text-slate-600">{label}</div><div className="mt-1 text-lg font-black tabular-nums text-slate-900">${money(monthlySavings * Number(months))}</div></div>
              )}
            </div>
          </div>
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">{price ? `Indicative listed price: ${price}` : "Ask us for model pricing and fleet quotations."}</span>
            <Link href={selected ? `/products/${selected.category}/${selected.slug}` : "/products/electric-motorcycles"} className="btn-primary">{selected ? "Explore this model" : "Browse electric motorcycles"} ↗</Link>
          </div>
        </div>
      </div>
    </div>
  </section>;
}
