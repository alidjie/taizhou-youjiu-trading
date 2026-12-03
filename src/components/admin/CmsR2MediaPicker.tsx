"use client";

import { useEffect, useMemo, useState } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

export type CmsMediaAsset = {
  id: string;
  public_url: string;
  original_name: string;
  alt_text?: string | null;
  image_title?: string | null;
  caption?: string | null;
  description?: string | null;
  file_size: number;
  width?: number | null;
  height?: number | null;
  image_role?: string;
  created_at?: string;
  collection?: string;
};

type CmsMediaFolder = { id: string; folder_name: string; model_code: string | null };

type Props = {
  accessToken: string;
  imageRole: "blog-cover" | "other";
  onSelect: (asset: CmsMediaAsset) => void;
  onClose: () => void;
};

export default function CmsR2MediaPicker({ accessToken, imageRole, onSelect, onClose }: Props) {
  const [assets, setAssets] = useState<CmsMediaAsset[]>([]);
  const [search, setSearch] = useState("");
  const [collection, setCollection] = useState("all");
  const [folders, setFolders] = useState<CmsMediaFolder[]>([]);
  const [uploadFolderId, setUploadFolderId] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({
        select: "id,public_url,original_name,alt_text,image_title,caption,description,file_size,width,height,image_role,created_at,collection",
        collection: "in.(products,content)",
        status: "eq.active",
        order: "created_at.desc",
        limit: "500"
      });
      const headers = { apikey: KEY, Authorization: "Bearer " + accessToken };
      const [response, folderResponse] = await Promise.all([
        fetch(API + "/rest/v1/crm_media_assets?" + query.toString(), { headers, cache: "no-store" }),
        fetch(API + "/rest/v1/crm_media_folders?select=id,folder_name,model_code&order=folder_name.asc", { headers, cache: "no-store" })
      ]);
      if (!response.ok) throw new Error(await response.text() || "读取 R2 图片资产失败。");
      if (!folderResponse.ok) throw new Error(await folderResponse.text() || "读取图片文件夹失败。");
      setAssets(await response.json() as CmsMediaAsset[]);
      setFolders(await folderResponse.json() as CmsMediaFolder[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取图片资产失败。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [accessToken]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return assets.filter(asset =>
      (collection === "all" || asset.collection === collection) &&
      (!term || [asset.original_name, asset.alt_text, asset.image_title, asset.caption, asset.description, asset.public_url]
        .some(value => (value || "").toLowerCase().includes(term)))
    );
  }, [assets, search, collection]);

  async function createFolder() {
    const name = newFolderName.trim();
    if (!name) return;
    setCreatingFolder(true);
    setError("");
    try {
      const response = await fetch(API + "/rest/v1/crm_media_folders?select=id,folder_name,model_code", {
        method: "POST",
        headers: { apikey: KEY, Authorization: "Bearer " + accessToken, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ folder_name: name, model_code: null })
      });
      if (!response.ok) throw new Error(await response.text() || "创建文件夹失败。");
      const rows = await response.json() as CmsMediaFolder[];
      const folder = rows[0];
      if (!folder) throw new Error("文件夹创建成功，但未返回目录信息。");
      setFolders(current => [...current, folder].sort((a,b) => a.folder_name.localeCompare(b.folder_name)));
      setUploadFolderId(folder.id);
      setNewFolderName("");
      setNotice("已创建文件夹，后续上传将保存到该目录。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建文件夹失败。");
    } finally {
      setCreatingFolder(false);
    }
  }

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("collection", "content");
      form.append("image_role", imageRole);
      if (uploadFolderId) form.append("folder_id", uploadFolderId);
      const response = await fetch("/api/crm/media/upload", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken },
        body: form
      });
      const result = await response.json() as { asset?: CmsMediaAsset; error?: string; optimization?: { outputBytes?: number } };
      if (!response.ok || !result.asset?.public_url) throw new Error(result.error || "图片上传到 R2 失败。");
      await load();
      setNotice("图片已上传至 R2 并登记到 CRM 图片资产库（" + Math.round((result.optimization?.outputBytes || result.asset.file_size || 0) / 1024) + " KB）。");
      onSelect(result.asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : "图片上传失败。");
    } finally {
      setUploading(false);
    }
  }

  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6">
    <section role="dialog" aria-modal="true" aria-label="选择 R2 图片资产" className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 sm:p-5">
        <div><h2 className="text-lg font-black">选择 R2 图片资产</h2><p className="mt-1 text-xs text-slate-500">读取 CRM 图片资产库中的产品图片和网站内容图片；上传前可选择已有文件夹或新建文件夹。</p></div>
        <button type="button" onClick={onClose} className="border border-slate-300 px-3 py-2 text-sm">关闭</button>
      </header>
      <div className="space-y-3 border-b border-slate-100 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索文件名、ALT、标题或 URL" className="min-w-0 flex-1 border border-slate-300 px-3 py-2 text-sm"/>
          <select value={collection} onChange={e => setCollection(e.target.value)} className="border border-slate-300 px-3 py-2 text-sm"><option value="all">全部图片</option><option value="products">产品图片</option><option value="content">网站内容图片</option></select>
          <button type="button" onClick={() => void load()} disabled={loading || uploading} className="border border-slate-300 px-3 py-2 text-xs">刷新</button>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <label className="text-xs font-bold text-slate-700">上传目标文件夹
            <select value={uploadFolderId} onChange={e => setUploadFolderId(e.target.value)} className="ml-2 min-w-48 border border-slate-300 bg-white px-3 py-2 text-xs font-normal">
              <option value="">未分类 / 根目录</option>
              {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.folder_name}{folder.model_code ? " · " + folder.model_code : ""}</option>)}
            </select>
          </label>
          <div className="flex flex-1 items-center gap-2">
            <input value={newFolderName} onChange={e => setNewFolderName(e.target.value)} placeholder="新建文件夹名称" className="min-w-0 flex-1 border border-slate-300 bg-white px-3 py-2 text-xs"/>
            <button type="button" onClick={() => void createFolder()} disabled={!newFolderName.trim() || creatingFolder} className="border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">{creatingFolder ? "创建中…" : "新建文件夹"}</button>
          </div>
          <label className="cursor-pointer bg-slate-900 px-4 py-2.5 text-xs font-bold text-white">{uploading ? "上传中…" : "上传新图片到 R2"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/tiff" disabled={uploading} onChange={upload} className="hidden"/></label>
        </div>
      </div>
      {error && <p role="alert" className="mx-4 mt-3 whitespace-pre-wrap bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mx-4 mt-3 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {loading ? <p className="py-12 text-center text-sm text-slate-500">正在读取图片资产…</p> :
          filtered.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {filtered.map(asset => <button key={asset.id} type="button" onClick={() => onSelect(asset)} className="overflow-hidden border border-slate-200 text-left transition hover:border-lime-500 hover:ring-2 hover:ring-lime-200">
              <img src={asset.public_url} alt={asset.alt_text || asset.image_title || ""} loading="lazy" className="aspect-[4/3] w-full bg-slate-100 object-contain"/>
              <div className="space-y-1 p-2">
                <p className="line-clamp-2 break-all text-xs font-semibold">{asset.original_name}</p>
                <p className="text-[10px] text-slate-500">{asset.collection === "products" ? "产品图片" : "网站内容图片"} · {asset.width && asset.height ? asset.width + " × " + asset.height + " px · " : ""}{(asset.file_size / 1024).toFixed(1)} KB</p>
                <p className="line-clamp-2 text-[10px] text-slate-500">{asset.alt_text || asset.caption || "未填写 ALT / Caption"}</p>
              </div>
            </button>)}
          </div> : <div className="py-12 text-center text-sm text-slate-500">没有找到匹配的图片。可使用右上方按钮上传新图片到 R2。</div>}
      </div>
      <footer className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">显示 {filtered.length} / {assets.length} 张图片 · 原 Supabase 图片不会在此处删除或改写</footer>
    </section>
  </div>;
}
