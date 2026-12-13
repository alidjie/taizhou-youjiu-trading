import type { Metadata } from "next";
import Link from "next/link";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import { getPublishedBlogPostCards, getPublishedBlogPostCount, getPublishedBlogCategories } from "../../lib/cms";
import { applyTranslation, getLocale } from "../../lib/i18n";
import { publicCopy } from "../../lib/public-copy";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = publicCopy(locale);
  return { title: t.blogTitle, description: t.blogDescription, alternates: { canonical: locale === "en" ? "/blog" : `/${locale}/blog` } };
}
export const dynamic="force-dynamic";

export default async function BlogIndex({searchParams}:{searchParams:Promise<{page?:string;category?:string}>}) {
  const params=await searchParams;
  const page=Math.max(1,Number(params.page)||1);
  const category=params.category||"";
  const locale=await getLocale();
  const t=publicCopy(locale);
  const pageSize=12;
  const [visible,total,categories]=await Promise.all([
    getPublishedBlogPostCards(pageSize,(page-1)*pageSize,category||undefined),
    getPublishedBlogPostCount(category||undefined),
    getPublishedBlogCategories()
  ]);
  const totalPages=Math.max(1,Math.ceil(total/pageSize));
  const [posts,localizedCategories]=await Promise.all([
    Promise.all(visible.map(post=>applyTranslation(locale,"blog",post.id,post))),
    Promise.all(categories.map(async category=>({source:category,localized:await applyTranslation(locale,"blog_category",category,{name:category})})))
  ]);
  return <><Header/><main className="min-h-screen">
    <section className="bg-[#101923] text-white py-20"><div className="container"><div className="eyebrow !text-[#b8ed36] mb-4">{t.blogEyebrow}</div><h1 className="text-5xl md:text-6xl font-black">{t.blogTitle}</h1><p className="text-slate-300 max-w-2xl leading-8 mt-6">{t.blogDescription}</p></div></section>
    <section className="container py-16">
      <div className="flex flex-wrap gap-2 mb-9"><Link href="/blog" className={`px-4 py-2 text-xs font-bold border ${!category?"bg-[#101923] text-white":"border-slate-300"}`}>{t.allTopics}</Link>{localizedCategories.map(item=><Link key={item.source} href={`/blog?category=${encodeURIComponent(item.source)}`} className={`px-4 py-2 text-xs font-bold border ${category===item.source?"bg-[#101923] text-white":"border-slate-300"}`}>{item.localized.name}</Link>)}</div>
      {posts.length?<div className="grid md:grid-cols-2 lg:grid-cols-3 gap-7">{posts.map(post=><article key={post.id} className="border border-slate-200 bg-white group"><Link href={`/blog/${post.slug}`} className="block">{(post.cover_image||post.image)&&<div className="aspect-[16/10] overflow-hidden bg-slate-100"><img src={post.cover_image||post.image||""} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"/></div>}<div className="p-6"><div className="flex gap-3 items-center text-[10px] tracking-widest uppercase text-slate-500"><span className="text-[#789b1e] font-black">{post.category}</span><span>{post.published_at?new Date(post.published_at).toLocaleDateString(locale):""}</span></div><h2 className="text-xl font-black leading-snug mt-4 group-hover:text-[#6f9217]">{post.title}</h2><p className="text-sm text-slate-500 leading-7 mt-3 line-clamp-3">{post.excerpt}</p><span className="inline-block mt-6 text-[10px] font-black tracking-widest">{t.readArticle}</span></div></Link></article>)}</div>:<div className="border border-dashed border-slate-300 p-16 text-center text-slate-500">{t.comingSoon}</div>}
      {totalPages>1&&<nav aria-label="Blog pagination" className="flex justify-center gap-3 mt-12">{page>1&&<Link className="border px-4 py-3 text-xs font-bold" href={`/blog?page=${page-1}${category?"&category="+encodeURIComponent(category):""}`}>{t.previous}</Link>}<span className="px-4 py-3 text-xs text-slate-500">{t.page} {page} / {totalPages}</span>{page<totalPages&&<Link className="border px-4 py-3 text-xs font-bold" href={`/blog?page=${page+1}${category?"&category="+encodeURIComponent(category):""}`}>{t.next}</Link>}</nav>}
    </section>
  </main><Footer/></>;
}
