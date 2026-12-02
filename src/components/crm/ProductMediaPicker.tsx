"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Asset = {
  id: string;
  public_url: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  folder_id: string | null;
  image_role: string;
  created_at: string;
};
type Folder = { id: string; folder_name: string; model_code: string | null };

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const roleLabels: Record<string, string> = {
  hero: "主图", front: "正面图", left: "左侧图", right: "右侧图", rear: "背面图",
  detail: "细节图", banner: "桌面 Banner", "mobile-banner": "移动 Banner",
  "blog-cover": "Blog 封面", factory: "工厂展示", logo: "Logo", other: "正文 / 其他"
};

export default function ProductMediaPicker({
  token, multiple, initialUrls = [], onClose, onConfirm
}: {
  token: string;
  multiple: boolean;
  initialUrls?: string[];
  onClose: () => void;
  onConfirm: (urls: string[]) => void;
}) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selected, setSelected] = useState<string[]>(initialUrls);
  const [query, setQuery] = useState("");
  const [folderId, setFolderId] = useState("all");
  const [role, setRole] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const headers = { apikey: KEY, Authorization: "Bearer " + token };
      const [assetResponse, folderResponse] = await Promise.all([
        fetch(API + "/rest/v1/crm_media_assets?select=id,public_url,original_name,mime_type,file_size,width,height,alt_text,folder_id,image_role,created_at&collection=eq.products&status=eq.active&order=created_at.desc&limit=1000", { headers, cache: "no-store" }),
        fetch(API + "/rest/v1/crm_media_folders?select=id,folder_name,model_code&order=folder_name.asc", { headers, cache: "no-store" })
      ]);
      if (!assetResponse.ok) throw new Error("读取图片资产失败：" + await assetResponse.text());
      if (!folderResponse.ok) throw new Error("读取图片目录失败：" + await folderResponse.text());
      setAssets(await assetResponse.json() as Asset[]);
      setFolders(await folderResponse.json() as Folder[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "图片资产加载失败。");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => assets.filter(asset => {
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || [asset.original_name, asset.alt_text || "", asset.public_url].some(v => v.toLowerCase().includes(q));
    return matchesQuery && (folderId === "all" || asset.folder_id === folderId) && (role === "all" || asset.image_role === role);
  }), [assets, query, folderId, role]);

  const toggle = (url: string) => {
    setSelected(current => {
      if (current.includes(url)) return current.filter(item => item !== url);
      return multiple ? [...current, url] : [url];
    });
  };

  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6">
    <section role="dialog" aria-modal="true" aria-labelledby="product-media-picker-title" className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div><h3 id="product-media-picker-title" className="text-lg font-bold">从图片资产库选择{multiple ? "多角度图片" : "产品主图"}</h3><p className="mt-1 text-xs text-slate-500">仅显示图片资产库中已启用的产品图片；不会重复上传或复制文件。</p></div>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">关闭</button>
      </header>
      <div className="grid gap-2 border-b border-slate-200 p-4 sm:grid-cols-[minmax(0,1fr)_220px_160px]">
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索图片名称、ALT 或 URL" className="min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <select value={folderId} onChange={e => setFolderId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="all">全部型号目录</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.folder_name}{folder.model_code ? " · " + folder.model_code : ""}</option>)}</select>
        <select value={role} onChange={e => setRole(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="all">全部图片类型</option>{Object.entries(roleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {loading ? <p className="py-12 text-center text-sm text-slate-500">正在读取图片资产库…</p> : visible.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visible.map(asset => {
            const active = selected.includes(asset.public_url);
            return <button type="button" key={asset.id} onClick={() => toggle(asset.public_url)} aria-pressed={active} className={"overflow-hidden rounded-xl border text-left transition " + (active ? "border-lime-500 ring-2 ring-lime-400" : "border-slate-200 hover:border-slate-400")}>
              <div className="relative aspect-square bg-slate-50"><img src={asset.public_url} alt={asset.alt_text || asset.original_name} loading="lazy" className="h-full w-full object-contain" />{active && <span className="absolute right-2 top-2 rounded-full bg-lime-500 px-2 py-1 text-xs font-bold text-slate-950">已选</span>}</div>
              <div className="space-y-1 p-2"><p className="truncate text-xs font-semibold" title={asset.original_name}>{asset.original_name}</p><p className="text-[11px] text-slate-500">{roleLabels[asset.image_role] || "其他"} · {(asset.file_size / 1024).toFixed(1)} KB</p><p className="text-[10px] text-slate-400">{asset.width && asset.height ? asset.width + " × " + asset.height + " px" : "尺寸未知"}</p></div>
            </button>;
          })}
        </div> : <div className="rounded-xl border border-dashed border-slate-300 py-16 text-center text-sm text-slate-500">没有符合条件的产品图片。请先到 CRM「图片资产库」上传并归类。</div>}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
        <p className="text-sm text-slate-500">当前显示 {visible.length} 张 · 已选 {selected.length} 张</p>
        <div className="flex gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">取消</button><button type="button" disabled={!selected.length} onClick={() => { onConfirm(selected); onClose(); }} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">确认选择{selected.length ? "（" + selected.length + "）" : ""}</button></div>
      </footer>
    </section>
  </div>;
}
