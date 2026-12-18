"use client";
import { useState } from "react";
export default function ProductGallery({ images, name, placeholder }: { images: string[]; name: string; placeholder: string }) {
 const [active,setActive]=useState(0);
 if(!images.length) return <div className="flex aspect-[4/3] items-center justify-center rounded-xl border border-white/10 bg-[#111d2d] text-sm text-slate-500">{placeholder}</div>;
 return <div className="min-w-0">
  <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#111d2d] p-4">
   <img src={images[active]} alt={name+" - image "+(active+1)} className="h-full w-full object-contain" fetchPriority="high"/>
   <span className="absolute bottom-3 right-3 rounded bg-[#07111f]/80 px-2 py-1 text-[10px] text-slate-300">{active+1} / {images.length}</span>
  </div>
  {images.length>1 && <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">{images.map((src,index)=><button key={src} type="button" onClick={()=>setActive(index)} aria-label={"View image "+(index+1)} aria-pressed={active===index} className={"aspect-square overflow-hidden rounded-md border bg-[#111d2d] p-1 transition "+(active===index?"border-[#a3e635]":"border-white/10 hover:border-white/40")}><img src={src} alt="" loading="lazy" className="h-full w-full object-contain"/></button>)}</div>}
 </div>;
}
