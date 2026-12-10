import type { MetadataRoute } from "next";
import { getPublishedProducts, getPublishedBlogSitemapPosts, getPublishedFAQSitemapItems } from "../lib/cms";

const baseUrl = "https://www.almcp.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes = ["/", "/products", "/products/electric-motorcycles", "/products/electric-bicycles", "/products/electric-motors", "/products/suspension-systems", "/about", "/contact", "/inquiry", "/blog", "/faq"];
  const staticEntries: MetadataRoute.Sitemap = routes.map((route, index) => ({
    url: `${baseUrl}${route === "/" ? "" : route}`,
    changeFrequency: route === "/" || route.startsWith("/products") || route === "/blog" ? "weekly" : "monthly",
    priority: index === 0 ? 1 : route === "/blog" ? 0.85 : route.startsWith("/products") ? 0.85 : 0.7
  }));
  const products = await getPublishedProducts();
  const productEntries: MetadataRoute.Sitemap = products.map(product => ({
    url: `${baseUrl}/products/${product.category}/${product.slug}`,
    lastModified: product.updated_at ? new Date(product.updated_at) : undefined,
    changeFrequency: "weekly",
    priority: product.featured ? 0.85 : 0.7
  }));
  const posts = await getPublishedBlogSitemapPosts();
  const blogEntries: MetadataRoute.Sitemap = posts.map(post => ({
    url: `${baseUrl}/blog/${post.slug}`,
    lastModified: post.updated_at ? new Date(post.updated_at) : undefined,
    changeFrequency: "monthly",
    priority: post.featured ? 0.8 : 0.65
  }));
  const faqs = await getPublishedFAQSitemapItems();
  const faqEntries: MetadataRoute.Sitemap = faqs.map(item => ({
    url: `${baseUrl}${item.locale === "en" ? "" : `/${item.locale}`}/faq/${item.slug}`,
    lastModified: item.updated_at ? new Date(item.updated_at) : undefined,
    changeFrequency: "monthly",
    priority: 0.6
  }));
  // Only canonical English URLs are listed until translated content is actually published.
  return [...staticEntries, ...productEntries, ...blogEntries, ...faqEntries];
}
