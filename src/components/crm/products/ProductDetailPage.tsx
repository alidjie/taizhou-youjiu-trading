"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCRMAuth } from "../auth/CRMAuthProvider";
import { loadProductWorkspace, type CRMProduct, type CRMProductPrice, type CRMWebsiteRecord } from "./productService";

export default function ProductDetailPage({ productId }: { productId: string }) {
  const { profile, authReady, authError, token, login, logout, req } = useCRMAuth();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const [product, setProduct] = useState<CRMProduct | null>(null);
  const [price, setPrice] = useState<CRMProductPrice | null>(null); const [website, setWebsite] = useState<CRMWebsiteRecord | null>(null);
  const [factoryName, setFactoryName] = useState("");

  useEffect(() => {
    if (!profile) return;
    let active = true;
    setBusy(true); setError("");
    void loadProductWorkspace(req, profile).then(data => {
      if (!active) return;
      const current = data.products.find(item => item.id === productId);
      if (!current) { setError("没有找到该产品，或当前账号无权查看。"); return; }
      if (profile.role === "factory" && current.factory_id !== profile.factory_id) { setError("当前工厂账号无权查看其他工厂的产品。"); return; }
      setProduct(current);
      setPrice(data.prices.find(item => item.product_id === productId) || null);
      setWebsite(data.websiteRecords.find(item => item.product_id === productId) || null);
      setFactoryName(data.factories.find(item => item.id === current.factory_id)?.name || "—");
    }).catch(cause => setError(cause instanceof Error ? cause.message : "产品详情加载失败。"))
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [profile, req, productId]);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault(); setLoginBusy(true); setError("");
    try { await login(email, password); setPassword(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "登录失败。"); }
    finally { setLoginBusy(false); }
  }

  if (!authReady) return <main className="flex min-h-screen items-center justify-center bg-[#07111F] text-[#A3E635]">正在恢复 CRM 登录状态…</main>;
  if (!profile) return <main className="flex min-h-screen items-center justify-center bg-[#07111F] px-4 text-white"><form onSubmit={handleLogin} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101d2d] p-7"><div className="font-bold tracking-widest text-[#A3E635]">YOUJIU CRM</div><h1 className="mt-3 text-2xl font-black">产品详情登录</h1>{(error || authError) && <p className="mt-3 text-sm text-red-300">{error || authError}</p>}<input required placeholder="账号 / 邮箱" value={email} onChange={e=>setEmail(e.target.value)} className="mt-5 w-full rounded-lg border border-white/15 bg-[#07111F] p-3"/><input required type="password" placeholder="密码" value={password} onChange={e=>setPassword(e.target.value)} className="mt-3 w-full rounded-lg border border-white/15 bg-[#07111F] p-3"/><button disabled={loginBusy} className="mt-5 w-full rounded-lg bg-[#A3E635] p-3 font-bold text-[#07111F]">{loginBusy ? "登录中…" : "登录 CRM"}</button></form></main>;

  return <div className="min-h-screen bg-[#f3f6f8] text-slate-900"><aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-[#07111F] text-white lg:flex"><div className="border-b border-white/10 p-5"><b className="tracking-[.2em]">YOUJIU</b><p className="text-[10px] text-slate-400">TRADE CRM</p></div><nav className="flex-1 p-3"><Link href="/crm" className="block rounded-lg px-3 py-3 text-sm text-slate-300">CRM 总览</Link><Link href="/crm/products" className="mt-1 block rounded-lg bg-[#A3E635] px-3 py-3 text-sm font-bold text-[#07111F]">产品库</Link></nav><div className="border-t border-white/10 p-4"><div className="text-sm font-semibold">{profile.full_name}</div><button onClick={()=>void logout()} className="mt-3 w-full rounded-lg border border-white/20 px-3 py-2 text-sm">退出登录</button></div></aside>
    <main className="mx-auto max-w-6xl space-y-5 p-4 lg:ml-64 lg:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-400">YOUJIU / CRM / PRODUCTS / DETAIL</p><h1 className="text-2xl font-black">产品详情</h1></div><div className="flex gap-2"><Link href="/crm/products" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">返回列表</Link>{profile.role !== "sales" && <Link href={"/crm/products/"+productId+"/edit"} className="rounded-lg bg-[#A3E635] px-4 py-2 text-sm font-bold text-[#07111F]">编辑产品</Link>}</div></div>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {busy && <div className="rounded-xl border bg-white p-8 text-center text-slate-500">正在加载产品档案…</div>}
      {product && <><section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"><div className="overflow-hidden rounded-xl bg-slate-100">{(product.hero_image||product.image) ? <img src={product.hero_image||product.image||""} alt={product.name} className="h-full max-h-[420px] w-full object-contain"/> : <div className="flex min-h-64 items-center justify-center text-slate-400">暂无产品主图</div>}</div><div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{product.published ? "官网已发布" : website ? "官网草稿" : "未建官网内容"}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs">{product.category}</span></div><h2 className="mt-4 text-2xl font-black">{product.name}</h2><p className="mt-1 text-sm text-slate-500">型号：{product.model_code || "—"}</p><p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-700">{product.short_description || product.description || "暂无产品描述。"}</p><dl className="mt-5 grid grid-cols-2 gap-3 text-sm"><div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-400">所属工厂</dt><dd className="mt-1 font-semibold">{factoryName}</dd></div><div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-400">最后更新</dt><dd className="mt-1 font-semibold">{product.updated_at ? new Date(product.updated_at).toLocaleString("zh-CN") : "—"}</dd></div></dl></div></section>
      <section className="grid gap-4 md:grid-cols-2"><div className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold">工厂价格</h3><div className="mt-4 grid grid-cols-2 gap-3 text-sm">{[["SKD USD",price?.skd_price_usd,"USD"],["CKD USD",price?.ckd_price_usd,"USD"],["SKD CNY",price?.skd_price_cny,"CNY"],["CKD CNY",price?.ckd_price_cny,"CNY"]].map(([label,value,currency])=><div key={String(label)} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-400">{label}</p><b>{value == null ? "—" : new Intl.NumberFormat("en-US",{style:"currency",currency:String(currency),maximumFractionDigits:2}).format(Number(value))}</b></div>)}</div><p className="mt-3 text-sm text-slate-500">40HQ 装箱量：<b className="text-slate-800">{price?.packing_quantity_40hq ?? "—"}</b></p></div><div className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold">SEO 信息</h3><p className="mt-3 text-xs text-slate-400">SEO Title</p><p className="mt-1 text-sm">{product.seo_title || "未设置"}</p><p className="mt-3 text-xs text-slate-400">Meta Description</p><p className="mt-1 text-sm">{product.seo_description || "未设置"}</p></div></section>
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold">技术参数</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">{Object.entries(product.specifications||{}).map(([key,value])=><div key={key} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="text-slate-500">{key}</span><b>{value}</b></div>)}{!Object.keys(product.specifications||{}).length && <p className="text-sm text-slate-400">暂无参数。</p>}</div></section>
      <section className="grid gap-4 md:grid-cols-2"><div className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold">产品卖点</h3><ul className="mt-3 list-disc space-y-2 pl-5 text-sm">{(product.features||[]).map((item,index)=><li key={index}>{item}</li>)}{!product.features?.length&&<li className="list-none text-slate-400">暂无卖点。</li>}</ul></div><div className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold">认证信息</h3><ul className="mt-3 list-disc space-y-2 pl-5 text-sm">{(product.certifications||[]).map((item,index)=><li key={index}>{item}</li>)}{!product.certifications?.length&&<li className="list-none text-slate-400">暂无认证信息。</li>}</ul></div></section>
      {product.gallery?.length ? <section className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold">产品图片</h3><div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">{product.gallery.map((url,index)=><img key={url+index} src={url} alt={product.name+" "+(index+1)} className="aspect-[4/3] w-full rounded-lg bg-slate-100 object-cover"/>)}</div></section> : null}</>}
    </main></div>;
}
