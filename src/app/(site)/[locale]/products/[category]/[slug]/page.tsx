import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductDetailTemplate from "@/components/ProductDetailTemplate";
import { productCategories } from "@/data/company";
import { getPublishedProduct } from "@/lib/cms";
import { applyTranslation, getLocale } from "@/lib/i18n";

type PageProps = { params: Promise<{ locale: string; category: string; slug: string }> };
const SITE_URL = "https://www.almcp.com";

function safeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}
function faqItems(blocks: NonNullable<Awaited<ReturnType<typeof getPublishedProduct>>>["marketing_blocks"]) {
  return (blocks || []).filter(block => block.type === "faq" && block.enabled !== false).flatMap(block =>
    (block.content.items || "").split("\n").map(line => line.split("|").map(part => part.trim())).filter(parts => parts[0] && parts[1])
  );
}
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { category, slug, locale: requestedLocale } = await params;
  const rawProduct = await getPublishedProduct(category, slug);
  const product = rawProduct ? await applyTranslation(await getLocale(requestedLocale), "product", rawProduct.id, rawProduct) : null;
  if (!product) return { title: "Product not found | YOUJIU", robots: { index: false, follow: false } };
  const title = product.seo_title || `${product.name} | Electric Motorcycle | YOUJIU`;
  const description = product.seo_description || product.short_description || product.description || `${product.name} from YOUJIU. Contact us for wholesale, OEM and ODM sourcing.`;
  const canonical = `${SITE_URL}/${requestedLocale}/products/${category}/${slug}`;
  const image = product.hero_image || product.image || "";
  return {
    title, description,
    alternates: { canonical },
    openGraph: { type: "website", url: canonical, title, description, siteName: "YOUJIU", images: image ? [{ url: image, alt: product.name }] : [] },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : [] },
    robots: { index: true, follow: true }
  };
}

export default async function ProductDetailPage({ params }: PageProps) {
  const { category, slug, locale: requestedLocale } = await params;
  const locale = await getLocale(requestedLocale);
  const [rawProduct, rawCategoryInfo] = await Promise.all([
    getPublishedProduct(category, slug),
    Promise.resolve(productCategories.find(item => item.id === category))
  ]);
  const product = rawProduct ? await applyTranslation(locale, "product", rawProduct.id, rawProduct) : null;
  const categoryInfo = rawCategoryInfo ? await applyTranslation(locale, "category", rawCategoryInfo.id, rawCategoryInfo) : null;
  if (!product || !categoryInfo) notFound();

  const image = product.hero_image || product.image;
  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    model: product.model_code || undefined,
    category: categoryInfo.name,
    description: product.description || product.short_description || undefined,
    image: image ? [image, ...(product.gallery || [])] : undefined,
    brand: { "@type": "Brand", name: "YOUJIU" },
    manufacturer: { "@type": "Organization", name: "YOUJIU", url: SITE_URL },
    additionalProperty: Object.entries(product.specifications || {}).filter(([,value]) => value !== null && value !== undefined && String(value).trim()).map(([name,value]) => ({
      "@type": "PropertyValue", name, value: String(value)
    }))
  };
  const faqs = faqItems(product.marketing_blocks);
  const faqSchema = faqs.length ? {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(([question,answer]) => ({
      "@type": "Question", name: question,
      acceptedAnswer: { "@type": "Answer", text: answer }
    }))
  } : null;
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL + "/" + requestedLocale },
      { "@type": "ListItem", position: 2, name: "Products", item: SITE_URL + "/" + requestedLocale + "/products" },
      { "@type": "ListItem", position: 3, name: categoryInfo.name, item: SITE_URL + "/" + requestedLocale + "/products/" + category },
      { "@type": "ListItem", position: 4, name: product.name, item: SITE_URL + "/" + requestedLocale + "/products/" + category + "/" + slug }
    ]
  };

  return <>
    <Header/>
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(productSchema) }}/>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbSchema) }}/>
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqSchema) }}/>}
      <ProductDetailTemplate product={product} blocks={product.marketing_blocks}/>
    </main>
    <Footer/>
  </>;
}
