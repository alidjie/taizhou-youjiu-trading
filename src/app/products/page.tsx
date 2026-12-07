import Header from "../../components/Header";
import Footer from "../../components/Footer";
import ProductsCatalog from "../../components/ProductsCatalog";
import { productCategories } from "../../data/company";
import { getCmsBlock, getPublishedProducts } from "../../lib/cms";
import { applyTranslation, getLocale } from "../../lib/i18n";

export const dynamic = "force-dynamic";

export default async function Products() {
  const locale = await getLocale();
  const [heroBlock, rawProducts] = await Promise.all([
    getCmsBlock("products.hero"),
    getPublishedProducts()
  ]);

  const [heroContent, products, localizedCategories] = await Promise.all([
    applyTranslation(locale, "site_content", "products.hero", heroBlock?.content || {}),
    Promise.all(rawProducts.map(product => applyTranslation(locale, "product", product.id, product))),
    Promise.all(productCategories.map(category => applyTranslation(locale, "category", category.id, category)))
  ]);

  const hero = {
    eyebrow: "PRODUCT PORTFOLIO",
    headline: "PRODUCTS & SYSTEMS",
    body: "Explore our electric mobility and industrial component ranges for wholesale, distribution and OEM applications.",
    ...heroContent
  };

  return <>
    <Header />
    <main className="min-h-screen bg-[#07111f]">
      <section className="border-b border-white/10 bg-[#07111f] py-16 text-white md:py-20">
        <div className="container">
          <div className="eyebrow mb-4 !text-[#a3e635]">{hero.eyebrow}</div>
          <h1 className="whitespace-pre-line text-5xl font-black tracking-tight md:text-6xl">{hero.headline}</h1>
          <p className="mt-5 max-w-2xl whitespace-pre-line leading-7 text-slate-400">{hero.body}</p>
        </div>
      </section>
      <ProductsCatalog
        products={products.map(product => ({
          id: product.id,
          slug: product.slug,
          name: product.name,
          model_code: product.model_code,
          category: product.category,
          image: product.image,
          hero_image: product.hero_image,
          short_description: product.short_description,
          description: product.description,
          specifications: product.specifications
        }))}
        categories={localizedCategories.map(category => ({ id: category.id, name: category.name }))}
      />
    </main>
    <Footer />
  </>;
}
