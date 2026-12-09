"use client";

import { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type PublicationLog = {
  id: number;
  content_type: "blog" | "faq";
  content_id: string;
  content_title: string;
  scheduled_at: string | null;
  executed_at: string;
  result: "published" | "failed";
  attempt: number;
  error_message: string | null;
};

function beijingTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23"
  }).format(new Date(value));
}

export default function PublicationHistory({ accessToken }: { accessToken: string }) {
  const [items, setItems] = useState<PublicationLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        API + "/rest/v1/cms_publication_logs?select=*&order=executed_at.desc&limit=100",
        { headers: { apikey: KEY, Authorization: "Bearer " + accessToken }, cache: "no-store" }
      );
      if (!response.ok) throw new Error(await response.text() || "读取自动发布记录失败。");
      setItems(await response.json() as PublicationLog[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取自动发布记录失败。");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { void load(); }, [load]);

  return <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
      <div>
        <h3 className="text-lg font-black">自动发布执行记录</h3>
        <p className="mt-1 text-xs text-slate-500">显示最近 100 条 Blog / FAQ 定时发布结果，所有时间均为北京时间。</p>
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold disabled:opacity-50">{loading ? "刷新中…" : "刷新记录"}</button>
    </div>
    {error && <div role="alert" className="m-5 whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-xs">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            <th className="px-4 py-3 font-bold">内容类型</th>
            <th className="px-4 py-3 font-bold">内容标题</th>
            <th className="px-4 py-3 font-bold">计划发布时间</th>
            <th className="px-4 py-3 font-bold">执行时间</th>
            <th className="px-4 py-3 font-bold">结果</th>
            <th className="px-4 py-3 font-bold">尝试次数</th>
            <th className="px-4 py-3 font-bold">失败原因</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map(item => <tr key={item.id} className="align-top">
            <td className="whitespace-nowrap px-4 py-3 font-bold">{item.content_type === "blog" ? "Blog" : "FAQ"}</td>
            <td className="max-w-[260px] px-4 py-3 font-semibold text-slate-800">{item.content_title}</td>
            <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">{beijingTime(item.scheduled_at)}</td>
            <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">{beijingTime(item.executed_at)}</td>
            <td className="px-4 py-3"><span className={item.result === "published" ? "rounded bg-emerald-50 px-2 py-1 font-bold text-emerald-700" : "rounded bg-red-50 px-2 py-1 font-bold text-red-700"}>{item.result === "published" ? "发布成功" : "执行失败"}</span></td>
            <td className="px-4 py-3 tabular-nums">{item.attempt}</td>
            <td className="max-w-[280px] whitespace-pre-wrap px-4 py-3 text-red-700">{item.error_message || "—"}</td>
          </tr>)}
          {!items.length && !loading && <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">暂无自动发布执行记录。</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
