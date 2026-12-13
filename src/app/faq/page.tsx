import type { Metadata } from "next";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import FAQContent from "../../components/FAQContent";
import { getPublishedFAQs } from "../../lib/cms";
import { applyTranslation, getLocale, getPublishedTranslationLocales, SUPPORTED_LOCALES } from "../../lib/i18n";
import { faqListStaticCopy } from "../../lib/faq-list-copy";

const siteUrl = "https://www.almcp.com";
const copy: Record<string, {title:string;description:string;eyebrow:string;heading:string;intro:string;support:string;subheading:string;empty:string;emptyBody:string;contact:string;fallback:string}> = {
  en:{title:"Electric Mobility Buyer FAQs",description:"Answers for global importers, distributors and OEM buyers of electric motorcycles, e-bikes, BLDC motors and motorcycle suspension systems.",eyebrow:"YOUJIU BUYER KNOWLEDGE CENTRE",heading:"Frequently Asked Questions",intro:"Practical answers to common sourcing, technical, certification, battery, logistics and after-sales questions from electric mobility importers, distributors and OEM partners.",support:"BUYER SUPPORT",subheading:"Answers before you place an order",empty:"FAQ articles are being prepared",emptyBody:"Contact our team for product specifications, sourcing requirements and export documentation questions.",contact:"CONTACT SALES",fallback:"This FAQ content is currently available in English. The localized version is being prepared."},
  zh:{title:"电动出行采购常见问题",description:"面向电动摩托车、电动自行车、BLDC电机及悬挂系统进口商、经销商和OEM买家的采购与技术解答。",eyebrow:"YOUJIU 买家知识中心",heading:"常见问题",intro:"为电动出行产品进口商、经销商及OEM合作伙伴提供采购、技术、认证、电池、物流和售后方面的实用解答。",support:"买家支持",subheading:"下单前先了解这些问题",empty:"常见问题正在整理中",emptyBody:"如需产品规格、采购方案或出口单证方面的帮助，请联系我们。",contact:"联系销售团队",fallback:"该问题目前仅提供英文版本，本地化内容正在准备中。"},
  fr:{title:"FAQ pour les acheteurs de mobilité électrique",description:"Réponses aux questions des importateurs, distributeurs et acheteurs OEM de motos électriques, vélos électriques, moteurs BLDC et suspensions.",eyebrow:"CENTRE DE CONNAISSANCES YOUJIU",heading:"Questions fréquentes",intro:"Des réponses pratiques sur l'approvisionnement, la technique, la conformité, les batteries, la logistique et le service après-vente.",support:"ASSISTANCE ACHETEURS",subheading:"Les réponses avant de passer commande",empty:"Les articles FAQ sont en préparation",emptyBody:"Contactez notre équipe pour les spécifications, l'approvisionnement et les documents d'exportation.",contact:"CONTACTER LES VENTES",fallback:"Ce contenu FAQ est actuellement disponible en anglais. La version localisée est en préparation."},
  de:{title:"Häufige Fragen für Käufer von Elektromobilität",description:"Antworten für Importeure, Händler und OEM-Käufer von Elektromotorrädern, E-Bikes, BLDC-Motoren und Fahrwerkskomponenten.",eyebrow:"YOUJIU WISSENSCENTER",heading:"Häufig gestellte Fragen",intro:"Praktische Antworten zu Beschaffung, Technik, Zertifizierung, Batterien, Logistik und Kundendienst.",support:"KÄUFERSERVICE",subheading:"Antworten vor Ihrer Bestellung",empty:"FAQ-Beiträge werden vorbereitet",emptyBody:"Kontaktieren Sie uns für Produktspezifikationen, Beschaffung und Exportdokumente.",contact:"VERTRIEB KONTAKTIEREN",fallback:"Dieser FAQ-Inhalt ist derzeit auf Englisch verfügbar. Die lokalisierte Version wird vorbereitet."},
  es:{title:"Preguntas frecuentes para compradores de movilidad eléctrica",description:"Respuestas para importadores, distribuidores y compradores OEM de motocicletas eléctricas, bicicletas eléctricas, motores BLDC y suspensiones.",eyebrow:"CENTRO DE CONOCIMIENTO YOUJIU",heading:"Preguntas frecuentes",intro:"Respuestas prácticas sobre abastecimiento, aspectos técnicos, certificación, baterías, logística y servicio posventa.",support:"ASISTENCIA AL COMPRADOR",subheading:"Respuestas antes de realizar un pedido",empty:"Estamos preparando los artículos de preguntas frecuentes",emptyBody:"Contacte con nuestro equipo para consultar especificaciones, abastecimiento y documentación de exportación.",contact:"CONTACTAR CON VENTAS",fallback:"Este contenido está disponible actualmente en inglés. La versión localizada está en preparación."},
  ar:{title:"الأسئلة الشائعة لمشتري التنقل الكهربائي",description:"إجابات للمستوردين والموزعين ومشتري OEM للدراجات النارية والدراجات الكهربائية ومحركات BLDC وأنظمة التعليق.",eyebrow:"مركز معرفة عملاء YOUJIU",heading:"الأسئلة الشائعة",intro:"إجابات عملية حول التوريد والجوانب الفنية والشهادات والبطاريات والخدمات اللوجستية وما بعد البيع.",support:"دعم المشترين",subheading:"إجابات قبل تقديم طلب الشراء",empty:"يجري إعداد مقالات الأسئلة الشائعة",emptyBody:"تواصل مع فريقنا للحصول على المواصفات ومتطلبات التوريد ومستندات التصدير.",contact:"تواصل مع المبيعات",fallback:"هذا المحتوى متاح حاليًا باللغة الإنجليزية. يجري إعداد النسخة المحلية."},
  ru:{title:"Часто задаваемые вопросы о электротранспорте",description:"Ответы для импортеров, дистрибьюторов и OEM-покупателей электрических мотоциклов, электровелосипедов, двигателей BLDC и подвесок.",eyebrow:"БАЗА ЗНАНИЙ YOUJIU",heading:"Часто задаваемые вопросы",intro:"Практические ответы по закупкам, техническим вопросам, сертификации, аккумуляторам, логистике и послепродажному обслуживанию.",support:"ПОДДЕРЖКА ПОКУПАТЕЛЕЙ",subheading:"Ответы перед оформлением заказа",empty:"Раздел FAQ готовится",emptyBody:"Свяжитесь с нашей командой по вопросам спецификаций, закупок и экспортных документов.",contact:"СВЯЗАТЬСЯ С ОТДЕЛОМ ПРОДАЖ",fallback:"В настоящее время этот материал FAQ доступен на английском языке. Локализованная версия готовится."},
  pt:{title:"Perguntas frequentes para compradores de mobilidade elétrica",description:"Respostas para importadores, distribuidores e compradores OEM de motocicletas elétricas, bicicletas elétricas, motores BLDC e suspensões.",eyebrow:"CENTRO DE CONHECIMENTO YOUJIU",heading:"Perguntas frequentes",intro:"Respostas práticas sobre fornecimento, questões técnicas, certificação, baterias, logística e pós-venda.",support:"SUPORTE AO COMPRADOR",subheading:"Respostas antes de fazer um pedido",empty:"Os artigos de perguntas frequentes estão sendo preparados",emptyBody:"Entre em contato com nossa equipe para obter especificações, requisitos de fornecimento e documentos de exportação.",contact:"FALAR COM VENDAS",fallback:"Este conteúdo de FAQ está disponível atualmente em inglês. A versão localizada está sendo preparada."}
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const [baseText, uiText] = await Promise.all([Promise.resolve(copy[locale] || copy.en), applyTranslation(locale, "site_content", "faq.list.ui", faqListStaticCopy)]);
  const text = { ...baseText, ...uiText };
  const englishItems = await getPublishedFAQs("en");
  const availability = await Promise.all(englishItems.map(async item => ({
    id: item.id,
    locales: await getPublishedTranslationLocales("faq", item.id)
  })));
  const isFallback = locale !== "en" && availability.some(item => !item.locales.includes(locale));
  const path = locale === "en" || isFallback ? "/faq" : `/${locale}/faq`;
  const languages: Record<string,string> = { en: `${siteUrl}/faq`, "x-default": `${siteUrl}/faq` };
  for (const code of SUPPORTED_LOCALES.filter(value => value !== "en")) {
    if (availability.length && availability.every(item => item.locales.includes(code))) languages[code] = `${siteUrl}/${code}/faq`;
  }
  return {
    title: text.title,
    description: text.description,
    alternates: { canonical: `${siteUrl}${path}`, languages },
    robots: isFallback ? { index:false, follow:true } : { index:true, follow:true },
    openGraph: { type:"website", url:`${siteUrl}${path}`, title:text.title, description:text.description, siteName:"YOUJIU" }
  };
}

export default async function FAQPage() {
  const locale = await getLocale();
  const [baseText, uiText] = await Promise.all([Promise.resolve(copy[locale] || copy.en), applyTranslation(locale, "site_content", "faq.list.ui", faqListStaticCopy)]);
  const text = { ...baseText, ...uiText };
  const englishItems = await getPublishedFAQs("en");
  const localizedRows = await Promise.all(englishItems.map(async item => {
    const [translated, availableLocales] = await Promise.all([
      applyTranslation(locale, "faq", item.id, item),
      getPublishedTranslationLocales("faq", item.id)
    ]);
    return { item: translated, isFallback: locale !== "en" && !availableLocales.includes(locale) };
  }));
  const items = localizedRows.map(row => row.item);
  const isFallback = localizedRows.some(row => row.isFallback);
  const faqSchema = {
    "@context":"https://schema.org",
    "@type":"FAQPage",
    "inLanguage":isFallback ? "en" : locale,
    "mainEntity":items.map(item=>({"@type":"Question",name:item.question,acceptedAnswer:{"@type":"Answer",text:item.answer}}))
  };
  return <><Header/><main className="min-h-screen bg-[#f7f8f6] text-[#101923]">
    {items.length>0&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(faqSchema).replace(/</g,"\\u003c")}}/>}
    <section className="bg-[#101923] text-white px-5 md:px-8 py-16 md:py-24"><div className="max-w-6xl mx-auto">
      <div className="text-[10px] tracking-[.25em] text-[#b8ed36] font-black">{text.eyebrow}</div>
      <h1 className="text-4xl md:text-6xl font-black tracking-tight mt-4">{text.heading}</h1>
      <p className="max-w-3xl text-slate-300 text-base md:text-lg leading-8 mt-6">{text.intro}</p>
      {isFallback&&<p lang="en" className="mt-5 border-l-2 border-[#b8ed36] pl-4 text-sm text-slate-300">{text.fallback}</p>}
    </div></section>
    <section className="max-w-6xl mx-auto px-5 md:px-8 py-14 md:py-20">
      <div className="flex flex-wrap justify-between items-end gap-4 mb-10"><div><div className="text-[10px] tracking-widest text-[#7ca51c] font-black">{text.support}</div><h2 className="text-2xl md:text-3xl font-black mt-2">{text.subheading}</h2></div><p className="text-xs text-slate-500">{items.length}</p></div>
      {items.length?<FAQContent items={items}/>:<div className="bg-white border border-slate-200 p-10 text-center"><h2 className="font-black text-xl">{text.empty}</h2><p className="text-sm text-slate-500 mt-3">{text.emptyBody}</p><a href="/inquiry" className="inline-flex mt-6 bg-[#101923] text-white px-6 py-3 text-xs font-bold">{text.contact}</a></div>}
      <p className="max-w-4xl mx-auto text-[11px] text-slate-400 leading-6 mt-10" lang="en">Regulatory and certification information is general guidance, not legal advice or a certification statement. Requirements depend on the destination country, vehicle classification, product configuration and shipment date. Confirm current rules with the relevant authority and qualified local specialists before importing.</p>
    </section>
  </main><Footer/></>;
}
