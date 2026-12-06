"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import ProductBulkTools from "../ProductBulkTools";
import { useCRMAuth } from "../auth/CRMAuthProvider";
import { loadProductWorkspace, type CRMProduct, type CRMProductPrice, type CRMFactory, type CRMWebsiteRecord, type CRMPublicationHistory } from "./productService";

const money = (value: number | null, currency: "USD" | "CNY") =>
  value == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(value);
const date = (value?: string | null) => value ? new Date(value).toLocaleDateString("zh-CN") : "—";
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-lime-500";
const categories = [
  { value: "electric-motorcycles", label: "Electric Motorcycles" },
  { value: "electric-bicycles", label: "Electric Bicycles" },
  { value: "electric-motors", label: "Electric Motors" },
  { value: "suspension-systems", label: "Suspension Systems" },
];

export default function ProductListPage() {
  const { token, profile, authReady, authError, login, logout, req } = useCRMAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [products, setProducts] = useState<CRMProduct[]>([]);
  const [prices, setPrices] = useState<CRMProductPrice[]>([]);
  const [factories, setFactories] = useState<CRMFactory[]>([]);
  const [websiteRecords, setWebsiteRecords] = useState<CRMWebsiteRecord[]>([]);
  const [publicationHistory, setPublicationHistory] = useState<CRMPublicationHistory[]>([]);
  const [search, setSearch] = useState("");
  const [exactModel, setExactModel] = useState("");
  const [power, setPower] = useState("");
  const [battery, setBattery] = useState("");
  const [factoryId, setFactoryId] = useState("");
  const [publication, setPublication] = useState("all");

  const reload = useCallback(async () => {
    if (!profile) return;
    setBusy(true);
    setError("");
    try {
      const data = await loadProductWorkspace(req, profile);
      setProducts(data.products);
      setPrices(data.prices);
      setFactories(data.factories);
      setWebsiteRecords(data.websiteRecords);
      setPublicationHistory(data.publicationHistory);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "产品资料加载失败。");
    } finally {
      setBusy(false);
    }
  }, [profile, req]);

  useEffect(() => { if (profile) void reload(); }, [profile, reload]);

  const visibleProducts = useMemo(() => products.filter((product) => {
    const text = [product.name, product.model_code || "", product.category].join(" ").toLowerCase();
    const specs = Object.entries(product.specifications || {}).map(([key, value]) => key + " " + value).join(" ");
    const custom = Object.entries(product.custom_attributes || {}).map(([key, value]) => key + " " + String(value ?? "")).join(" ");
    const allSpecs = (specs + " " + custom).toLowerCase();
    const batteryValue = [...Object.entries(product.specifications || {}), ...Object.entries(product.custom_attributes || {})]
      .filter(([key]) => /battery/i.test(key)).map(([, value]) => String(value ?? "")).join(" ").toLowerCase();
    const record = websiteRecords.find((item) => item.product_id === product.id);
    const publicationMatch = publication === "all" ||
      (publication === "published" && product.published) ||
      (publication === "draft" && !product.published && Boolean(record)) ||
      (publication === "missing" && !product.published && !record);
    return (profile?.role !== "factory" || product.factory_id === profile?.factory_id) && (!search || text.includes(search.toLowerCase())) &&
      (!exactModel || (product.model_code || "").trim().toLowerCase() === exactModel.trim().toLowerCase()) &&
      (!factoryId || product.factory_id === factoryId) &&
      (!power || (/power/i.test(allSpecs) && allSpecs.includes(power.toLowerCase()))) &&
      (!battery || batteryValue.includes(battery.toLowerCase())) && publicationMatch;
  }), [products, websiteRecords, search, exactModel, factoryId, power, battery, publication, profile]);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault(); setLoginBusy(true); setError("");
    try { await login(email, password); setPassword(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "登录失败。"); }
    finally { setLoginBusy(false); }
  }

  async function togglePublication(product: CRMProduct) {
    if (profile?.role !== "admin") return;
    const record = websiteRecords.find((item) => item.product_id === product.id);
    const pending = Boolean(product.published && record?.published_at && new Date(record.draft_updated_at).getTime() > new Date(record.published_at).getTime());
    const publish = !product.published || pending || !record;
    if (publish && !record?.draft_content) { setError("该产品还没有官网草稿。请先在产品编辑页保存官网内容。"); return; }
    if (!window.confirm(publish ? `确认发布产品“${product.name}”到官网？` : `确认从官网撤回“${product.name}”？`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (publish) {
        const result = await req<{ published?: boolean; error?: string }>("rpc/crm_publish_product_website_content", {
          method: "POST", body: JSON.stringify({ p_product_id: product.id }),
        });
        if (result?.published !== true) throw new Error(result?.error || "发布失败，数据库未确认发布成功。");
        const verification = await req<{ consistent?: boolean }>("rpc/crm_verify_product_publication", {
          method: "POST", body: JSON.stringify({ p_product_id: product.id }),
        });
        if (!verification.consistent) throw new Error("发布后核验失败：公开版本与批准快照不一致。");
      } else {
        await req("rpc/crm_unpublish_product_website_content", { method: "POST", body: JSON.stringify({ p_product_id: product.id }) });
      }
      await reload();
      setNotice(publish ? "产品已发布，且数据库核验通过。" : "产品已从官网撤回，CRM 档案保留。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "发布状态更新失败。");
    } finally { setBusy(false); }
  }

  async function removeProduct(product: CRMProduct) {
    if (profile?.role === "sales" || !window.confirm(`确认删除产品“${product.name}”（${product.model_code || product.id}）？`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await req("products?id=eq." + encodeURIComponent(product.id), { method: "DELETE", headers: { Prefer: "return=minimal" } });
      await reload(); setNotice("产品已删除；历史报价和订单快照不受影响。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "产品删除失败。");
    } finally { setBusy(false); }
  }

  if (!authReady) return <main className="flex min-h-screen items-center justify-center bg-[#07111F] text-[#A3E635]">YOUJIU CRM 正在恢复登录状态…</main>;
  if (!profile) return <main className="flex min-h-screen items-center justify-center bg-[#07111F] px-4 text-white"><form onSubmit={handleLogin} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101d2d] p-7 shadow-2xl"><div className="text-xs font-bold tracking-[.25em] text-[#A3E635]">YOUJIU · TRADE CRM</div><h1 className="mt-3 text-2xl font-black">产品库登录</h1><p className="mt-2 text-sm text-slate-400">使用现有 CRM 账号登录，权限与正式 CRM 一致。</p>{(error || authError) && <p role="alert" className="mt-4 rounded-lg bg-red-950/50 p-3 text-sm text-red-300">{error || authError}</p>}<label className="mt-5 block text-sm">账号 / 邮箱<input required autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#07111F] px-3 py-3 text-white"/></label><label className="mt-4 block text-sm">密码<input required type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-[#07111F] px-3 py-3 text-white"/></label><button disabled={loginBusy} className="mt-6 w-full rounded-lg bg-[#A3E635] px-4 py-3 font-bold text-[#07111F] disabled:opacity-50">{loginBusy ? "登录中…" : "登录 CRM"}</button></form></main>;

  return <div className="min-h-screen bg-[#f3f6f8] text-slate-900">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-[#07111F] text-white lg:flex">
      <div className="border-b border-white/10 px-5 py-5"><div className="font-black tracking-[.2em]">YOUJIU</div><div className="mt-1 text-[10px] tracking-[.2em] text-slate-400">TRADE CRM</div></div>
      <nav className="flex-1 space-y-1 p-3"><Link href="/crm" className="block rounded-lg px-3 py-3 text-sm text-slate-300 hover:bg-white/10">CRM 总览</Link><Link href="/crm/products" className="block rounded-lg bg-[#A3E635] px-3 py-3 text-sm font-bold text-[#07111F]">产品库</Link><Link href="/crm/customers" className="block rounded-lg px-3 py-3 text-sm text-slate-300 hover:bg-white/10">客户管理</Link><Link href="/crm/quotes" className="block rounded-lg px-3 py-3 text-sm text-slate-300 hover:bg-white/10">报价管理</Link><Link href="/crm/orders" className="block rounded-lg px-3 py-3 text-sm text-slate-300 hover:bg-white/10">订单管理</Link></nav>
      <div className="border-t border-white/10 p-4"><div className="text-sm font-semibold">{profile.full_name}</div><div className="mt-1 text-xs text-slate-400">{profile.role === "admin" ? "管理员" : profile.role === "sales" ? "销售员" : "工厂用户"}</div><button onClick={() => void logout()} className="mt-4 w-full rounded-lg border border-white/20 px-3 py-2 text-sm text-slate-200 hover:bg-white/10">退出登录</button></div>
    </aside>
    <div className="min-h-screen lg:pl-64">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-7"><div><div className="text-xs text-slate-400">YOUJIU / CRM / PRODUCTS</div><h1 className="font-bold">产品库</h1></div><div className="text-right"><div className="text-sm font-semibold">{profile.full_name}</div><div className="text-xs text-slate-400">{profile.email}</div></div></header>
      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-7">
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div role="status" className="rounded-lg border border-lime-200 bg-lime-50 p-3 text-sm text-lime-800">{notice}</div>}
        <section className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">产品档案 / 工厂报价维护</h2><p className="mt-1 text-sm text-slate-500">工厂仅查看本厂产品；销售员只读；管理员管理全部工厂产品。</p></div>{profile.role !== "sales" && <Link href="/crm/products/new" className="rounded-lg bg-[#A3E635] px-4 py-2.5 text-sm font-bold text-[#07111F]">＋ 新增产品</Link>}</section>
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <label className="text-xs font-semibold text-slate-600 xl:col-span-2">关键词<input value={search} onChange={event => setSearch(event.target.value)} placeholder="产品名称 / 型号 / 分类" className={field + " mt-1"}/></label>
            <label className="text-xs font-semibold text-slate-600">精确型号<input value={exactModel} onChange={event => setExactModel(event.target.value)} placeholder="如 YJ-..." className={field + " mt-1"}/></label>
            <label className="text-xs font-semibold text-slate-600">功率<input value={power} onChange={event => setPower(event.target.value)} placeholder="如 1500W" className={field + " mt-1"}/></label>
            <label className="text-xs font-semibold text-slate-600">电池类型<input value={battery} onChange={event => setBattery(event.target.value)} placeholder="Lithium / Lead-acid" className={field + " mt-1"}/></label>
            <label className="text-xs font-semibold text-slate-600">所属工厂<select value={factoryId} onChange={event => setFactoryId(event.target.value)} className={field + " mt-1"}><option value="">全部工厂</option>{factories.filter(item => profile.role !== "factory" || item.id === profile.factory_id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">官网状态<select value={publication} onChange={event => setPublication(event.target.value)} className={field + " mt-1"}><option value="all">全部状态</option><option value="published">已发布</option><option value="draft">官网草稿</option><option value="missing">未建官网内容</option></select></label>
            <div className="flex items-end gap-2"><button onClick={() => void reload()} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold disabled:opacity-50">刷新</button><button onClick={() => { setSearch(""); setExactModel(""); setPower(""); setBattery(""); setFactoryId(""); setPublication("all"); }} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm">清空</button><span className="self-center text-xs text-slate-400">共 {visibleProducts.length} 项</span></div>
          </div>
        </section>
        {profile.role === "admin" && <section className="rounded-xl border border-slate-200 bg-white p-4"><h3 className="font-bold">最近发布记录</h3><div className="mt-3 space-y-2">{publicationHistory.slice(0, 8).map(item => <div key={item.id} className="flex flex-wrap gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="font-semibold">{item.action} · {item.status}</span><span>{products.find(product => product.id === item.product_id)?.name || item.product_id}</span><span className="ml-auto text-slate-400">{date(item.created_at)}</span></div>)}{publicationHistory.length === 0 && <p className="text-sm text-slate-400">暂无发布记录。</p>}</div></section>}
        <section className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {visibleProducts.map(product => {
            const price = prices.find(item => item.product_id === product.id);
            const record = websiteRecords.find(item => item.product_id === product.id);
            const pending = Boolean(product.published && record?.published_at && new Date(record.draft_updated_at).getTime() > new Date(record.published_at).getTime());
            const status = product.published ? (pending ? "已发布 · 修改待同步" : "已发布") : record ? "官网草稿" : "未建官网内容";
            return <article key={product.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex gap-3 p-3"><div className="h-24 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100">{(product.hero_image || product.image) ? <img src={product.hero_image || product.image || ""} alt={product.name} className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center text-xs text-slate-400">暂无图片</div>}</div><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><h3 className="line-clamp-2 text-sm font-bold">{product.name}</h3><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px]">{status}</span></div><p className="mt-1 text-xs text-slate-500">{product.model_code || product.slug}</p><p className="mt-1 text-xs text-slate-400">{categories.find(item => item.value === product.category)?.label || product.category}</p></div></div>
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"><div><span className="text-slate-400">SKD USD</span><p className="font-semibold">{money(price?.skd_price_usd ?? null, "USD")}</p></div><div><span className="text-slate-400">CKD USD</span><p className="font-semibold">{money(price?.ckd_price_usd ?? null, "USD")}</p></div><div><span className="text-slate-400">SKD CNY</span><p className="font-semibold">{money(price?.skd_price_cny ?? null, "CNY")}</p></div><div><span className="text-slate-400">CKD CNY</span><p className="font-semibold">{money(price?.ckd_price_cny ?? null, "CNY")}</p></div><div className="col-span-2 flex justify-between"><span className="text-slate-400">40HQ 装箱量</span><b>{price?.packing_quantity_40hq ?? "—"}</b></div></div>
              <div className="flex flex-wrap gap-2 border-t border-slate-100 p-3"><Link href={"/crm/products/" + product.id} className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold">详情</Link>{profile.role !== "sales" && <Link href={"/crm/products/" + product.id + "/edit"} className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-sky-700">编辑</Link>}{profile.role === "admin" && <button disabled={busy} onClick={() => void togglePublication(product)} className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{product.published ? (pending ? "发布修改" : "撤回网站") : "发布到网站"}</button>}{profile.role !== "sales" && <button disabled={busy} onClick={() => void removeProduct(product)} className="rounded-md border border-red-100 px-3 py-1.5 text-xs font-semibold text-red-600">删除</button>}<span className="ml-auto self-center text-[10px] text-slate-400">更新 {date(product.updated_at)}</span></div>
            </article>;
          })}
          {visibleProducts.length === 0 && <div className="col-span-full rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-400">{busy ? "正在加载产品…" : "没有符合条件的产品记录。"}</div>}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4"><h3 className="mb-3 font-bold">批量导入与产品工具</h3><ProductBulkTools token={token} role={profile.role} factories={factories} products={products} onReload={reload} onMessage={(kind, message) => kind === "error" ? setError(message) : setNotice(message)}/></section>
      </main>
    </div>
  </div>;
}
