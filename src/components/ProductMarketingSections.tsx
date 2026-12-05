import type { CmsMarketingBlock } from "../lib/cms";

type Props = { blocks?: CmsMarketingBlock[] | null; inquiryHref?: string };

function rows(value?: string) {
  return (value || "").replace(/\\n/g, "\n").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function safeUrl(value?: string) {
  const url = (value || "").trim();
  return url.startsWith("https://") || url.startsWith("http://") || url.startsWith("/") ? url : "";
}

function pair(line: string) {
  const parts = line.split("|").map((part) => part.trim());
  return { title: parts[0] || "", description: parts.slice(1).join(" | ") };
}

function videoEmbed(url: string) {
  try {
    const parsed = new URL(url);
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

function SpecGlyph({ label }: { label: string }) {
  const value = label.toLowerCase();
  let shape = <><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></>;
  if (/motor|power|watt/.test(value)) shape = <><path d="M13 2 4 13h6l-1 9 11-13h-6l-1-7Z"/></>;
  else if (/battery|voltage|capacity/.test(value)) shape = <><rect x="4" y="6" width="15" height="12" rx="2"/><path d="M19 10h2v4h-2M11 8l-2 4h3l-1 4 4-6h-3l1-2"/></>;
  else if (/tire|wheel/.test(value)) shape = <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="m12 4 0 5m8 3h-5m-3 8v-5m-8-3h5"/></>;
  else if (/brake/.test(value)) shape = <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v3m8 5h-3m-5 8v-3m-8-5h3"/></>;
  else if (/speed/.test(value)) shape = <><path d="M4 17a9 9 0 1 1 16 0"/><path d="m12 13 4-4M7 17h10"/></>;
  else if (/range|distance/.test(value)) shape = <><path d="M4 18c3-8 5-8 8-3s5 5 8-3"/><circle cx="4" cy="18" r="1"/><circle cx="20" cy="12" r="1"/></>;
  else if (/weight|load/.test(value)) shape = <><path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 8a3 3 0 0 1 6 0"/></>;
  else if (/charge|charger/.test(value)) shape = <><path d="M13 2 5 13h6l-1 9 9-13h-6l0-7Z"/></>;
  else if (/dimension|size/.test(value)) shape = <><path d="M4 20V4h16M4 16h4m-4-4h2m-2-4h4M12 20v-4m4 4v-2m4 2v-4"/></>;
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7 text-[#a3e635]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{shape}</svg>;
}

function FeatureCard({ title, description, index }: { title: string; description: string; index: number }) {
  return <article className="group rounded-xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:border-[#a3e635] hover:shadow-lg">
    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-lg bg-[#07111f]"><SpecGlyph label={title}/></div>
    <div className="text-[10px] font-black tracking-[.18em] text-[#7b9f24]">0{index + 1}</div>
    <h3 className="mt-2 text-lg font-black text-[#07111f]">{title}</h3>
    {description && <p className="mt-3 text-sm leading-7 text-slate-600">{description}</p>}
  </article>;
}

export default function ProductMarketingSections({ blocks, inquiryHref = "/inquiry" }: Props) {
  const visible = (blocks || []).filter((block) => block.enabled !== false).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  if (!visible.length) return null;

  return <div className="product-marketing-content">
    {visible.map((block) => {
      const c = block.content || {};
      const title = c.title || "";
      const eyebrow = c.eyebrow || "";
      const body = c.body || "";
      const image = safeUrl(c.image_url);
      const entries = rows(c.items).map(pair).filter((item) => item.title || item.description);

      if (block.type === "story") return <section id={block.id} key={block.id} className="bg-white py-16 md:py-24">
        <div className="container"><div className="mx-auto max-w-4xl">{eyebrow && <div className="mb-3 text-xs font-black tracking-[.22em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="text-3xl font-black tracking-tight text-[#07111f] md:text-5xl">{title}</h2>}{body && <div className="mt-7 whitespace-pre-line text-base leading-8 text-slate-600">{body}</div>}</div></div>
      </section>;

      if (block.type === "image_text") return <section id={block.id} key={block.id} className="border-y border-slate-100 bg-[#f5f7f5] py-14 md:py-20">
        <div className="container grid items-center gap-10 md:grid-cols-2">
          <div className={c.image_position === "right" ? "md:order-1" : "md:order-2"}>{eyebrow && <div className="mb-3 text-xs font-black tracking-[.2em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}{body && <p className="mt-5 whitespace-pre-line text-base leading-8 text-slate-600">{body}</p>}</div>
          {image && <img src={image} alt={c.image_alt || title || "Product detail"} loading="lazy" className={c.image_position === "right" ? "md:order-2 w-full max-h-[520px] rounded-xl bg-white object-contain" : "md:order-1 w-full max-h-[520px] rounded-xl bg-white object-contain"}/>}
        </div>
      </section>;

      if (block.type === "feature_grid" || block.type === "applications" || block.type === "configuration") return <section id={block.id} key={block.id} className="bg-[#f5f7f5] py-16 md:py-20">
        <div className="container">{eyebrow && <div className="mb-3 text-xs font-black tracking-[.22em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="max-w-4xl text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}{body && <p className="mt-4 max-w-3xl whitespace-pre-line leading-7 text-slate-600">{body}</p>}
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{entries.map((item, index) => <FeatureCard key={index} title={item.title} description={item.description} index={index}/>)}</div>
        </div>
      </section>;

      if (block.type === "spec_grid") return <section id={block.id} key={block.id} className="bg-[#07111f] py-14 text-white md:py-20">
        <div className="container">{eyebrow && <div className="mb-3 text-xs font-black tracking-[.22em] text-[#a3e635]">{eyebrow}</div>}{title && <h2 className="text-3xl font-black md:text-4xl">{title}</h2>}{body && <p className="mt-4 max-w-3xl leading-7 text-slate-300">{body}</p>}
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{entries.map((item,index)=><div key={index} className="rounded-xl border border-white/10 bg-white/[.04] p-4 md:p-5"><SpecGlyph label={item.title}/><div className="mt-4 text-xs text-slate-400">{item.title}</div><div className="mt-1 text-lg font-black text-white">{item.description.split("|")[0]?.trim()}</div></div>)}</div>
        </div>
      </section>;

      if (block.type === "supply_capability") return <section id={block.id} key={block.id} className="bg-[#07111f] py-16 text-white md:py-20">
        <div className={image ? "container grid items-center gap-10 md:grid-cols-[1.1fr_.9fr]" : "container"}>{image&&<img src={image} alt={c.image_alt||title||"Supply and production"} loading="lazy" className="w-full rounded-xl object-cover"/>}<div>{eyebrow&&<div className="mb-3 text-xs font-black tracking-[.22em] text-[#a3e635]">{eyebrow}</div>}{title&&<h2 className="text-3xl font-black md:text-4xl">{title}</h2>}{body&&<p className="mt-5 whitespace-pre-line leading-8 text-slate-300">{body}</p>}{entries.length>0&&<ul className="mt-6 space-y-3">{entries.map((item,i)=><li key={i} className="border-l-2 border-[#a3e635] pl-4 text-sm leading-6 text-slate-300"><strong className="text-white">{item.title}</strong>{item.description&&<span> — {item.description}</span>}</li>)}</ul>}</div></div>
      </section>;

      if (block.type === "comparison_table") {
        const headers = (c.headers || "").split("|").map((part) => part.trim()).filter(Boolean);
        return <section id={block.id} key={block.id} className="container py-16 md:py-20">
          {eyebrow && <div className="mb-3 text-xs font-black tracking-[.2em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="mb-7 text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}
          <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[600px] border-collapse text-sm"><thead><tr>{headers.map((header, index) => <th key={index} className="bg-[#07111f] p-4 text-left font-bold text-white">{header}</th>)}</tr></thead><tbody>{entries.map((item, index) => <tr key={index} className="border-t border-slate-200">{[item.title, ...item.description.split("|").map((x) => x.trim())].map((cell, cellIndex) => <td key={cellIndex} className="p-4 text-slate-700">{cell}</td>)}</tr>)}</tbody></table></div>
          {body&&<p className="mt-4 text-xs leading-6 text-slate-500">{body}</p>}
        </section>;
      }

      if (block.type === "faq") return <section id={block.id} key={block.id} className="bg-[#f5f7f5] py-16 md:py-20">
        <div className="container mx-auto max-w-4xl">{eyebrow && <div className="mb-3 text-xs font-black tracking-[.2em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="mb-7 text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}
          <div className="divide-y divide-slate-200 border-y border-slate-200">{entries.map((item, index) => <details key={index} className="py-5"><summary className="cursor-pointer pr-5 font-bold text-[#07111f] marker:text-[#7b9f24]">{item.title}</summary><p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-600">{item.description}</p></details>)}</div>
        </div>
      </section>;

      if (block.type === "video") {
        const embed = videoEmbed(c.video_url || "");
        return <section id={block.id} key={block.id} className="container py-16 md:py-20">
          {eyebrow && <div className="mb-3 text-xs font-black tracking-[.2em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="mb-7 text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}
          {embed ? <div className="mx-auto aspect-video max-w-5xl overflow-hidden rounded-xl bg-black"><iframe src={embed} title={title || "Product video"} className="h-full w-full" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen/></div> : /\.(mp4|webm|ogg)(?:$|[?#])/i.test(c.video_url || "") && safeUrl(c.video_url) ? <video className="mx-auto aspect-video max-h-[620px] w-full max-w-5xl rounded-xl bg-black" src={safeUrl(c.video_url)} controls playsInline preload="metadata"/> : <p className="mx-auto max-w-5xl rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-500">Add a valid YouTube, Vimeo or MP4/WebM video URL to display the product video.</p>}
          {body&&<p className="mx-auto mt-4 max-w-5xl text-sm leading-7 text-slate-500">{body}</p>}
        </section>;
      }

      if (block.type === "gallery") return <section id={block.id} key={block.id} className="container py-16 md:py-20">
        {eyebrow&&<div className="mb-3 text-xs font-black tracking-[.2em] text-[#7b9f24]">{eyebrow}</div>}{title&&<h2 className="mb-7 text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{entries.map((item,index)=>safeUrl(item.description)&&<figure key={index} className="overflow-hidden rounded-xl bg-slate-100"><img src={safeUrl(item.description)} alt={item.title||title||"Product gallery"} loading="lazy" className="aspect-[4/3] w-full object-contain"/><figcaption className="bg-white px-4 py-3 text-xs font-semibold text-slate-600">{item.title}</figcaption></figure>)}</div>
      </section>;

      if (block.type === "downloads") return <section id={block.id} key={block.id} className="container py-16 md:py-20">
        {eyebrow && <div className="mb-3 text-xs font-black tracking-[.2em] text-[#7b9f24]">{eyebrow}</div>}{title && <h2 className="mb-7 text-3xl font-black text-[#07111f] md:text-4xl">{title}</h2>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{entries.map((item, index) => <a key={index} href={safeUrl(item.description)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 transition hover:border-[#a3e635]"><span className="text-sm font-semibold text-[#07111f]">{item.title}</span><span aria-hidden="true" className="text-lg text-[#789d22]">↓</span></a>)}</div>
      </section>;

      if (block.type === "cta") {
        const configuredButtonUrl = safeUrl(c.button_url);
        const buttonUrl = !configuredButtonUrl || configuredButtonUrl === "/inquiry" ? inquiryHref : configuredButtonUrl;
        return <section id={block.id} key={block.id} className="bg-[#07111f] py-16 text-white md:py-24"><div className="container mx-auto max-w-5xl text-center">{eyebrow && <div className="mb-3 text-xs font-black tracking-[.22em] text-[#a3e635]">{eyebrow}</div>}{title && <h2 className="text-3xl font-black md:text-5xl">{title}</h2>}{body && <p className="mx-auto mt-5 max-w-3xl leading-7 text-slate-300">{body}</p>}{buttonUrl && <a href={buttonUrl} className="mt-8 inline-flex items-center rounded-md bg-[#a3e635] px-7 py-4 text-sm font-black text-[#07111f] transition hover:bg-white">{c.button_label || "Contact us"} ↗</a>}</div></section>;
      }
      return null;
    })}
  </div>;
}
