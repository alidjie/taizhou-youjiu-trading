"use client";

import { useMemo, useState } from "react";

type Factory = { id: string; factory_code: string; name: string; status: string };
type ExistingProduct = { id: string; model_code: string | null; name: string };
type ImportRow = {
  model_code: string; name: string; category: string; factory_code: string;
  short_description: string; description: string;
  skd_price_usd: string; skd_price_cny: string; ckd_price_usd: string;
  ckd_price_cny: string; packing_quantity_40hq: string;
  imageFile?: File; error?: string;
};
type Props = {
  role: "admin" | "factory" | "sales";
  factoryId: string | null;
  factories: Factory[];
  products: ExistingProduct[];
  onImport: (row: ImportRow, factoryId: string, image: File) => Promise<void>;
};

const columns: (keyof ImportRow)[] = [
  "model_code","name","category","factory_code","short_description","description",
  "skd_price_usd","skd_price_cny","ckd_price_usd","ckd_price_cny","packing_quantity_40hq"
];
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); if (row.some(x => x.trim())) rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}

export default function CRMProductBulkImport({ role, factoryId, factories, products, onImport }: Props) {
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string[]>([]);
  const [error, setError] = useState("");
  const matches = useMemo(() => rows.map(row => {
    const exact = files.filter(file => {
      const base = file.name.replace(/\.[^.]+$/, "");
      return normalize(base) === normalize(row.model_code);
    });
    return exact.length === 1 ? exact[0] : undefined;
  }), [rows, files]);
  const prepared = useMemo(() => rows.map((row, index) => {
    const problems: string[] = [];
    if (!row.model_code.trim()) problems.push("缺少 ITEM 型号");
    if (!row.name.trim()) problems.push("缺少产品名称");
    if (products.some(p => normalize(p.model_code || "") === normalize(row.model_code))) problems.push("型号已存在");
    const factory = role === "factory" ? factories.find(f => f.id === factoryId) : factories.find(f => f.factory_code.toLowerCase() === row.factory_code.toLowerCase());
    if (!factory) problems.push("工厂代码无效");
    if (!matches[index]) problems.push(files.some(f => normalize(f.name.replace(/\.[^.]+$/, "")) === normalize(row.model_code)) ? "图片匹配不唯一" : "缺少同型号主图");
    const hasPrice = [row.skd_price_usd,row.skd_price_cny,row.ckd_price_usd,row.ckd_price_cny,row.packing_quantity_40hq].some(v => v.trim() !== "");
    if (!hasPrice) problems.push("缺少价格或 40HQ 装箱量");
    return { ...row, imageFile: matches[index], error: problems.join("；"), factoryId: factory?.id || "" };
  }), [rows, products, factories, role, factoryId, matches, files]);
  const validCount = prepared.filter(row => !row.error).length;

  async function readCsv(file?: File) {
    if (!file) return;
    setError(""); setReport([]);
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("当前版本请先在 Excel 中选择“另存为 CSV UTF-8（逗号分隔）”，再上传。原始 XLSX 导入将在下一阶段接入。");
      return;
    }
    const data = parseCsv(await file.text());
    if (data.length < 2) { setError("CSV 至少需要一行表头和一行产品数据。"); return; }
    const headers = data[0].map(x => x.trim().toLowerCase());
    const missing = ["model_code","name"].filter(x => !headers.includes(x));
    if (missing.length) { setError("CSV 缺少必需列：" + missing.join(", ")); return; }
    const parsed = data.slice(1).map(values => {
      const record = Object.fromEntries(headers.map((header, i) => [header, values[i] || ""])) as Record<string,string>;
      return Object.fromEntries(columns.map(key => [key, record[key] || (key === "category" ? "electric-motorcycles" : "")])) as ImportRow;
    });
    setRows(parsed);
  }

  async function runImport() {
    if (role === "sales") return;
    if (!validCount) { setError("没有满足全部校验条件的产品，暂不能导入。"); return; }
    setBusy(true); setError(""); setReport([]);
    const results: string[] = [];
    for (const row of prepared) {
      if (row.error || !row.imageFile) { results.push(row.model_code + "：跳过（" + row.error + "）"); continue; }
      const factory = role === "factory" ? factories.find(f => f.id === factoryId) : factories.find(f => f.id === row.factoryId);
      if (!factory) { results.push(row.model_code + "：失败（工厂不存在）"); continue; }
      try { await onImport(row, factory.id, row.imageFile); results.push(row.model_code + "：导入成功"); }
      catch (e) { results.push(row.model_code + "：失败（" + (e instanceof Error ? e.message : "未知错误") + "）"); }
      setReport([...results]);
    }
    setReport(results); setBusy(false);
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-bold">批量导入与图片匹配</h3><p className="mt-1 text-xs text-slate-500">通过 Excel 导出的 CSV UTF-8 导入；主图按 ITEM 型号精确匹配。每条产品独立写入，失败记录保留。</p></div>
      <a className="rounded-lg border border-slate-300 px-3 py-2 text-sm" href={"data:text/csv;charset=utf-8," + encodeURIComponent([columns.join(","),["G18","G18","electric-motorcycles","FACTORY_CODE","","","","","","",""].join(",")].join("\r\n"))} download="youjiu-product-import-template.csv">下载导入模板</a>
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-sm">产品 CSV 文件<input type="file" accept=".csv,text/csv" onChange={e => void readCsv(e.target.files?.[0])} className="mt-2 block w-full text-xs"/></label>
      <label className="text-sm">产品主图（可多选，文件名须与 ITEM 型号一致）<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple onChange={e => setFiles(Array.from(e.target.files || []))} className="mt-2 block w-full text-xs"/></label>
    </div>
    {rows.length > 0 && <div className="flex flex-wrap gap-3 text-sm"><span>CSV 产品：<b>{rows.length}</b></span><span>图片文件：<b>{files.length}</b></span><span>可导入：<b className="text-emerald-700">{validCount}</b></span><span>需修正：<b className="text-red-700">{prepared.length-validCount}</b></span></div>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {rows.length > 0 && <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[850px] text-left text-xs"><thead className="bg-slate-50"><tr><th className="p-2">ITEM</th><th className="p-2">产品名称</th><th className="p-2">工厂</th><th className="p-2">主图匹配</th><th className="p-2">SKD USD</th><th className="p-2">CKD USD</th><th className="p-2">校验</th></tr></thead><tbody>{prepared.map((row,i)=><tr key={row.model_code + i} className="border-t"><td className="p-2 font-semibold">{row.model_code}</td><td className="p-2">{row.name}</td><td className="p-2">{row.factory_code || (role === "factory" ? "本厂" : "未指定")}</td><td className="p-2">{row.imageFile?.name || "未匹配"}</td><td className="p-2">{row.skd_price_usd || "—"}</td><td className="p-2">{row.ckd_price_usd || "—"}</td><td className={"p-2 " + (row.error ? "text-red-700" : "text-emerald-700")}>{row.error || "通过"}</td></tr>)}</tbody></table></div>}
    <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={busy || !validCount} onClick={() => void runImport()} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? "正在导入…" : "导入通过校验的产品（" + validCount + "）"}</button><button type="button" onClick={() => {setRows([]);setFiles([]);setReport([]);setError("");}} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">清空</button></div>
    {report.length > 0 && <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1"><b>导入结果</b>{report.map((line,i)=><p key={i}>{line}</p>)}<button type="button" onClick={() => {const csv="result\r\n"+report.map(x=>'"'+x.replace(/"/g,'""')+'"').join("\r\n");const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="youjiu-import-report.csv";a.click();URL.revokeObjectURL(url);}} className="mt-2 underline">导出导入结果 CSV</button></div>}
  </section>;
}
