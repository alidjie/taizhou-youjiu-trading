import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Header from "../../../../components/Header";
import Footer from "../../../../components/Footer";
import ProductMarketingSections from "../../../../components/ProductMarketingSections";
import ProductViewTracker from "../../../../components/ProductViewTracker";
import ProductGallery from "../../../../components/ProductGallery";
import ProductDetailInquiry from "../../../../components/ProductDetailInquiry";
import { productCategories } from "../../../../data/company";
import { getPublishedProduct, getPublishedProducts } from "../../../../lib/cms";
import { applyTranslation, getLocale, getPublishedTranslationLocales } from "../../../../lib/i18n";
import { productStaticCopy } from "../../../../lib/product-copy";

export const dynamic = "force-dynamic";
type PageProps = { params: Promise<{ category: string; slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
 const {category,slug}=await params;
 const rawProduct=await getPublishedProduct(category,slug);
 const locale=await getLocale();
 const product=rawProduct?await applyTranslation(locale,"product",rawProduct.id,rawProduct):null;
 if(!product)return {title:"Product not found | YOUJIU"};
 const availableLocales=await getPublishedTranslationLocales("product",rawProduct?.id||"");
 const isFallback=locale!=="en"&&!availableLocales.includes(locale);
 const canonicalPath=(isFallback||locale==="en"?"":"/"+locale)+"/products/"+category+"/"+slug;
 const languages:Record<string,string>={en:"https://www.almcp.com/products/"+category+"/"+slug,"x-default":"https://www.almcp.com/products/"+category+"/"+slug};
 for(const code of availableLocales)languages[code]="https://www.almcp.com/"+code+"/products/"+category+"/"+slug;
 return {title:product.seo_title||product.name+" | YOUJIU",description:product.seo_description||product.short_description||product.description||product.name+" from YOUJIU.",alternates:{canonical:canonicalPath,languages},robots:isFallback?{index:false,follow:true}:{index:true,follow:true},openGraph:{title:product.seo_title||product.name,description:product.seo_description||product.short_description||product.description||"",images:product.hero_image||product.image?[product.hero_image||product.image||""]:[]}};
}

function specIcon(index:number){return ["⚡","▣","↗","◉","◈","✓"][index%6];}

export default async function ProductDetailPage({params}:PageProps){
 const {category,slug}=await params;
 const locale=await getLocale();
 const [rawProduct,rawCategoryInfo,uiCopy,rawRelated]=await Promise.all([
  getPublishedProduct(category,slug),
  Promise.resolve(productCategories.find(item=>item.id===category)),
  applyTranslation(locale,"site_content","product.detail.ui",productStaticCopy),
  getPublishedProducts(category)
 ]);
 const product=rawProduct?await applyTranslation(locale,"product",rawProduct.id,rawProduct):null;
 const categoryInfo=rawCategoryInfo?await applyTranslation(locale,"category",rawCategoryInfo.id,rawCategoryInfo):null;
 if(!product||!categoryInfo)notFound();
 const availableLocales=await getPublishedTranslationLocales("product",product.id);
 const isFallback=locale!=="en"&&!availableLocales.includes(locale);
 const images=Array.from(new Set([product.hero_image,product.image,...(product.gallery||[])].filter((value):value is string=>Boolean(value))));
 const specifications=product.specifications&&typeof product.specifications==="object"?Object.entries(product.specifications).filter(([,value])=>String(value??"").trim()):[];
 const features=product.features||[];
 const related=rawRelated.filter(item=>item.id!==product.id).slice(0,3);
 const translatedRelated=await Promise.all(related.map(item=>applyTranslation(locale,"product",item.id,item)));
 const enquiryTitle=String(locale)==="zh"?"对 "+product.name+" 感兴趣？":"Interested in "+product.name+"?";
 const submitLabel=String(locale)==="zh"?"发送询价":"Send Inquiry";
 return <><Header/><main className="min-h-screen bg-[#080f1b] text-white">
  <ProductViewTracker product={{id:product.id,slug:product.slug,name:product.name,model_code:product.model_code,category:product.category,image:product.image,hero_image:product.hero_image}}/>
  <div className="container pb-8 pt-7">
   {isFallback&&<p lang="en" className="mb-5 border-l-2 border-[#a3e635] pl-4 text-sm text-slate-300">{uiCopy.fallbackNotice}</p>}
   <nav className="mb-6 text-[10px] font-semibold uppercase tracking-wider text-slate-500"><Link href="/products" className="hover:text-[#a3e635]">{uiCopy.breadcrumb}</Link><span className="mx-2">/</span><Link href={"/products/"+category} className="hover:text-[#a3e635]">{categoryInfo.name}</Link><span className="mx-2">/</span><span className="text-slate-400">{product.model_code||product.name}</span></nav>
   <section className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-8">
    <ProductGallery images={images} name={product.name} placeholder={uiCopy.imagesPlaceholder}/>
    <div className="min-w-0">
     <div className="mb-3 inline-flex rounded-full border border-[#a3e635]/30 bg-[#a3e635]/10 px-3 py-1 text-[9px] font-black uppercase tracking-[.16em] text-[#a3e635]">{product.model_code||categoryInfo.name}</div>
     <h1 className="text-3xl font-black leading-tight text-white md:text-4xl">{product.name}</h1>
     <p className="mt-4 whitespace-pre-line text-xs leading-6 text-slate-400">{product.short_description||product.description}</p>
     {specifications.length>0&&<div className="mt-6"><h2 className="mb-3 text-[11px] font-black uppercase tracking-[.16em] text-white">{uiCopy.specificationsTitle}</h2><div className="grid grid-cols-2 gap-2">{specifications.slice(0,6).map(([label,value],index)=><div key={label} className="flex min-w-0 items-center gap-2 rounded-md border border-white/10 bg-[#101c2b] px-3 py-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#a3e635]/10 text-xs text-[#a3e635]">{specIcon(index)}</span><div className="min-w-0"><div className="truncate text-[8px] font-bold uppercase tracking-wider text-slate-500">{label}</div><div className="mt-1 truncate text-[10px] font-extrabold text-slate-100">{value}</div></div></div>)}</div></div>}
     {features.length>0&&<div className="mt-6"><h2 className="mb-3 text-[11px] font-black uppercase tracking-[.16em] text-white">{uiCopy.keyFeatures}</h2><ul className="space-y-2">{features.slice(0,8).map((feature,index)=><li key={index} className="flex gap-2.5 text-[10px] leading-5 text-slate-400"><span className="mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#a3e635]/60 text-[8px] text-[#a3e635]">✓</span><span>{feature}</span></li>)}</ul></div>}
     {product.certifications&&product.certifications.length>0&&<div className="mt-5 flex flex-wrap gap-2">{product.certifications.map((item,index)=><span key={index} className="rounded border border-white/10 px-2 py-1 text-[9px] text-slate-400">{item}</span>)}</div>}
     <Link href="#product-inquiry" className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#a3e635] px-5 py-3 text-[10px] font-black uppercase tracking-wider text-[#07111f] transition hover:bg-[#b7f34c]">{uiCopy.requestQuote}<span>↗</span></Link>
    </div>
   </section>
  </div>
  <ProductMarketingSections blocks={product.marketing_blocks} copy={uiCopy}/>
  <section id="product-inquiry" className="border-y border-white/5 bg-[#0d1725] py-12 md:py-16"><div className="container grid items-start gap-9 lg:grid-cols-[.82fr_1.18fr] lg:gap-14">
   <div className="pt-2"><div className="mb-4 text-[10px] font-black tracking-[.2em] text-[#a3e635]">{uiCopy.enquiryEyebrow}</div><h2 className="text-3xl font-black leading-tight md:text-4xl">{enquiryTitle}</h2><p className="mt-5 text-xs leading-6 text-slate-400">{uiCopy.enquiryBody}</p><ul className="mt-6 space-y-3">{[String(locale)==="zh"?"获取目标市场适配的车型与配置建议":"Model and configuration recommendations for your target market",String(locale)==="zh"?"确认批量采购及 OEM / ODM 合作要求":"Bulk purchasing and OEM / ODM requirements",String(locale)==="zh"?"出口文件、交付周期及物流方案":"Export documentation, lead time and logistics"].map((item,index)=><li key={index} className="flex gap-3 text-[10px] leading-5 text-slate-400"><span className="text-[#a3e635]">✓</span>{item}</li>)}</ul></div>
   <ProductDetailInquiry category={category} productName={product.name} title={uiCopy.enquiryTitle} submitLabel={submitLabel} locale={locale}/>
  </div></section>
  {translatedRelated.length>0&&<section className="container py-12 md:py-16"><div className="mb-7 flex items-end justify-between"><div><div className="mb-2 text-[10px] font-black tracking-[.2em] text-[#a3e635]">YOUJIU COLLECTION</div><h2 className="text-2xl font-black md:text-3xl">{String(locale)==="zh"?"相关产品":"Related Products"} <span className="text-[#a3e635]">{String(locale)==="zh"?"相关产品":""}</span></h2></div><Link href={"/products/"+category} className="text-[10px] font-bold text-slate-400 transition hover:text-[#a3e635]">{String(locale)==="zh"?"查看全部":"View All"} ↗</Link></div>
   <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{translatedRelated.map(item=><Link key={item.id} href={"/products/"+item.category+"/"+item.slug} className="group overflow-hidden rounded-lg border border-white/10 bg-[#0b1726] transition hover:-translate-y-1 hover:border-[#a3e635]/60"><div className="relative flex aspect-[16/10] items-center justify-center bg-[#111d2d] p-3">{(item.hero_image||item.image)?<img src={item.hero_image||item.image||""} alt={item.name} loading="lazy" className="h-full w-full object-contain transition-transform group-hover:scale-[1.03]"/>:<span className="text-[9px] text-slate-600">YOUJIU</span>}<span className="absolute left-3 top-3 rounded-full bg-[#a3e635] px-2 py-1 text-[8px] font-black text-[#07111f]">YOUJIU</span></div><div className="p-4"><h3 className="line-clamp-2 min-h-10 text-sm font-black text-white">{item.name}</h3><p className="mt-2 line-clamp-2 min-h-9 text-[10px] leading-5 text-slate-400">{item.short_description||item.description}</p><div className="mt-4 flex justify-between border-t border-white/10 pt-3 text-[9px] font-bold text-slate-300"><span>{String(locale)==="zh"?"查看详情":"View Details"}</span><span className="text-[#a3e635]">↗</span></div></div></Link>)}</div>
  </section>}
 </main><Footer/></>;
}
