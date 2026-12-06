"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useCRMAuth } from "../auth/CRMAuthProvider";

type Customer = {
  id: string; company_name: string; contact_name: string; email: string | null;
  phone: string | null; whatsapp: string | null; website: string | null;
  address: string | null; country: string; city: string | null; owner_id: string;
  status: "prospect" | "following" | "won" | "lost"; tags: string[];
  notes: string | null; last_contacted_at: string | null; next_followup_at: string | null;
  created_at: string; updated_at: string;
};
type SalesOwner = { user_id: string; username: string; full_name: string | null; role: string; is_active: boolean };
type Followup = { id: string; method: string; summary: string; followed_at: string; next_followup_at: string | null };
type Related = { id: string; quote_no?: string; order_no?: string; status: string; total_usd?: number; total_cny?: number; created_at?: string; order_date?: string };

type CustomerDraft = { company_name: string; contact_name: string; email: string; phone: string; whatsapp: string; website: string; address: string; country: string; city: string; notes: string; tags: string; status: Customer["status"] };
const empty: CustomerDraft = { company_name: "", contact_name: "", email: "", phone: "", whatsapp: "", website: "", address: "", country: "", city: "", notes: "", tags: "", status: "prospect" as Customer["status"] };
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-lime-500";
const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const btn = "rounded-xl bg-[#A3E635] px-4 py-2.5 text-sm font-bold text-[#07111F] disabled:opacity-50";
const secondary = "rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700";

export default function CustomerPage() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, userId, authReady, authError, login, logout, req } = useCRMAuth();
  const parts = pathname.split("/").filter(Boolean);
  const mode = parts.length === 2 ? "list" : parts[2] === "new" ? "new" : parts[3] === "edit" ? "edit" : "detail";
  const id = mode === "detail" || mode === "edit" ? parts[2] : "";
  const [rows, setRows] = useState<Customer[]>([]);
  const [owners, setOwners] = useState<SalesOwner[]>([]);
  const [ownerId, setOwnerId] = useState("");
  const [record, setRecord] = useState<Customer | null>(null);
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [quotes, setQuotes] = useState<Related[]>([]);
  const [orders, setOrders] = useState<Related[]>([]);
  const [draft, setDraft] = useState<CustomerDraft>(empty);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [followupDraft, setFollowupDraft] = useState({ method: "email", summary: "", next_followup_at: "" });

  const loadList = useCallback(async () => {
    const data = await req<Customer[]>("crm_customers?select=*&order=updated_at.desc&limit=1000");
    setRows(data);
  }, [req]);

  const loadRecord = useCallback(async () => {
    if (!id) return;
    const data = await req<Customer[]>("crm_customers?select=*&id=eq." + encodeURIComponent(id) + "&limit=1");
    const item = data[0] || null;
    setRecord(item);
    if (!item) return;
    setOwnerId(item.owner_id || "");
    const [f, q, o] = await Promise.all([
      req<Followup[]>("crm_customer_followups?select=*&customer_id=eq." + encodeURIComponent(id) + "&order=followed_at.desc&limit=200"),
      req<Related[]>("crm_quotes?select=id,quote_no,status,total_usd,total_cny,created_at&customer_id=eq." + encodeURIComponent(id) + "&order=created_at.desc&limit=100"),
      req<Related[]>("crm_orders?select=id,order_no,status,total_usd,total_cny,order_date&customer_id=eq." + encodeURIComponent(id) + "&order=order_date.desc&limit=100"),
    ]);
    setFollowups(f); setQuotes(q); setOrders(o);
    setDraft({ company_name: item.company_name || "", contact_name: item.contact_name || "", email: item.email || "", phone: item.phone || "", whatsapp: item.whatsapp || "", website: item.website || "", address: item.address || "", country: item.country || "", city: item.city || "", notes: item.notes || "", tags: (item.tags || []).join(", "), status: item.status || "prospect" });
  }, [id, req]);

  useEffect(() => {
    if (profile?.role !== "admin") return;
    void req<SalesOwner[]>("crm_user_profiles?select=user_id,username,full_name,role,is_active&role=in.(admin,sales)&is_active=eq.true&order=full_name.asc").then(setOwners).catch(e => setError(e instanceof Error ? e.message : "客户负责人列表加载失败。"));
  }, [profile?.role, req]);

  useEffect(() => {
    if (!profile) return;
    setBusy(true); setError("");
    const task = mode === "list" ? loadList() : loadRecord();
    void task.catch(e => setError(e instanceof Error ? e.message : "客户资料加载失败。")).finally(() => setBusy(false));
  }, [profile, mode, loadList, loadRecord]);

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const payload = {
        company_name: draft.company_name.trim(), contact_name: draft.contact_name.trim(),
        email: draft.email.trim() || null, phone: draft.phone.trim() || null,
        whatsapp: draft.whatsapp.trim() || null, website: draft.website.trim() || null,
        address: draft.address.trim() || null, country: draft.country.trim(), city: draft.city.trim() || null,
        notes: draft.notes.trim() || null, tags: draft.tags.split(",").map(x => x.trim()).filter(Boolean),
        status: draft.status,
      };
      if (!payload.company_name || !payload.country) throw new Error("公司名称和国家为必填项。");
      const assignedOwner = profile?.role === "admin" ? (ownerId || userId) : userId;
      if (profile?.role === "admin" && assignedOwner !== userId && !owners.some(o => o.user_id === assignedOwner && o.role === "sales" && o.is_active)) throw new Error("请选择有效的在职销售员或当前管理员作为客户负责人。");
      if (mode === "new") {
        const created = await req<Customer[]>("crm_customers?select=id", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ ...payload, owner_id: assignedOwner, status: payload.status }) });
        const newId = created[0]?.id;
        if (!newId) throw new Error("客户已提交，但未能读取新客户编号，请刷新客户列表确认是否创建成功。");
        router.replace("/crm/customers/" + newId);
      } else {
        await req("crm_customers?id=eq." + encodeURIComponent(id), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...payload, ...(profile?.role === "admin" ? { owner_id: assignedOwner } : {}) }) });
        router.push("/crm/customers/" + id);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "保存客户失败。"); }
    finally { setBusy(false); }
  }

  async function addFollowup(e: FormEvent) {
    e.preventDefault(); if (!record) return; setBusy(true); setError("");
    try {
      const next = followupDraft.next_followup_at ? new Date(followupDraft.next_followup_at).toISOString() : null;
      await req("crm_customer_followups", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ customer_id: record.id, created_by: userId, method: followupDraft.method, summary: followupDraft.summary.trim(), followed_at: new Date().toISOString(), next_followup_at: next }) });
      await req("crm_customers?id=eq." + encodeURIComponent(record.id), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ last_contacted_at: new Date().toISOString(), next_followup_at: next }) });
      setFollowupDraft({ method: "email", summary: "", next_followup_at: "" }); await loadRecord(); setNotice("跟进记录已保存。");
    } catch (e) { setError(e instanceof Error ? e.message : "添加跟进失败。"); }
    finally { setBusy(false); }
  }

  const filtered = useMemo(() => rows.filter(r => (statusFilter === "all" || r.status === statusFilter) && [r.company_name, r.contact_name, r.country, r.email || ""].join(" ").toLowerCase().includes(query.toLowerCase())), [rows, query, statusFilter]);

  async function removeCustomer() {
    if (!record || !window.confirm("确认删除该客户档案？如果已关联报价或订单，系统会阻止删除以保护业务历史。")) return;
    setBusy(true); setError("");
    try { await req("crm_customers?id=eq." + encodeURIComponent(record.id), { method: "DELETE", headers: { Prefer: "return=minimal" } }); router.replace("/crm/customers"); }
    catch (e) { setError("客户未删除：可能已关联报价或订单。请保留客户档案并调整为已流失。详细信息：" + (e instanceof Error ? e.message : "删除失败")); }
    finally { setBusy(false); }
  }

  if (!authReady) return <main className="min-h-screen bg-[#07111F] p-10 text-[#A3E635]">正在恢复 CRM 登录状态…</main>;
  if (profile?.role === "factory") return <main className="min-h-screen bg-[#07111F] p-10 text-white"><h1 className="text-xl font-bold">当前账号无权访问客户管理</h1><button className={btn + " mt-4"} onClick={() => router.replace("/crm/products")}>返回产品库</button></main>;
  if (!profile) return <main className="flex min-h-screen items-center justify-center bg-[#07111F] p-5"><form className="w-full max-w-md space-y-4 rounded-2xl bg-white p-7" onSubmit={async e => { e.preventDefault(); try { await login(email, password); } catch (x) { setError(x instanceof Error ? x.message : "登录失败"); } }}><h1 className="text-xl font-black">YOUJIU CRM 登录</h1><input className={field} value={email} onChange={e => setEmail(e.target.value)} placeholder="用户名 / 邮箱" /><input className={field} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="密码" /><button className={btn}>登录</button>{(error || authError) && <p className="text-sm text-red-600">{error || authError}</p>}</form></main>;

  const heading = mode === "list" ? "客户管理" : mode === "new" ? "新建客户" : mode === "edit" ? "编辑客户档案" : "客户详情";
  return <main className="min-h-screen bg-[#F3F6F8] text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#07111F] px-6 py-4 text-white"><div><p className="text-xs font-bold tracking-[.2em] text-[#A3E635]">YOUJIU BUSINESS SYSTEM</p><h1 className="mt-1 text-xl font-black">客户管理 / {heading}</h1></div><div className="flex gap-2"><button className={secondary} onClick={() => router.push("/crm")}>CRM 首页</button><button className={secondary} onClick={() => router.push("/crm/customers")}>客户列表</button><button className={secondary} onClick={() => void logout()}>退出</button></div></header>
    <section className="mx-auto max-w-7xl space-y-5 p-5 md:p-8">
      {(error || notice) && <div className={panel}><p className={error ? "text-red-600" : "text-emerald-700"}>{error || notice}</p></div>}
      {mode === "list" && <><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-black">客户档案</h2><p className="mt-1 text-sm text-slate-500">独立管理客户资料、状态与后续跟进。</p></div><button className={btn} onClick={() => router.push("/crm/customers/new")}>＋ 新建客户</button></div><div className={panel}><div className="grid gap-3 md:grid-cols-[1fr_220px]"><input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索公司、联系人、国家或邮箱" /><select className={field} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">全部客户状态</option><option value="prospect">潜在客户</option><option value="following">跟进中</option><option value="won">已成交</option><option value="lost">已流失</option></select></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b text-slate-500"><th className="p-3">公司名称</th><th className="p-3">联系人</th><th className="p-3">国家</th><th className="p-3">状态</th><th className="p-3">下次跟进</th><th className="p-3">操作</th></tr></thead><tbody>{filtered.map(r => <tr key={r.id} className="border-b border-slate-100"><td className="p-3 font-semibold">{r.company_name}</td><td className="p-3">{r.contact_name}</td><td className="p-3">{r.country}</td><td className="p-3">{r.status}</td><td className="p-3">{r.next_followup_at ? new Date(r.next_followup_at).toLocaleDateString() : "—"}</td><td className="p-3"><button className="font-bold text-emerald-700" onClick={() => router.push("/crm/customers/" + r.id)}>查看详情</button></td></tr>)}</tbody></table>{!filtered.length && <p className="p-6 text-center text-slate-500">暂无客户记录</p>}</div></div></>}
      {(mode === "new" || mode === "edit") && <form onSubmit={save} className={panel}><div className="grid gap-4 md:grid-cols-2">{([["company_name","公司名称"],["contact_name","联系人"],["email","邮箱"],["phone","电话"],["whatsapp","WhatsApp"],["website","网站"],["country","国家"],["city","城市"],["address","地址"],["tags","标签（逗号分隔）"]] as const).map(([key,label]) => <label key={key} className="space-y-1 text-sm font-semibold">{label}<input className={field} required={key === "company_name" || key === "country"} value={draft[key]} onChange={e => setDraft(v => ({...v,[key]:e.target.value}))} /></label>)}{profile.role === "admin" && <label className="space-y-1 text-sm font-semibold">客户负责人<select className={field} value={ownerId || userId} onChange={e => setOwnerId(e.target.value)}><option value={userId}>当前管理员</option>{owners.filter(o => o.role === "sales").map(o => <option key={o.user_id} value={o.user_id}>{o.full_name || o.username}</option>)}</select></label>}<label className="space-y-1 text-sm font-semibold">客户状态<select className={field} value={draft.status} onChange={e => setDraft(v => ({...v,status:e.target.value as Customer["status"]}))}><option value="prospect">潜在客户</option><option value="following">跟进中</option><option value="won">已成交</option><option value="lost">已流失</option></select></label><label className="space-y-1 text-sm font-semibold md:col-span-2">备注<textarea className={field} rows={4} value={draft.notes} onChange={e => setDraft(v => ({...v,notes:e.target.value}))} /></label></div><div className="mt-5 flex gap-2"><button className={btn} disabled={busy}>保存客户</button><button type="button" className={secondary} onClick={() => router.back()}>取消</button></div></form>}
      {mode === "detail" && record && <><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-2xl font-black">{record.company_name}</h2><p className="mt-1 text-sm text-slate-500">{record.contact_name} · {record.country}{record.city ? " / " + record.city : ""}</p></div><div className="flex gap-2"><button className={btn} onClick={() => router.push("/crm/customers/" + id + "/edit")}>编辑客户</button><button className={secondary} onClick={() => void removeCustomer()}>删除客户</button></div></div><div className="grid gap-4 lg:grid-cols-2"><div className={panel}><h3 className="mb-3 font-bold">客户资料</h3><dl className="grid grid-cols-2 gap-3 text-sm">{[["邮箱",record.email],["电话",record.phone],["WhatsApp",record.whatsapp],["网站",record.website],["地址",record.address],["状态",record.status],["标签",(record.tags || []).join(", ")],["备注",record.notes]].map(([k,v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="mt-1 break-words">{v || "—"}</dd></div>)}</dl></div><div className={panel}><h3 className="mb-3 font-bold">新增跟进</h3><form onSubmit={addFollowup} className="space-y-3"><select className={field} value={followupDraft.method} onChange={e => setFollowupDraft(v => ({...v,method:e.target.value}))}><option value="email">邮件</option><option value="whatsapp">WhatsApp</option><option value="phone">电话</option><option value="meeting">会议</option><option value="other">其他</option></select><textarea required className={field} rows={3} placeholder="跟进内容" value={followupDraft.summary} onChange={e => setFollowupDraft(v => ({...v,summary:e.target.value}))} /><label className="block text-sm">下次跟进日期<input className={field} type="date" value={followupDraft.next_followup_at} onChange={e => setFollowupDraft(v => ({...v,next_followup_at:e.target.value}))} /></label><button className={btn} disabled={busy}>保存跟进</button></form></div></div><div className="grid gap-4 lg:grid-cols-3"><div className={panel}><h3 className="font-bold">跟进记录 ({followups.length})</h3>{followups.map(f => <div key={f.id} className="border-b py-3 text-sm"><p>{f.summary}</p><p className="mt-1 text-xs text-slate-500">{f.method} · {new Date(f.followed_at).toLocaleString()}</p></div>)}</div><div className={panel}><h3 className="font-bold">关联报价 ({quotes.length})</h3>{quotes.map(q => <div key={q.id} className="border-b py-3 text-sm">{q.quote_no} · {q.status}</div>)}</div><div className={panel}><h3 className="font-bold">关联订单 ({orders.length})</h3>{orders.map(o => <div key={o.id} className="border-b py-3 text-sm">{o.order_no} · {o.status}</div>)}</div></div></>}
      {busy && <p className="text-sm text-slate-500">正在处理…</p>}
    </section>
  </main>;
}
