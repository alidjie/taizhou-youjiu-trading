"use client";

import { useEffect, useMemo, useState } from "react";

type MarketingBlock = {
  id: string;
  type: string;
  enabled: boolean;
  sort_order: number;
  content: Record<string, string>;
};

const API_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const API_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

const blockTypes = [
  ["story", "产品故事 / 技术介绍"],
  ["spec_grid", "扩展参数图标卡片"],
  ["image_text", "图文介绍"],
  ["feature_grid", "核心优势卡片"],
  ["applications", "应用场景"],
  ["configuration", "可选配置"],
  ["comparison_table", "版本对比参数表"],
  ["supply_capability", "供应与交付能力"],
  ["faq", "采购 FAQ"],
  ["video", "产品视频"],
  ["gallery", "产品图库"],
  ["downloads", "下载资料"],
  ["cta", "询盘行动区"]
] as const;

const starterBlocks: MarketingBlock[] = [
  { id:"g18-story", type:"story", enabled:true, sort_order:10, content:{eyebrow:"PRODUCT STORY",title:"Practical Electric Mobility for Everyday Markets",body:"The G18 is a 72V electric motorcycle platform with a 12-inch tire setup, designed for buyers looking for a practical two-wheel mobility product. Its current documented configuration includes a 1200W motor and front disc / rear drum braking. Final performance and market suitability should be confirmed against the approved product specification."} },
  { id:"g18-features", type:"feature_grid", enabled:true, sort_order:20, content:{eyebrow:"KEY FEATURES",title:"A Practical Platform for Your Market",body:"Focus on the configuration details that matter to distributors, importers and local assembly partners.",items:"72V Electrical Platform | A 72V system configuration recorded for this model.\n1200W Motor | 1200W motor power stated in the current product description.\n12-Inch Tires | 12-inch tire specification for the current model listing.\nFront Disc Brake | Front disc braking configuration.\nRear Drum Brake | Rear drum braking configuration.\nB2B Supply Coordination | Configuration and export requirements can be reviewed with YOUJIU."} },
  { id:"g18-applications", type:"applications", enabled:true, sort_order:30, content:{eyebrow:"APPLICATIONS",title:"Explore the Right Market Position",body:"Discuss your target customers and local requirements with our team before confirming the final configuration.",items:"Urban Mobility | For distributors evaluating practical electric two-wheelers for local commuting markets.\nRetail Distribution | For importers and dealers building an electric motorcycle product range.\nFleet & Delivery | Application suitability should be assessed against payload, range and local operating conditions.\nLocal Assembly Projects | Ask us to review available SKD or CKD arrangements for this model."} },
  { id:"g18-config", type:"configuration", enabled:true, sort_order:40, content:{eyebrow:"CONFIGURATION OPTIONS",title:"Confirm the Right Specification Before Ordering",body:"The options below are discussion points, not a statement that every configuration is available for this model. Final compatibility and MOQ must be confirmed by the supplier.",items:"Motor | Current listing states 1200W; alternative output requires confirmation.\nBattery | Confirm chemistry, voltage and capacity with the supplier.\nSpeed & Range | Confirm tested figures and test conditions before quotation.\nBranding | Logo, decals, colors and packaging subject to MOQ and approval.\nSupply Format | Confirm CBU / SKD / CKD availability for the selected order."} },
  { id:"g18-supply", type:"supply_capability", enabled:true, sort_order:50, content:{eyebrow:"SUPPLY & EXPORT",title:"A Supply Partner Connected to China's EV Industry",body:"YOUJIU is a professional trading company working with five close supply partners and industrial resources in Taizhou, Zhejiang and Wuxi, Jiangsu. We coordinate electric motorcycles, motors and related components for international B2B buyers. Model availability, MOQ, lead time, inspection scope and loading quantity are confirmed against each order."} },
  { id:"g18-faq", type:"faq", enabled:true, sort_order:60, content:{eyebrow:"BUYER FAQ",title:"Questions Before You Place an Order",items:"What is the confirmed maximum speed and range? | These figures are not yet available in the current product record. Ask our team for the supplier-confirmed datasheet before making a market decision.\nWhat battery is fitted to the G18? | Battery chemistry and capacity are not yet recorded in the current product data and must be confirmed.\nCan the G18 be supplied under my brand? | Branding options can be reviewed subject to supplier capability, artwork approval and MOQ.\nDo you support SKD or CKD? | Supply format is model- and order-dependent. We will confirm availability and packing scope before quotation.\nWhat is the MOQ and 40HQ loading quantity? | Both depend on configuration and packing method. They will be confirmed in the formal quotation.\nCan you provide a sample? | Sample availability, cost and delivery arrangements can be checked for your requested configuration."} },
  { id:"g18-cta", type:"cta", enabled:true, sort_order:90, content:{eyebrow:"B2B WHOLESALE · OEM / ODM",title:"Discuss the G18 for Your Market",body:"Send us your destination country, target specifications and estimated order quantity. We will review product details and supply options with our partners.",button_label:"REQUEST A QUOTE",button_url:"/inquiry?category=electric-motorcycles&product=72V%201200W%2012INCH%20TIRE%20ELECTRIC%20MOTORCYCLE"} }
];

function createBlock(type: string, index: number): MarketingBlock {
  return {
    id: `block-${Date.now()}-${index}`,
    type,
    enabled: true,
    sort_order: (index + 1) * 10,
    content: { eyebrow: "", title: "", body: "", items: "" }
  };
}

function headers(token: string) {
  return { apikey: API_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export default function ProductMarketingEditor({ productId, accessToken }: { productId: string; accessToken: string }) {
  const [blocks, setBlocks] = useState<MarketingBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true); setError(""); setNotice("");
      try {
        const response = await fetch(`${API_URL}/rest/v1/product_website_content?select=draft_content&product_id=eq.${encodeURIComponent(productId)}&limit=1`, {
          headers: headers(accessToken), cache: "no-store"
        });
        if (!response.ok) throw new Error(await response.text() || "读取产品营销内容失败。");
        const rows = await response.json() as Array<{ draft_content?: { marketing_blocks?: MarketingBlock[] } }>;
        const saved = rows[0]?.draft_content?.marketing_blocks;
        if (active) setBlocks(Array.isArray(saved) && saved.length ? saved : productId === "aad133ae-bf43-421a-9507-6bb71fa71aa6" ? starterBlocks : []);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "读取产品营销内容失败。");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [productId, accessToken]);

  const ordered = useMemo(() => [...blocks].sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)), [blocks]);
  const current = ordered[selected] || null;

  function updateBlock(index: number, patch: Partial<MarketingBlock>) {
    setBlocks(previous => previous.map((block, i) => i === index ? { ...block, ...patch } : block));
  }
  function updateContent(index: number, key: string, value: string) {
    setBlocks(previous => previous.map((block, i) => i === index ? { ...block, content: { ...block.content, [key]: value } } : block));
  }
  function addBlock(type: string) {
    setBlocks(previous => [...previous, createBlock(type, previous.length)].sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)));
    setSelected(blocks.length);
  }
  function moveBlock(index: number, direction: -1 | 1) {
    const next = [...ordered];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setBlocks(next.map((block, i) => ({ ...block, sort_order: (i + 1) * 10 })));
    setSelected(target);
  }
  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = ordered.map((block, index) => ({ ...block, sort_order: (index + 1) * 10 }));
      const response = await fetch(`${API_URL}/rest/v1/rpc/crm_save_product_website_draft`, {
        method: "POST",
        headers: headers(accessToken),
        body: JSON.stringify({ p_product_id: productId, p_marketing_blocks: payload })
      });
      if (!response.ok) throw new Error(await response.text() || "保存营销内容失败。");
      setBlocks(payload);
      setNotice("产品营销内容已保存为网站草稿。请完成产品资料审核后再发布。");
    } catch (err) { setError(err instanceof Error ? err.message : "保存失败。"); }
    finally { setSaving(false); }
  }

  if (!productId) return <div className="mt-8 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">请先保存产品基础资料，再编辑产品营销内容。</div>;

  return <section className="mt-8 border border-slate-200 bg-slate-50 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="text-[10px] tracking-widest font-black text-[#789d22]">YOUJIU PRODUCT PAGE 2.0</div><h3 className="text-xl font-black mt-1">官网营销内容模块</h3><p className="text-xs text-slate-500 mt-2 max-w-2xl">编辑产品故事、图文、优势、配置、FAQ、视频、下载和询盘区。内容保存到现有 product_website_content 草稿，不改变产品表结构。</p></div>
      <button type="button" onClick={() => { setBlocks(starterBlocks); setSelected(0); setNotice("已载入 G18 产品详情页建议内容。保存后才会写入数据库。"); }} className="border border-slate-300 bg-white px-3 py-2 text-xs font-bold">载入 G18 样板内容</button>
    </div>
    {loading ? <p className="py-8 text-sm text-slate-500">正在读取产品营销内容…</p> : <div className="mt-5 grid lg:grid-cols-[260px_minmax(0,1fr)] gap-4">
      <aside className="bg-white border border-slate-200">
        <div className="p-3 border-b border-slate-200 flex items-center justify-between"><strong className="text-sm">页面模块 · {ordered.length}</strong><select aria-label="添加模块" defaultValue="" onChange={event=>{if(event.target.value)addBlock(event.target.value);event.target.value="";}} className="border border-slate-300 px-2 py-2 text-xs bg-white"><option value="">＋ 添加模块</option>{blockTypes.map(([type,label])=><option key={type} value={type}>{label}</option>)}</select></div>
        <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">{ordered.map((block,index)=><button key={block.id} type="button" onClick={()=>setSelected(index)} className={`w-full p-3 text-left ${selected===index?"bg-[#f0f5df]":"hover:bg-slate-50"}`}><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold">{blockTypes.find(([type])=>type===block.type)?.[1]||block.type}</span><span className={`text-[10px] ${block.enabled?"text-emerald-700":"text-slate-400"}`}>{block.enabled?"显示":"隐藏"}</span></div><div className="text-[10px] text-slate-500 mt-1 truncate">{block.content.title||"未填写标题"}</div></button>)}</div>
        {ordered.length>0&&<div className="p-3 border-t border-slate-200 text-[11px] text-slate-500">选择模块后可编辑内容、启用状态和排序。</div>}
      </aside>
      <div className="bg-white border border-slate-200 p-4 md:p-5 min-w-0">
        {current ? <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4"><div><div className="text-[10px] uppercase tracking-widest text-slate-400">{current.type}</div><h4 className="font-black mt-1">{blockTypes.find(([type])=>type===current.type)?.[1]||current.type}</h4></div><div className="flex flex-wrap items-center gap-2"><label className="text-xs flex items-center gap-2"><input type="checkbox" checked={current.enabled} onChange={e=>updateBlock(selected,{enabled:e.target.checked})}/>在官网显示</label><button type="button" onClick={()=>moveBlock(selected,-1)} className="border px-2 py-1 text-xs">上移</button><button type="button" onClick={()=>moveBlock(selected,1)} className="border px-2 py-1 text-xs">下移</button><button type="button" onClick={()=>{if(window.confirm("删除这个营销模块？")){setBlocks(previous=>previous.filter((_,i)=>i!==selected));setSelected(Math.max(0,selected-1));}}} className="border border-red-200 text-red-700 px-2 py-1 text-xs">删除</button></div></div>
          <div className="grid md:grid-cols-2 gap-3 mt-4">
            {(["eyebrow","title","body","image_url","image_alt","image_position","video_url","button_label","button_url","headers"] as const).map(key => <label key={key} className={`block text-xs font-bold ${key==="body"||key==="image_url"||key==="video_url"||key==="button_url"||key==="headers"?"md:col-span-2":""}`}>{({eyebrow:"眉题 / 小标题",title:"模块标题",body:"正文内容",image_url:"图片 URL（Cloudflare R2）",image_alt:"图片 ALT",image_position:"图片位置（left / right）",video_url:"YouTube / Vimeo 视频 URL",button_label:"按钮文字",button_url:"按钮链接",headers:"对比表表头（用 | 分隔）"} as Record<string,string>)[key]}{key==="body"||key==="headers"?<textarea rows={key==="body"?5:2} value={current.content[key]||""} onChange={e=>updateContent(selected,key,e.target.value)} className="w-full border border-slate-300 p-3 mt-2 text-sm font-normal"/>:<input value={current.content[key]||""} onChange={e=>updateContent(selected,key,e.target.value)} className="w-full border border-slate-300 p-3 mt-2 text-sm font-normal"/>}</label>)}
            <label className="block text-xs font-bold md:col-span-2">卡片 / FAQ / 对比表条目（每行一项，格式：名称 | 描述；对比表可继续用 | 分隔列）<textarea rows={8} value={current.content.items||""} onChange={e=>updateContent(selected,"items",e.target.value)} placeholder={"Rated Motor Power | 1200W\nRated Voltage | 72V\nTire Size | 12 inch"} className="w-full border border-slate-300 p-3 mt-2 text-sm font-normal"/></label>
          </div>
          {current.content.image_url&&<img src={current.content.image_url} alt={current.content.image_alt||current.content.title||"Marketing preview"} className="mt-4 max-h-56 w-full object-contain bg-slate-50 border border-slate-100"/>}
        </> : <div className="py-16 text-center text-sm text-slate-500">当前没有营销模块。可载入 G18 样板内容或从上方添加模块。</div>}
      </div>
    </div>}
    {error&&<p role="alert" className="mt-4 text-sm text-red-700 whitespace-pre-wrap">{error}</p>}
    {notice&&<p role="status" className="mt-4 text-sm text-emerald-700">{notice}</p>}
    <div className="mt-5 flex justify-end"><button type="button" onClick={()=>void save()} disabled={loading||saving} className="bg-[#101923] text-white px-5 py-3 text-xs font-black disabled:opacity-50">{saving?"保存中…":"保存官网营销草稿"}</button></div>
  </section>;
}
