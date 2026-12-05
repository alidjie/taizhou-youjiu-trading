"use client";
import { useState } from "react";

type Entry = { productId: string; name: string; modelCode: string };
export default function AddToQuoteListButton({ productId, name, modelCode, locale }: Entry & { locale: string }) {
  const [added,setAdded] = useState(false);
  function add() {
    try {
      const key = "youjiu-quote-cart";
      const current = JSON.parse(localStorage.getItem(key) || "[]") as Array<{productId?:string;name?:string;modelCode?:string}>;
      if (!current.some(item => item.productId === productId)) {
        current.push({ productId, name, modelCode });
        localStorage.setItem(key, JSON.stringify(current.slice(0,20)));
      }
      setAdded(true);
    } catch {
      setAdded(false);
    }
  }
  return <div className="flex flex-wrap items-center gap-3">
    <button type="button" onClick={add} className="inline-flex items-center rounded-md border border-[#a3e635]/50 px-5 py-3.5 text-xs font-black text-white transition hover:bg-[#a3e635]/10">{added ? "ADDED TO QUOTE LIST ✓" : "ADD TO QUOTE LIST +"}</button>
    <a href={`/${locale}/quote-request?productId=${encodeURIComponent(productId)}`} className="inline-flex items-center rounded-md bg-[#a3e635] px-5 py-3.5 text-xs font-black text-[#07111f] transition hover:bg-white">VIEW QUOTE LIST ↗</a>
  </div>;
}
