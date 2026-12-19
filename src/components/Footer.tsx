"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { companyInfo, productCategories } from "../data/company";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

const copy: Record<string,{description:string;products:string;contact:string;sales:string;inquiry:string;tagline:string;rights:string;categories:Record<string,string>}> = {
  en:{description:"We connect global buyers with dependable electric mobility and industrial component manufacturing resources.",products:"PRODUCTS",contact:"GET IN TOUCH",sales:"International Sales",inquiry:"For OEM, wholesale and distribution enquiries.",tagline:"ENGINEERED FOR GLOBAL MOBILITY.",rights:"All rights reserved.",categories:{"electric-motorcycles":"Electric Motorcycles","electric-bicycles":"Electric Bicycles","electric-motors":"Electric Motors","suspension-systems":"Suspension Systems"}},
  zh:{description:"我们连接全球采购商与可靠的电动出行产品及工业零部件制造资源。",products:"产品",contact:"联系我们",sales:"国际销售",inquiry:"欢迎咨询OEM、批发及区域经销合作。",tagline:"服务全球电动出行。",rights:"版权所有。",categories:{"electric-motorcycles":"电动摩托车","electric-bicycles":"电动自行车","electric-motors":"电机","suspension-systems":"悬挂系统"}},
  fr:{description:"Nous mettons les acheteurs internationaux en relation avec des fabricants fiables de véhicules électriques et de composants industriels.",products:"PRODUITS",contact:"CONTACT",sales:"Ventes internationales",inquiry:"Demandes OEM, vente en gros et distribution.",tagline:"CONÇU POUR LA MOBILITÉ MONDIALE.",rights:"Tous droits réservés.",categories:{"electric-motorcycles":"Motos électriques","electric-bicycles":"Vélos électriques","electric-motors":"Moteurs électriques","suspension-systems":"Systèmes de suspension"}},
  de:{description:"Wir verbinden internationale Einkäufer mit zuverlässigen Herstellern von Elektromobilitätsprodukten und Industriekomponenten.",products:"PRODUKTE",contact:"KONTAKT",sales:"Internationaler Vertrieb",inquiry:"Anfragen zu OEM, Großhandel und Vertrieb.",tagline:"ENTWICKELT FÜR GLOBALE MOBILITÄT.",rights:"Alle Rechte vorbehalten.",categories:{"electric-motorcycles":"Elektromotorräder","electric-bicycles":"Elektrofahrräder","electric-motors":"Elektromotoren","suspension-systems":"Federungssysteme"}},
  es:{description:"Conectamos a compradores globales con fabricantes fiables de productos de movilidad eléctrica y componentes industriales.",products:"PRODUCTOS",contact:"CONTACTO",sales:"Ventas internacionales",inquiry:"Consultas sobre OEM, venta al por mayor y distribución.",tagline:"DISEÑADO PARA LA MOVILIDAD GLOBAL.",rights:"Todos los derechos reservados.",categories:{"electric-motorcycles":"Motocicletas eléctricas","electric-bicycles":"Bicicletas eléctricas","electric-motors":"Motores eléctricos","suspension-systems":"Sistemas de suspensión"}},
  ar:{description:"نربط المشترين حول العالم بمصادر تصنيع موثوقة لمنتجات التنقل الكهربائي والمكونات الصناعية.",products:"المنتجات",contact:"تواصل معنا",sales:"المبيعات الدولية",inquiry:"استفسارات OEM والبيع بالجملة والتوزيع.",tagline:"حلول للتنقل العالمي.",rights:"جميع الحقوق محفوظة.",categories:{"electric-motorcycles":"دراجات نارية كهربائية","electric-bicycles":"دراجات كهربائية","electric-motors":"محركات كهربائية","suspension-systems":"أنظمة التعليق"}},
  ru:{description:"Мы связываем покупателей по всему миру с надежными производителями электротранспорта и промышленных компонентов.",products:"ПРОДУКЦИЯ",contact:"СВЯЗАТЬСЯ С НАМИ",sales:"Международные продажи",inquiry:"Запросы по OEM, оптовым поставкам и дистрибуции.",tagline:"РЕШЕНИЯ ДЛЯ ГЛОБАЛЬНОЙ МОБИЛЬНОСТИ.",rights:"Все права защищены.",categories:{"electric-motorcycles":"Электромотоциклы","electric-bicycles":"Электровелосипеды","electric-motors":"Электродвигатели","suspension-systems":"Системы подвески"}},
  pt:{description:"Conectamos compradores globais a fabricantes confiáveis de produtos de mobilidade elétrica e componentes industriais.",products:"PRODUTOS",contact:"FALE CONOSCO",sales:"Vendas internacionais",inquiry:"Consultas sobre OEM, atacado e distribuição.",tagline:"PROJETADO PARA A MOBILIDADE GLOBAL.",rights:"Todos os direitos reservados.",categories:{"electric-motorcycles":"Motocicletas elétricas","electric-bicycles":"Bicicletas elétricas","electric-motors":"Motores elétricos","suspension-systems":"Sistemas de suspensão"}}
};

export default function Footer() {
  const [locale,setLocale] = useState("en");
  const [aiCopy,setAiCopy] = useState<Partial<{description:string;products:string;contact:string;sales:string;inquiry:string;tagline:string;rights:string;categories:Record<string,string>}>|null>(null);
  useEffect(() => {
    const saved = document.cookie.match(/(?:^|; )youjiu-locale=([^;]+)/)?.[1];
    if (saved && copy[saved]) setLocale(saved);
  }, []);
  useEffect(() => { let active=true; setAiCopy(null); if(locale!=="en") { const query=new URLSearchParams({select:"translated_content",entity_type:"eq.site_content",entity_id:"eq.global.footer",locale:`eq.${locale}`,status:"eq.published",limit:"1"}); void fetch(`${SUPABASE_URL}/rest/v1/site_translations?${query}`,{headers:{apikey:SUPABASE_KEY},cache:"no-store"}).then(r=>r.ok?r.json():[]).then(rows=>{if(active&&rows?.[0]?.translated_content)setAiCopy(rows[0].translated_content);}).catch(()=>{}); } return()=>{active=false;}; },[locale]);
  const baseText = copy[locale] || copy.en;
  const text = {...baseText,...aiCopy,categories:{...baseText.categories,...(aiCopy?.categories||{})}};
  return <footer className="bg-[#101923] text-white pt-16 pb-8" dir={locale==="ar"?"rtl":"ltr"}>
    <div className="container grid md:grid-cols-4 gap-10 pb-14">
      <div className="md:col-span-2"><div className="text-2xl font-black tracking-[.16em]">YOUJIU</div><p className="text-slate-400 text-sm leading-7 max-w-md mt-5">{text.description}</p><p className="text-slate-500 text-xs mt-6">{companyInfo.address}</p></div>
      <div><h3 className="text-xs tracking-[.18em] font-bold mb-5">{text.products}</h3><ul className="space-y-3">{productCategories.map(c=><li key={c.id}><Link className="text-sm text-slate-400 hover:text-[#b8ed36]" href={`/products/${c.id}`}>{text.categories[c.id]||c.name}</Link></li>)}</ul></div>
      <div><h3 className="text-xs tracking-[.18em] font-bold mb-5">{text.contact}</h3><p className="text-sm text-slate-400 mb-3">{text.sales}</p><a className="text-sm text-[#b8ed36]" href={`mailto:${companyInfo.email}`}>{companyInfo.email}</a><p className="text-xs text-slate-500 mt-5">{text.inquiry}</p></div>
    </div>
    <div className="container border-t border-white/10 pt-6 flex flex-wrap items-center justify-between gap-4 text-[10px] text-slate-500"><span>© {new Date().getFullYear()} YOUJIU. {text.rights}</span><span>{text.tagline}</span><nav aria-label="Legal" className="flex flex-wrap items-center gap-5"><Link className="hover:text-[#b8ed36]" href="/privacy-policy">Privacy Policy</Link><Link className="hover:text-[#b8ed36]" href="/terms">Terms of Service</Link></nav></div>
  </footer>;
}
