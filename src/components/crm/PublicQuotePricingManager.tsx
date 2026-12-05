"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const bases = [
  { key: "SKD_USD", label: "SKD · USD", currency: "USD" },
  { key: "CKD_USD", label: "CKD · USD", currency: "USD" },
  { key: "SKD_CNY", label: "SKD · CNY", currency: "CNY" },
  { key: "CKD_CNY", label: "CKD · CNY", currency: "CNY" }
] as const;
type ProductOption = { id: string; name: string; model_code: string | null; published: boolean };
type PublicPrice = { id: string; product_id: string; price_basis: string; currency: string; unit_price: number; min_order_quantity: number; status: string; is_active: boolean; approved_at: string | null };
type QuoteSettings = { id?: string; singleton: boolean; quote_number_format: string; default_incoterm: string; default_payment_terms: string; default_validity_days: number };

export default function PublicQuotePricingManager({ token, products, onMessage }: {
  token: string; products: ProductOption[]; onMessage: (kind: "success" | "error", message: string) => void;
}) {
  const [rows, setRows] = useState<PublicPrice[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [values, setValues] = useState<Record<string, string>>({ SKD_USD: "", CKD_USD: "", SKD_CNY: "", CKD_CNY: "", min_order_quantity: "1" });
  const [settings, setSettings] = useState<QuoteSettings>({ singleton: true, quote_number_format: "YJ{YY}{MM}{DD}{SEQ3}", default_incoterm: "FOB", default_payment_terms: "30% T/T deposit, balance payable by T/T before shipment.", default_validity_days: 30 });
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const onMessageRef = useRef(onMessage);
  useEffect(() => { onMessageRef.current = onMessage; }, [onMessage]);
  const headers = useMemo(() => ({ apikey: KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" }), [token]);

  const load = useCallback(async () => {
    try {
      const [priceResponse, settingsResponse] = await Promise.all([
        fetch(API + "/rest/v1/crm_public_quote_prices?select=*&order=product_id,price_basis", { headers, cache: "no-store" }),
        fetch(API + "/rest/v1/crm_quote_settings?select=*&singleton=eq.true&limit=1", { headers, cache: "no-store" })
      ]);
      if (!priceResponse.ok) throw new Error(await priceResponse.text());
      if (!settingsResponse.ok) throw new Error(await settingsResponse.text());
      const priceData = await priceResponse.json() as PublicPrice[];
      const settingsData = await settingsResponse.json() as QuoteSettings[];
      setRows(priceData);
      if (settingsData[0]) setSettings(settingsData[0]);
      setLoaded(true);
    } catch (error) {
      onMessageRef.current("error", error instanceof Error ? error.message : "对外报价价格加载失败");
    }
  }, [headers]);

  useEffect(() => { void load(); }, [load]);

  const selected = products.find(product => product.id === selectedId);
  const selectedRows = useMemo(() => rows.filter(row => row.product_id === selectedId), [rows, selectedId]);
  useEffect(() => {
    const next: Record<string, string> = { SKD_USD: "", CKD_USD: "", SKD_CNY: "", CKD_CNY: "", min_order_quantity: "1" };
    for (const basis of bases) {
      const row = selectedRows.find(item => item.price_basis === basis.key && item.is_active);
      if (row) {
        next[basis.key] = String(row.unit_price);
        next.min_order_quantity = String(row.min_order_quantity);
      }
    }
    setValues(next);
  }, [selectedId, selectedRows]);

  async function savePrices(approve: boolean) {
    if (!selected) return;
    const entries = bases.map(base => ({ ...base, value: Number(values[base.key]) })).filter(row => values[row.key].trim() !== "");
    if (!entries.length || entries.some(row => !Number.isFinite(row.value) || row.value <= 0)) {
      onMessage("error", "至少填写一个有效的对外报价价格，价格必须大于 0。"); return;
    }
    const moq = Number(values.min_order_quantity);
    if (!Number.isInteger(moq) || moq < 1) { onMessage("error", "MOQ 必须为大于 0 的整数。"); return; }
    setBusy(true);
    try {
      const actorId = await currentUserId(token);
      for (const base of bases) {
        const current = rows.find(row => row.product_id === selected.id && row.price_basis === base.key);
        const raw = values[base.key].trim();
        if (!raw) {
          if (current?.is_active) {
            const response = await fetch(API + "/rest/v1/crm_public_quote_prices?id=eq." + current.id, {
              method: "PATCH", headers: { ...headers, Prefer: "return=minimal" },
              body: JSON.stringify({ is_active: false, status: "pending", approved_by: null, approved_at: null, updated_at: new Date().toISOString() })
            });
            if (!response.ok) throw new Error(await response.text());
          }
          continue;
        }
        const payload = {
          product_id: selected.id, price_basis: base.key, currency: base.currency, unit_price: Number(raw),
          min_order_quantity: moq, status: approve ? "approved" : "pending", is_active: true,
          created_by: actorId, approved_by: approve ? actorId : null,
          approved_at: approve ? new Date().toISOString() : null, updated_at: new Date().toISOString()
        };
        const response = await fetch(API + "/rest/v1/crm_public_quote_prices?on_conflict=product_id,price_basis", {
          method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(await response.text());
      }
      await load();
      onMessage("success", approve ? "对外报价价格已保存并批准，可用于官网自动报价及 CRM 报价。" : "对外报价价格已保存为待审核状态，暂不能用于自动报价。");
    } catch (error) {
      onMessage("error", error instanceof Error ? error.message : "对外报价价格保存失败");
    } finally { setBusy(false); }
  }

  async function saveSettings(event: React.FormEvent) {
    event.preventDefault();
    if (!settings.quote_number_format.includes("{YY}") || !settings.quote_number_format.includes("{MM}") ||
        !settings.quote_number_format.includes("{DD}") || !settings.quote_number_format.includes("{SEQ3}")) {
      onMessage("error", "编号格式必须包含 {YY}、{MM}、{DD}、{SEQ3} 四个变量。"); return;
    }
    setBusy(true);
    try {
      const payload = { singleton: true, quote_number_format: settings.quote_number_format.trim(),
        default_incoterm: settings.default_incoterm.trim(), default_payment_terms: settings.default_payment_terms.trim(),
        default_validity_days: Number(settings.default_validity_days), updated_at: new Date().toISOString() };
      const response = await fetch(API + "/rest/v1/crm_quote_settings?on_conflict=singleton", {
        method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error(await response.text());
      onMessage("success", "报价单默认条款和编号格式已保存。");
      await load();
    } catch (error) {
      onMessage("error", error instanceof Error ? error.message : "报价设置保存失败");
    } finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-xl border border-lime-300/50 bg-white p-4">
    <div><h3 className="text-base font-black text-slate-900">对外报价价格与报价单设置</h3>
      <p className="mt-1 text-xs leading-5 text-slate-500">这里维护的是客户可见的销售报价，不是供应商采购成本。只有管理员点击“保存并批准”后，价格才可用于官网自动报价和 CRM 正式报价。</p></div>
    <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
      <label className="text-sm font-semibold">选择产品
        <select value={selectedId} onChange={event => setSelectedId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5">
          <option value="">选择需要设置对外价格的产品</option>
          {products.map(product => <option key={product.id} value={product.id}>{product.model_code || product.name} · {product.name}{product.published ? "" : "（未发布）"}</option>)}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {bases.map(base => <label key={base.key} className="text-sm font-semibold">{base.label}
          <input type="number" min="0.01" step="0.01" value={values[base.key] || ""} onChange={event => setValues(current => ({ ...current, [base.key]: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" placeholder="未设置"/>
          <span className="mt-1 block text-[10px] font-normal text-slate-400">{selectedRows.find(row => row.price_basis === base.key)?.status === "approved" ? "已批准" : selectedRows.find(row => row.price_basis === base.key) ? "待审核 / 未批准" : "未设置"}</span>
        </label>)}
      </div>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="w-40 text-sm font-semibold">最小起订量 MOQ
        <input type="number" min="1" step="1" value={values.min_order_quantity} onChange={event => setValues(current => ({ ...current, min_order_quantity: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"/>
      </label>
      <button type="button" disabled={!selected || busy} onClick={() => void savePrices(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold disabled:opacity-50">保存为待审核</button>
      <button type="button" disabled={!selected || busy} onClick={() => void savePrices(true)} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-lime-300 disabled:opacity-50">保存并批准对外价格</button>
      <button type="button" disabled={busy} onClick={() => void load()} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">刷新</button>
    </div>
    {selected && <p className="text-xs text-slate-500">当前产品：{selected.name} · {selected.model_code || selected.id}。留空的价格类型将停用此前对应价格，不会自动补价。</p>}
    <form onSubmit={saveSettings} className="border-t border-slate-200 pt-4">
      <h4 className="font-bold text-slate-900">默认商务条款与编号规则</h4>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <label className="text-sm font-semibold">默认价格条款 / Incoterm
          <select value={settings.default_incoterm} onChange={event => setSettings(current => ({ ...current, default_incoterm: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5">
            {["EXW","FOB","CFR","CIF","DAP","DDP"].map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">报价有效期（天）
          <input type="number" min="1" max="365" value={settings.default_validity_days} onChange={event => setSettings(current => ({ ...current, default_validity_days: Number(event.target.value) }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"/>
        </label>
        <label className="text-sm font-semibold lg:col-span-3">默认付款条件
          <textarea rows={2} value={settings.default_payment_terms} onChange={event => setSettings(current => ({ ...current, default_payment_terms: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"/>
        </label>
        <label className="text-sm font-semibold lg:col-span-3">报价编号格式
          <input value={settings.quote_number_format} onChange={event => setSettings(current => ({ ...current, quote_number_format: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono"/>
          <span className="mt-1 block text-xs font-normal text-slate-500">变量：{"{YY}"} 年份后两位、{"{MM}"} 月份、{"{DD}"} 日期、{"{SEQ3}"} 三位流水号。默认：YJ{"{YY}{MM}{DD}{SEQ3}"}</span>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3"><button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-lime-300 disabled:opacity-50">保存默认报价设置</button><span className="text-xs text-slate-500">设置仅影响新生成的报价单；已生成报价保留原始商务条款快照。</span></div>
    </form>
    {loaded && <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">当前已配置 {rows.filter(row => row.status === "approved" && row.is_active).length} 条已批准对外价格。</div>}
  </section>;
}

async function currentUserId(token: string): Promise<string> {
  const response = await fetch(API + "/auth/v1/user", { headers: { apikey: KEY, Authorization: "Bearer " + token }, cache: "no-store" });
  if (!response.ok) throw new Error("无法确认当前管理员身份。");
  const user = await response.json() as { id: string };
  return user.id;
}
