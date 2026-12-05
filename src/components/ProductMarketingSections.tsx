import Link from "@/components/LocaleLink";
import type { CmsMarketingBlock } from "@/lib/cms";

type Props = { blocks?: CmsMarketingBlock[] | null; productName?: string; productCategory?: string };
type Entry = { title: string; description: string; image?: string };
function entries(value?: string): Entry[] {
  return (value || "").split("\n").map(line => line.trim()).filter(Boolean).map(line => {
    const parts = line.split("|").map(part => part.trim());
    return { title: parts[0] || "", description: parts[1] || "", image: parts[2] || "" };
  }).filter(item => item.title || item.description);
}
function safeUrl(value?: string) {
  const url = (value || "").trim();
  return url.startsWith("https://") || url.startsWith("http://") || url.startsWith("/") ? url : "";
}
function videoEmbed(value?: string) {
  try {
    const parsed = new URL(value || "");
    if (parsed.hostname === "youtu.be") return "https://www.youtube-nocookie.com/embed/" + parsed.pathname.slice(1);
    if (parsed.hostname.endsWith("youtube.com")) {
      const id = parsed.searchParams.get("v");
      if (id) return "https://www.youtube-nocookie.com/embed/" + id;
      if (parsed.pathname.startsWith("/embed/")) return "https://www.youtube-nocookie.com" + parsed.pathname;
    }
    if (parsed.hostname.endsWith("vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      if (id && /^\d+$/.test(id)) return "https://player.vimeo.com/video/" + id;
    }
  } catch {}
  return "";
}
function Heading({ eyebrow, title, body }: { eyebrow?: string; title?: string; body?: string }) {
  return <div className="mb-7 max-w-3xl">
    {eyebrow && <div className="mb-3 text-[10px] font-black uppercase tracking-[.22em] text-[#729D25]">{eyebrow}</div>}
    {title && <h2 className="text-2xl font-black tracking-tight text-[#07111F] sm:text-3xl">{title}</h2>}
    {body && <p className="mt-4 text-sm leading-7 text-slate-600">{body}</p>}
  </div>;
}
export default function ProductMarketingSections({ blocks, productName = "", productCategory = "electric-motorcycles" }: Props) {
  const visible = (blocks || []).filter(block => block.enabled !== false).sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0));
  if (!visible.length) return null;
  const inquiry = `/inquiry?category=${encodeURIComponent(productCategory)}&product=${encodeURIComponent(productName)}`;
  return <div className="product-marketing-content">
    {visible.map(block => {
      const c = block.content || {};
      const items = entries(c.items);
      const title = c.title || "";
      const body = c.body || "";
      const image = safeUrl(c.image_url);
      if (block.type === "story") return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16"><div className="rounded-2xl bg-[#07111F] p-7 text-white sm:p-10"><div className="max-w-4xl">{c.eyebrow && <div className="mb-3 text-[10px] font-black tracking-[.2em] text-[#A3E635]">{c.eyebrow}</div>}{title && <h2 className="text-2xl font-black sm:text-3xl">{title}</h2>}{body && <div className="mt-5 whitespace-pre-line text-sm leading-8 text-slate-300">{body}</div>}</div></div></section>;
      if (block.type === "image_text") return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><div className="grid items-center gap-8 md:grid-cols-2">{image && <img src={image} alt={c.image_alt || title || "Product detail"} loading="lazy" className={`w-full rounded-2xl border border-slate-200 bg-slate-50 object-contain ${c.image_position === "right" ? "md:order-2" : ""}`}/>}<div className={c.image_position === "right" ? "md:order-1" : ""}><Heading eyebrow={c.eyebrow} title={title} body={body}/></div></div></section>;
      if (block.type === "feature_grid" || block.type === "applications") return <section key={block.id} className="bg-[#F7F9F6] py-12 sm:py-16"><div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow} title={title} body={body}/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((item,index)=><article key={index} className="overflow-hidden rounded-xl border border-slate-200 bg-white">{safeUrl(item.image) && <img src={safeUrl(item.image)} alt={item.title} loading="lazy" className="aspect-[16/9] w-full object-cover"/>}<div className="p-5"><div className="text-[10px] font-black tracking-widest text-[#729D25]">{String(index+1).padStart(2,"0")}</div><h3 className="mt-2 font-black">{item.title}</h3>{item.description && <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>}</div></article>)}</div></div></section>;
      if (block.type === "spec_highlights" || block.type === "configuration" || block.type === "supply_capability") return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow} title={title} body={body}/><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((item,index)=><div key={index} className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"><span className="text-xs font-medium text-slate-500">{item.title}</span><span className="text-right text-sm font-black text-[#07111F]">{item.description}</span></div>)}</div></section>;
      if (block.type === "comparison_table") {
        const headers = (c.headers || "").split("|").map(part => part.trim()).filter(Boolean);
        return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow} title={title} body={body}/><div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[560px] border-collapse text-sm"><thead><tr>{headers.map((header,index)=><th key={index} className="bg-[#07111F] p-4 text-left font-bold text-white">{header}</th>)}</tr></thead><tbody>{items.map((item,index)=><tr key={index} className="border-t border-slate-200">{[item.title,...item.description.split("|").map(value=>value.trim())].map((cell,i)=><td key={i} className="p-4 text-slate-700">{cell}</td>)}</tr>)}</tbody></table></div></section>;
      }
      if (block.type === "gallery") return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow || "PRODUCT GALLERY"} title={title || "Product Details"} body={body}/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((item,index)=>safeUrl(item.title) && <figure key={index} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"><img src={safeUrl(item.title)} alt={item.description || `${productName} detail ${index+1}`} loading="lazy" className="aspect-[4/3] w-full object-contain"/>{item.description && <figcaption className="px-4 py-3 text-xs text-slate-600">{item.description}</figcaption>}</figure>)}</div></section>;
      if (block.type === "faq") return <section id="faq" key={block.id} className="mx-auto max-w-5xl scroll-mt-8 px-4 py-12 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow || "PURCHASING FAQ"} title={title || "Frequently Asked Questions"} body={body}/><div className="divide-y divide-slate-200 border-y border-slate-200">{items.map((item,index)=><details key={index} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-[#07111F]"><span>{item.title}</span><span className="text-xl text-[#729D25] group-open:rotate-45">+</span></summary><p className="mt-3 whitespace-pre-line pr-8 text-sm leading-7 text-slate-600">{item.description}</p></details>)}</div></section>;
      if (block.type === "video") { const embed = videoEmbed(c.video_url); return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow || "PRODUCT VIDEO"} title={title || "See the Product in Detail"} body={body}/>{embed && <div className="mx-auto aspect-video max-w-5xl overflow-hidden rounded-2xl bg-black"><iframe src={embed} title={title || "Product video"} className="h-full w-full" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen/></div>}</section>; }
      if (block.type === "downloads") return <section key={block.id} className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"><Heading eyebrow={c.eyebrow || "TECHNICAL DOCUMENTS"} title={title || "Download Product Information"} body={body}/><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((item,index)=>safeUrl(item.description) && <a key={index} href={safeUrl(item.description)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-sm font-bold hover:border-[#729D25]"><span>{item.title}</span><span className="text-[#729D25]">↓</span></a>)}</div></section>;
      if (block.type === "cta") return <section key={block.id} className="bg-[#101E30] py-12 text-white"><div className="mx-auto max-w-5xl px-4 text-center sm:px-6"><Heading eyebrow={c.eyebrow || "B2B ENQUIRIES"} title={title || "Discuss Your Requirements"} body={body}/><Link href={safeUrl(c.button_url) || inquiry} className="inline-flex rounded-lg bg-[#A3E635] px-6 py-3 text-sm font-black text-[#07111F]">{c.button_label || "REQUEST A QUOTE"} →</Link></div></section>;
      return null;
    })}
  </div>;
}
