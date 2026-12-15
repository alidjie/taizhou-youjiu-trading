"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { navigationMenu } from "../data/company";
import LanguageSwitcher from "./LanguageSwitcher";
import SocialLinks from "./SocialLinks";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

const labels: Record<string, {nav:Record<string,string>;quote:string;mainNav:string;open:string;close:string}> = {
  en:{nav:{"/":"Home","/products":"Products","/blog":"Blog","/faq":"FAQ","/about":"Track Order","/contact":"Contact","/inquiry":"Get a Quote"},quote:"Request a Quote",mainNav:"Main navigation",open:"Open navigation menu",close:"Close navigation menu"},
  zh:{nav:{"/":"首页","/products":"产品","/blog":"行业资讯","/faq":"常见问题","/about":"订单查询","/contact":"联系我们","/inquiry":"获取报价"},quote:"立即询价",mainNav:"主导航",open:"打开导航菜单",close:"关闭导航菜单"},
  fr:{nav:{"/":"Accueil","/products":"Produits","/blog":"Actualités","/faq":"FAQ","/about":"Suivi de commande","/contact":"Contact","/inquiry":"Demander un devis"},quote:"Demander un devis",mainNav:"Navigation principale",open:"Ouvrir le menu",close:"Fermer le menu"},
  de:{nav:{"/":"Startseite","/products":"Produkte","/blog":"Branchenwissen","/faq":"FAQ","/about":"Bestellung verfolgen","/contact":"Kontakt","/inquiry":"Angebot anfordern"},quote:"Angebot anfordern",mainNav:"Hauptnavigation",open:"Menü öffnen",close:"Menü schließen"},
  es:{nav:{"/":"Inicio","/products":"Productos","/blog":"Blog","/faq":"Preguntas frecuentes","/about":"Seguimiento del pedido","/contact":"Contacto","/inquiry":"Solicitar cotización"},quote:"Solicitar cotización",mainNav:"Navegación principal",open:"Abrir menú",close:"Cerrar menú"},
  ar:{nav:{"/":"الرئيسية","/products":"المنتجات","/blog":"المقالات","/faq":"الأسئلة الشائعة","/about":"تتبع الطلب","/contact":"اتصل بنا","/inquiry":"طلب عرض سعر"},quote:"طلب عرض سعر",mainNav:"التنقل الرئيسي",open:"فتح القائمة",close:"إغلاق القائمة"},
  ru:{nav:{"/":"Главная","/products":"Продукция","/blog":"Блог","/faq":"Вопросы и ответы","/about":"Отследить заказ","/contact":"Контакты","/inquiry":"Запросить цену"},quote:"Запросить цену",mainNav:"Основная навигация",open:"Открыть меню",close:"Закрыть меню"},
  pt:{nav:{"/":"Início","/products":"Produtos","/blog":"Blog","/faq":"Perguntas frequentes","/about":"Rastrear pedido","/contact":"Contato","/inquiry":"Solicitar cotação"},quote:"Solicitar cotação",mainNav:"Navegação principal",open:"Abrir menu",close:"Fechar menu"}
};

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [locale, setLocale] = useState("en");
  const [aiLabels,setAiLabels] = useState<Partial<{nav:Record<string,string>;quote:string;mainNav:string;open:string;close:string}>|null>(null);
  useEffect(() => {
    const saved = document.cookie.match(/(?:^|; )youjiu-locale=([^;]+)/)?.[1];
    if (saved && labels[saved]) setLocale(saved);
  }, []);
  useEffect(() => { let active=true; setAiLabels(null); if(locale!=="en") { const query=new URLSearchParams({select:"translated_content",entity_type:"eq.site_content",entity_id:"eq.global.navigation",locale:`eq.${locale}`,status:"eq.published",limit:"1"}); void fetch(`${SUPABASE_URL}/rest/v1/site_translations?${query}`,{headers:{apikey:SUPABASE_KEY},cache:"no-store"}).then(r=>r.ok?r.json():[]).then(rows=>{if(active&&rows?.[0]?.translated_content)setAiLabels(rows[0].translated_content);}).catch(()=>{}); } return()=>{active=false;}; },[locale]);
  const baseText = labels[locale] || labels.en;
  const text = {...baseText,...aiLabels,nav:{...baseText.nav,...(aiLabels?.nav||{})}};
  return (
    <header className="site-header">
      <div className="container site-header-inner">
        <Link href="/" className="site-brand" aria-label="YOUJIU home" onClick={() => setMenuOpen(false)}>
          <Image src="/youjiu-logo.svg" alt="YOUJIU Intelligent Mobility" width={210} height={60} priority className="site-brand-logo" />
        </Link>
        <nav aria-label={text.mainNav} className="desktop-primary-nav">
          {navigationMenu.map(item => <Link key={item.name} href={item.href}>{text.nav[item.href] || item.name}</Link>)}
        </nav>
        <div className="site-header-actions">
          <SocialLinks variant="header" />
          <LanguageSwitcher />
          <Link href="/inquiry" className="header-quote-link">{text.quote} <span aria-hidden="true">↗</span></Link>
          <button type="button" className={`mobile-menu-toggle ${menuOpen ? "is-open" : ""}`} aria-label={menuOpen ? text.close : text.open} aria-expanded={menuOpen} aria-controls="mobile-primary-navigation" onClick={() => setMenuOpen(open => !open)}>
            <span /><span /><span />
          </button>
        </div>
      </div>
      <nav id="mobile-primary-navigation" aria-label={text.mainNav} className={`mobile-primary-nav ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <div className="mobile-primary-nav-inner">
          {navigationMenu.map(item => <Link key={item.name} href={item.href} tabIndex={menuOpen ? 0 : -1} onClick={() => setMenuOpen(false)}>{text.nav[item.href] || item.name}<span aria-hidden="true">↗</span></Link>)}
          <Link href="/inquiry" className="mobile-menu-quote" tabIndex={menuOpen ? 0 : -1} onClick={() => setMenuOpen(false)}>{text.quote.toUpperCase()} <span aria-hidden="true">↗</span></Link>
        </div>
      </nav>
      {menuOpen && <button type="button" className="mobile-menu-backdrop" aria-label={text.close} onClick={() => setMenuOpen(false)} />}
    </header>
  );
}
