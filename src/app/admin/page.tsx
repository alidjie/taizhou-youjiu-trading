"use client";

import Link from "next/link";
import BlogManager from "../../components/admin/BlogManager";
import FAQManager from "../../components/admin/FAQManager";
import ProductMarketingEditor from "../../components/admin/ProductMarketingEditor";
import ImageMigrationManager from "../../components/admin/ImageMigrationManager";
import VisitorMonitor from "../../components/admin/VisitorMonitor";
import { convertImageToWebP } from "../../lib/image-upload";
import { useEffect, useMemo, useState } from "react";

type Inquiry = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  country: string;
  phone: string | null;
  product_category: string | null;
  product_name: string | null;
  quantity: string | null;
  message: string;
  status: string;
  created_at: string;
};

type Product = {
  id: string;
  slug: string;
  name: string;
  model_code: string | null;
  category: string;
  image: string | null;
  hero_image: string | null;
  gallery: string[] | null;
  short_description: string | null;
  description: string | null;
  specs: string[] | null;
  features: string[] | null;
  specifications: Record<string, string> | null;
  certifications: string[] | null;
  featured: boolean;
  published: boolean;
  sort_order: number;
  seo_title: string | null;
  seo_description: string | null;
};

type BulkProductRow = {
  name: string; slug: string; model_code: string; category: string;
  hero_image: string; gallery: string; short_description: string; description: string;
  specifications: string; features: string; certifications: string;
  featured: boolean; published: boolean; sort_order: number;
  seo_title: string; seo_description: string;
};

function bulkProductQuality(row: BulkProductRow) {
  const checks = [
    ["主图", Boolean(row.hero_image?.trim())],
    ["图片集", Boolean(row.gallery?.trim())],
    ["产品描述", Boolean(row.short_description?.trim() && row.description?.trim())],
    ["规格参数", Boolean(row.specifications?.trim())],
    ["Features", Boolean(row.features?.trim())],
    ["SEO", Boolean(row.seo_title?.trim() && row.seo_description?.trim())],
  ] as const;
  return { checks, score: Math.round(checks.filter(([,ok]) => ok).length / checks.length * 100), missing: checks.filter(([,ok]) => !ok).map(([label]) => label) };
}

type ProductDraft = {
  id: string;
  name: string;
  slug: string;
  model_code: string;
  category: string;
  hero_image: string;
  gallery_text: string;
  short_description: string;
  description: string;
  specifications_text: string;
  features_text: string;
  certifications_text: string;
  featured: boolean;
  published: boolean;
  sort_order: string;
  seo_title: string;
  seo_description: string;
};

type ContentBlock = {
  key: string;
  page: string;
  label: string;
  content: Record<string, string>;
  published: boolean;
  sort_order: number;
};

type ContentDraft = {
  key: string;
  page: string;
  label: string;
  content: Record<string, string>;
  published: boolean;
};

type AuthResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  msg?: string;
  message?: string;
};

type XlsxSheet = Record<string, unknown>;
type XlsxWorkbook = { SheetNames: string[]; Sheets: Record<string, XlsxSheet | undefined> };
type XlsxApi = {
  read: (data: ArrayBuffer, options: { type: "array" }) => XlsxWorkbook;
  utils: { sheet_to_json: (sheet: XlsxSheet, options: { defval: string; raw: boolean }) => unknown[] };
};

const CMS_SESSION_KEY = "youjiu-cms-session";
const DRAFT_SYNC_QUEUE_KEY = "youjiu-draft-sync-retry-v1";

const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

const categories = [
  { value: "electric-motorcycles", label: "Electric Motorcycles" },
  { value: "electric-bicycles", label: "Electric Bicycles" },
  { value: "electric-motors", label: "Electric Motors" },
  { value: "suspension-systems", label: "Suspension Systems" }
];

const contentFieldLabels: Record<string, string> = {
  eyebrow: "眉题 / 小标题",
  headline_before: "主标题（第一行）",
  headline_accent: "主标题（强调行）",
  headline_after: "主标题（第三行）",
  headline: "主标题",
  subtitle: "副标题",
  body: "正文文案",
  secondary_body: "补充正文",
  primary_label: "主按钮文字",
  primary_href: "主按钮链接",
  secondary_label: "次按钮文字",
  secondary_href: "次按钮链接",
  image_url: "主图 URL"
};

function emptyProduct(): ProductDraft {
  return {
    id: "",
    name: "",
    slug: "",
    model_code: "",
    category: "electric-motorcycles",
    hero_image: "",
    gallery_text: "",
    short_description: "",
    description: "",
    specifications_text: "",
    features_text: "",
    certifications_text: "",
    featured: false,
    published: false,
    sort_order: "0",
    seo_title: "",
    seo_description: ""
  };
}


function normalizeImageMatch(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
function suggestImageMatch(fileName: string, products: Product[]) {
  const base = normalizeImageMatch(fileName.replace(/\.[^.]+$/, ""));
  if (!base) return null;
  const matches = products.map(product => {
    const keys = [product.model_code, product.slug, product.name].filter(Boolean).map(value => normalizeImageMatch(value || ""));
    const exact = keys.some(key => key && (base === key || base.includes(key) || key.includes(base)));
    const tokens = base.split(/\s+/).filter(token => token.length >= 3);
    const overlap = keys.reduce((best,key) => Math.max(best, tokens.filter(token => key.split(/\s+/).includes(token)).length),0);
    return { product, exact, overlap };
  }).sort((a,b) => Number(b.exact)-Number(a.exact) || b.overlap-a.overlap);
  if (!matches.length || (!matches[0].exact && matches[0].overlap < 2) || (matches.length>1 && matches[0].overlap===matches[1].overlap && matches[0].exact===matches[1].exact)) return null;
  return matches[0].product;
}

function slugify(value: string) {
  return value.toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function lines(value: string) {
  return value.split("\n").map(item => item.trim()).filter(Boolean);
}

function parseSpecifications(value: string) {
  const result: Record<string, string> = {};
  value.split("\n").map(line => line.trim()).filter(Boolean).forEach(line => {
    const separator = line.indexOf(":") >= 0 ? line.indexOf(":") : line.indexOf("：");
    if (separator > 0) {
      const key = line.slice(0, separator).trim();
      const detail = line.slice(separator + 1).trim();
      if (key && detail) result[key] = detail;
    }
  });
  return result;
}

function toDraft(product: Product): ProductDraft {
  const specificationLines = Object.entries(product.specifications || {}).map(([key, value]) => `${key}: ${value}`);
  return {
    id: product.id,
    name: product.name || "",
    slug: product.slug || "",
    model_code: product.model_code || "",
    category: product.category,
    hero_image: product.hero_image || product.image || "",
    gallery_text: (product.gallery || []).join("\n"),
    short_description: product.short_description || "",
    description: product.description || "",
    specifications_text: specificationLines.join("\n"),
    features_text: (product.features || []).join("\n"),
    certifications_text: (product.certifications || []).join("\n"),
    featured: Boolean(product.featured),
    published: Boolean(product.published),
    sort_order: String(product.sort_order ?? 0),
    seo_title: product.seo_title || "",
    seo_description: product.seo_description || ""
  };
}

function jsonHeaders(token: string) {
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json"
  };
}

export default function AdminDashboard() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [accessToken, setAccessToken] = useState("");
  const [refreshToken, setRefreshToken] = useState("");
  const [sessionExpiresAt, setSessionExpiresAt] = useState(0);
  const [needsAdminClaim, setNeedsAdminClaim] = useState(false);
  const [bootstrapCode, setBootstrapCode] = useState("");
  const [tab, setTab] = useState<"inquiries" | "products" | "content" | "blog" | "faqs" | "images" | "visitors">("products");
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [contentBlocks, setContentBlocks] = useState<ContentBlock[]>([]);
  const [productDraft, setProductDraft] = useState<ProductDraft>(emptyProduct());
  const [bulkRows, setBulkRows] = useState<BulkProductRow[]>([]);
  const [bulkFileName, setBulkFileName] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkImageFiles, setBulkImageFiles] = useState<File[]>([]);
  const [bulkImageBusy, setBulkImageBusy] = useState(false);
  const [bulkAiBusy, setBulkAiBusy] = useState(false);
  const [draftSyncPending, setDraftSyncPending] = useState<{id:string;name:string}[]>([]);
  const [draftSyncQueueLoaded, setDraftSyncQueueLoaded] = useState(false);
  const [bulkImportReport, setBulkImportReport] = useState<{name:string;slug:string;status:string;detail:string;image:string}[]>([]);


  const [contentDraft, setContentDraft] = useState<ContentDraft | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [imageMatchFiles, setImageMatchFiles] = useState<File[]>([]);
  const [batchCategory, setBatchCategory] = useState(categories[0].value);
  const [filterCategory, setFilterCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(DRAFT_SYNC_QUEUE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((item): item is {id:string;name:string} => !!item && typeof item.id === "string" && typeof item.name === "string");
          setDraftSyncPending(valid);
        }
      }
    } catch {
      window.localStorage.removeItem(DRAFT_SYNC_QUEUE_KEY);
    } finally { setDraftSyncQueueLoaded(true); }
  }, []);

  useEffect(() => {
    if (!draftSyncQueueLoaded) return;
    try { window.localStorage.setItem(DRAFT_SYNC_QUEUE_KEY, JSON.stringify(draftSyncPending)); }
    catch { setNotice("本浏览器无法保存草稿同步重试队列；请勿关闭页面，完成重试后再退出。"); }
  }, [draftSyncPending, draftSyncQueueLoaded]);

  function applyAuthSession(result: AuthResponse) {
    if (!result.access_token || !result.refresh_token) {
      throw new Error("登录成功，但认证会话不完整。请重新登录。");
    }
    const expiresAt = Math.floor(Date.now() / 1000) + (result.expires_in || 3600);
    setAccessToken(result.access_token);
    setRefreshToken(result.refresh_token);
    setSessionExpiresAt(expiresAt);
    window.localStorage.setItem(CMS_SESSION_KEY, JSON.stringify({
      refresh_token: result.refresh_token
    }));
  }

  function clearAuthSession() {
    window.localStorage.removeItem(CMS_SESSION_KEY);
    setAccessToken("");
    setRefreshToken("");
    setSessionExpiresAt(0);
    setNeedsAdminClaim(false);
    setInquiries([]);
    setProducts([]);
    setContentBlocks([]);
  }

  async function refreshCmsSession(token: string) {
    const response = await fetch(`${apiUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: token })
    });
    const result = await response.json() as AuthResponse;
    if (!response.ok) {
      throw new Error(result.msg || result.message || "登录会话已失效，请重新登录。");
    }
    applyAuthSession(result);
  }

  const productImageAudit = useMemo(() => {
    const missingHero = products.filter(product => !(product.hero_image || product.image || "").trim());
    const missingGallery = products.filter(product => !(product.gallery || []).filter(Boolean).length);
    const imageGroups = new Map<string, Product[]>();
    products.forEach(product => {
      const url = (product.hero_image || product.image || "").trim();
      if (url) imageGroups.set(url, [...(imageGroups.get(url) || []), product]);
    });
    const duplicateHero = Array.from(imageGroups.entries()).filter(([,group]) => group.length > 1);
    return { missingHero, missingGallery, duplicateHero, total: products.length };
  }, [products]);

    const imageAuditCandidates = useMemo(() => products.filter(product => !(product.hero_image || product.image || "").trim()), [products]);
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter(product => {
      const matchesCategory = filterCategory === "all" || product.category === filterCategory;
      const matchesSearch = !term || product.name.toLowerCase().includes(term) || product.slug.toLowerCase().includes(term) || (product.model_code || "").toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [products, filterCategory, search]);

  async function requestRows<T>(path: string, token: string): Promise<T[]> {
    const response = await fetch(`${apiUrl}/rest/v1/${path}`, {
      headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    if (!response.ok) {
      const message = await response.text();
      if (response.status === 401 || response.status === 403) {
        throw new Error("当前账号没有后台管理员权限。需要为登录账号开通 YOUJIU CMS 管理员权限。");
      }
      throw new Error(message || "读取数据失败。");
    }
    return await response.json() as T[];
  }

  async function loadAll(token: string) {
    setLoading(true);
    setError("");
    try {
      // RLS returns an empty array (HTTP 200) for non-admin users.
      // Check the user's own CMS membership first so this cannot look like an empty CMS.
      const memberships = await requestRows<{ user_id: string }>(
        "cms_admins?select=user_id&limit=1",
        token
      );
      if (!memberships.length) {
        setInquiries([]);
        setProducts([]);
        setContentBlocks([]);
        setNeedsAdminClaim(true);
        setError("当前账号已登录，但尚未获得 YOUJIU CMS 管理员权限。请使用首位管理员激活码完成首次开通；如果管理员已由其他账号开通，请联系现有管理员授权。");
        return;
      }

      setNeedsAdminClaim(false);
      const [inquiryRows, productRows, blockRows] = await Promise.all([
        requestRows<Inquiry>("inquiries?select=*&order=created_at.desc&limit=200", token),
        requestRows<Product>("products?select=*&order=sort_order.asc,created_at.desc", token),
        requestRows<ContentBlock>("site_content?select=*&order=sort_order.asc,page.asc", token)
      ]);
      setInquiries(inquiryRows);
      setProducts(productRows);
      setContentBlocks(blockRows);
    } catch (err) {
      const message = err instanceof Error ? err.message : "后台数据读取失败。";
      setError(message);
      if (message.includes("管理员权限")) setNeedsAdminClaim(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const stored = window.localStorage.getItem(CMS_SESSION_KEY);
    if (stored) {
      try {
        const saved = JSON.parse(stored) as { refresh_token?: string };
        if (saved.refresh_token) {
          void (async () => {
            try {
              const response = await fetch(`${apiUrl}/auth/v1/token?grant_type=refresh_token`, {
                method: "POST",
                headers: { apikey: publishableKey, "Content-Type": "application/json" },
                body: JSON.stringify({ refresh_token: saved.refresh_token })
              });
              const result = await response.json() as AuthResponse;
              if (!response.ok) throw new Error(result.msg || result.message || "会话恢复失败");
              if (active) applyAuthSession(result);
            } catch {
              if (active) {
                clearAuthSession();
                setNotice("登录状态已过期，请重新登录。");
              }
            }
          })();
        } else {
          window.localStorage.removeItem(CMS_SESSION_KEY);
        }
      } catch {
        window.localStorage.removeItem(CMS_SESSION_KEY);
      }
    }
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!accessToken || !refreshToken || !sessionExpiresAt) return;
    const refreshIn = Math.max(
      5000,
      (sessionExpiresAt - Math.floor(Date.now() / 1000) - 120) * 1000
    );
    const timer = window.setTimeout(() => {
      void refreshCmsSession(refreshToken).catch(() => {
        clearAuthSession();
        setError("登录会话已过期，请重新登录。");
      });
    }, refreshIn);
    return () => window.clearTimeout(timer);
  }, [accessToken, refreshToken, sessionExpiresAt]);

  useEffect(() => {
    if (accessToken) void loadAll(accessToken);
  }, [accessToken]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiUrl}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const result = await response.json() as AuthResponse;
      if (!response.ok || !result.access_token || !result.refresh_token) {
        throw new Error(result.msg || result.message || "登录失败，请检查邮箱和密码。");
      }
      applyAuthSession(result);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败。");
    } finally {
      setLoading(false);
    }
  }

  async function signUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiUrl}/auth/v1/signup`, {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const result = await response.json() as AuthResponse;
      if (!response.ok) throw new Error(result.msg || result.message || "账号注册失败。");
      if (result.access_token && result.refresh_token) {
        applyAuthSession(result);
        setPassword("");
        setNotice("账号创建成功。首次使用请完成管理员激活。");
      } else {
        setAuthMode("signin");
        setPassword("");
        setNotice("注册请求已提交。请先打开邮箱，完成 Supabase 发来的验证邮件，再返回这里登录。");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "账号注册失败。");
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    try {
      if (accessToken) {
        await fetch(`${apiUrl}/auth/v1/logout`, {
          method: "POST",
          headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` }
        });
      }
    } finally {
      clearAuthSession();
      setNotice("已安全退出管理后台。");
    }
  }

  async function activateFirstAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bootstrapCode.trim()) {
      setError("请输入一次性管理员激活码。");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiUrl}/rest/v1/rpc/claim_first_cms_admin`, {
        method: "POST",
        headers: jsonHeaders(accessToken),
        body: JSON.stringify({ p_code: bootstrapCode.trim() })
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail.includes("already been activated")
          ? "首位管理员已激活。当前账号不在管理员名单中。"
          : "激活失败。请检查激活码是否正确、是否过期，或是否已经使用。");
      }
      setBootstrapCode("");
      setNeedsAdminClaim(false);
      setNotice("管理员权限已激活。现在可以管理产品、网站文案和询盘。");
      await loadAll(accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "管理员激活失败。");
    } finally {
      setLoading(false);
    }
  }

  async function updateInquiryStatus(id: string, status: string) {
    setError("");
    const response = await fetch(`${apiUrl}/rest/v1/inquiries?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { ...jsonHeaders(accessToken), Prefer: "return=minimal" },
      body: JSON.stringify({ status })
    });
    if (!response.ok) {
      setError("询盘状态更新失败，请检查管理员权限。");
      return;
    }
    setInquiries(current => current.map(item => item.id === id ? { ...item, status } : item));
  }

  async function applyProductBatch(updates: Partial<Pick<Product, "category" | "featured" | "published" | "sort_order">>, label: string) {
    const ids = selectedProductIds.filter(id => products.some(product => product.id === id));
    if (!ids.length) { setError("请先选择产品。"); return; }
    if (!window.confirm(`确认对 ${ids.length} 款产品执行“${label}”操作？`)) return;
    setLoading(true); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiUrl}/rest/v1/products?id=in.(${ids.map(encodeURIComponent).join(",")})`, {
        method: "PATCH", headers: { ...jsonHeaders(accessToken), Prefer: "return=minimal" }, body: JSON.stringify(updates)
      });
      if (!response.ok) throw new Error(await response.text() || "批量修改失败。");
      setProducts(current => current.map(product => ids.includes(product.id) ? { ...product, ...updates } : product));
      setSelectedProductIds([]);
      setNotice(`已完成：${ids.length} 款产品 ${label}。`);
    } catch (err) { setError(err instanceof Error ? err.message : "批量修改失败。"); }
    finally { setLoading(false); }
  }

  function editProduct(product: Product) {
    setProductDraft(toDraft(product));
    setError("");
    setNotice("");
  }

  function updateProductDraft<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setProductDraft(current => ({ ...current, [key]: value }));
  }

  async function uploadProductImages(event: React.ChangeEvent<HTMLInputElement>) {
    const input=event.currentTarget,files=Array.from(input.files||[]);input.value="";
    if(!files.length)return;
    setUploading(true);setError("");
    try{
      const uploadedUrls:string[]=[];let outputBytes=0,folderId="";
      if(productDraft.id){
        const folderResponse=await fetch(`${apiUrl}/rest/v1/crm_media_folders?select=id&product_id=eq.${encodeURIComponent(productDraft.id)}&limit=1`,{headers:jsonHeaders(accessToken),cache:"no-store"});
        if(folderResponse.ok){const folders=await folderResponse.json() as Array<{id:string}>;folderId=folders[0]?.id||"";}
        if(!folderId){
          const created=await fetch(`${apiUrl}/rest/v1/crm_media_folders?select=id`,{method:"POST",headers:{...jsonHeaders(accessToken),Prefer:"return=representation"},body:JSON.stringify({product_id:productDraft.id,folder_name:productDraft.model_code||productDraft.name||"Unnamed model",model_code:productDraft.model_code||null})});
          if(created.ok){const folders=await created.json() as Array<{id:string}>;folderId=folders[0]?.id||"";}
        }
      }
      for(let i=0;i<files.length;i++){
        const file=files[i],uploadFile=file.size<=3.5*1024*1024?file:await convertImageToWebP(file,3.5*1024*1024);
        const form=new FormData();form.append("file",uploadFile);form.append("collection","products");form.append("image_role",i===0?"hero":"detail");
        if(folderId)form.append("folder_id",folderId);
        const response=await fetch("/api/crm/media/upload",{method:"POST",headers:{Authorization:"Bearer "+accessToken},body:form});
        const result=await response.json() as {asset?:{public_url:string};optimization?:{outputBytes:number};error?:string};
        if(!response.ok||!result.asset?.public_url)throw new Error(result.error||"产品图片上传失败。");
        uploadedUrls.push(result.asset.public_url);outputBytes+=result.optimization?.outputBytes||0;
      }
      setProductDraft(current=>({...current,hero_image:current.hero_image||uploadedUrls[0],gallery_text:[...lines(current.gallery_text),...uploadedUrls.filter(url=>url!==current.hero_image)].join("\n")}));
      setNotice(`成功上传 ${uploadedUrls.length} 张 WebP 产品图片，优化后合计 ${(outputBytes/1024).toFixed(1)} KB（每张不超过 100 KB）。保存产品后即会显示在网站上。`);
    }catch(err){setError(err instanceof Error?err.message:"图片上传失败。");}
    finally{setUploading(false);}
  }

  async function uploadContentImage(event: React.ChangeEvent<HTMLInputElement>, fieldKey: string) {
    const input=event.currentTarget,file=input.files?.[0];input.value="";
    if(!file||!contentDraft)return;
    setUploading(true);setError("");
    try{
      const uploadFile=file.size<=3.5*1024*1024?file:await convertImageToWebP(file,3.5*1024*1024);
      const form=new FormData();form.append("file",uploadFile);form.append("collection","content");
      const response=await fetch("/api/crm/media/upload",{method:"POST",headers:{Authorization:"Bearer "+accessToken},body:form});
      const result=await response.json() as {asset?:{public_url:string};optimization?:{outputBytes:number};error?:string};
      if(!response.ok||!result.asset?.public_url)throw new Error(result.error||"页面图片上传失败。");
      setContentDraft(current=>current?{...current,content:{...current.content,[fieldKey]:result.asset!.public_url}}:current);
      setNotice("页面图片已转为 WebP，最终约 "+Math.round((result.optimization?.outputBytes||0)/1024)+" KB（上限 200 KB）。点击“保存文案”后应用到网站页面。");
    }catch(err){setError(err instanceof Error?err.message:"页面图片上传失败。");}
    finally{setUploading(false);}
  }

  async function readBulkWorkbook(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const xlsxWindow = window as Window & { XLSX?: XlsxApi };
      if (!xlsxWindow.XLSX) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector<HTMLScriptElement>('script[data-youjiu-xlsx="true"]');
          if (existing) {
            existing.addEventListener("load", () => resolve(), { once: true });
            existing.addEventListener("error", () => reject(new Error("Excel 解析组件加载失败，请刷新页面后重试。")), { once: true });
            return;
          }
          const script = document.createElement("script");
          script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
          script.async = true;
          script.dataset.youjiuXlsx = "true";
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Excel 解析组件加载失败，请检查网络后重试。"));
          document.head.appendChild(script);
        });
      }
      const XLSX = (window as Window & { XLSX?: XlsxApi }).XLSX;
      if (!XLSX) throw new Error("Excel 解析组件未就绪。");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheet = workbook.Sheets["Products"] || workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error("Excel 文件中没有可读取的工作表。");
      const records = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false }) as Record<string, unknown>[];
      const allowed = categories.map(item => item.value);
      const parsed = records.filter(row => String(row.name || "").trim()).map((row, index) => {
        const category = String(row.category || "electric-motorcycles").trim();
        const slug = slugify(String(row.slug || row.name || ""));
        if (!allowed.includes(category)) throw new Error(`第 ${index + 2} 行分类无效：${category}`);
        if (!slug) throw new Error(`第 ${index + 2} 行缺少有效 slug。`);
        const bool = (value: unknown) => ["true", "1", "yes", "是", "y"].includes(String(value).trim().toLowerCase());
        const text = (value: unknown) => String(value ?? "").trim();
        return {
          name: text(row.name), slug, model_code: text(row.model_code), category,
          hero_image: text(row.hero_image), gallery: text(row.gallery),
          short_description: text(row.short_description), description: text(row.description),
          specifications: text(row.specifications), features: text(row.features),
          certifications: text(row.certifications), featured: bool(row.featured),
          published: bool(row.published), sort_order: Number(row.sort_order) || 0,
          seo_title: text(row.seo_title), seo_description: text(row.seo_description)
        } as BulkProductRow;
      });
      if (!parsed.length) throw new Error("没有读到产品数据。请确认 Products 工作表包含 name 列，且至少填写一行产品。");
      const seen = new Set<string>();
      for (const row of parsed) {
        if (seen.has(row.slug)) throw new Error(`Excel 中存在重复 slug：${row.slug}`);
        seen.add(row.slug);
      }
      setBulkRows(parsed);
      setBulkFileName(file.name);
      setNotice(`已读取 ${parsed.length} 条产品记录。请核对预览后选择导入方式。`);
    } catch (err) {
      setBulkRows([]);
      setError(err instanceof Error ? err.message : "Excel 文件读取失败。");
    }
  }

  async function readBulkImages(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    setBulkImageFiles(files);
    setError("");
    setNotice(files.length ? `已选择 ${files.length} 张图片。文件名需包含对应产品 slug 或型号代码，上传前会预览匹配。` : "");
  }

  function bulkImageMatch(row: BulkProductRow, file: File) {
    const stem = slugify(file.name.replace(/\.[^.]+$/, ""));
    const slug = slugify(row.slug);
    const model = slugify(row.model_code || "");
    if (!stem || (!slug && !model)) return false;
    // Avoid substring collisions (e.g. model-A matching model-AB).
    const slugMatch = Boolean(slug && (stem === slug || stem.startsWith(`${slug}-`)));
    const modelMatch = Boolean(model && (stem === model || stem.startsWith(`${model}-`)));
    return slugMatch || modelMatch;
  }

  async function uploadBulkImagesAndImportDrafts() {
    if(!bulkRows.length||!bulkImageFiles.length)return;
    setBulkImageBusy(true);setError("");setNotice("");
    let uploaded=0;const issues:string[]=[];const updatedRows=[...bulkRows];
    try{
      for(const rowIndex of updatedRows.keys()){
        const row=updatedRows[rowIndex],matched=bulkImageFiles.filter(file=>bulkImageMatch(row,file));
        if(!matched.length)continue;
        const urls:string[]=[];
        for(const file of matched){
          try{
            const uploadFile=file.size<=3.5*1024*1024?file:await convertImageToWebP(file,3.5*1024*1024);
            const form=new FormData();form.append("file",uploadFile);form.append("collection","products");form.append("image_role",urls.length===0?"hero":"detail");
            const response=await fetch("/api/crm/media/upload",{method:"POST",headers:{Authorization:"Bearer "+accessToken},body:form});
            const result=await response.json() as {asset?:{public_url:string};error?:string};
            if(!response.ok||!result.asset?.public_url){issues.push(`${file.name}: ${result.error||"上传失败"}`);continue;}
            urls.push(result.asset.public_url);uploaded++;
          }catch(fileError){issues.push(`${file.name}: ${fileError instanceof Error?fileError.message:"上传异常"}`);}
        }
        if(urls.length){
          const heroImage=row.hero_image||urls[0],galleryUrls=urls.filter(url=>url!==heroImage),existingGallery=lines(row.gallery).filter(url=>url!==heroImage);
          updatedRows[rowIndex]={...row,hero_image:heroImage,gallery:[...existingGallery,...galleryUrls].filter(Boolean).join("\n")};
          setBulkRows([...updatedRows]);
        }
      }
      setBulkRows(updatedRows);
      setNotice(`已上传并优化 ${uploaded} 张产品图片，输出均为 WebP、单张不超过 100 KB。 ${issues.length?"部分失败："+issues.join("；"):"全部上传成功。"}`);
    }catch(err){setError(err instanceof Error?err.message:"批量图片上传异常。");}
    finally{setBulkImageBusy(false);}
  }

  async function generateBulkProductCopy() {
    if (!bulkRows.length) return;
    setBulkAiBusy(true); setError(""); setNotice("");
    let completed = 0;
    try {
      const updated = [...bulkRows];
      for (let i = 0; i < updated.length; i++) {
        const row = updated[i];
        const response = await fetch("/api/products/generate-copy", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ product: { name: row.name, model_code: row.model_code, category: row.category,
            specifications: parseSpecifications(row.specifications), features: lines(row.features),
            existing_short_description: row.short_description, existing_description: row.description } })
        });
        const result = await response.json() as { generated?: {short_description:string;description:string;features:string[];seo_title:string;seo_description:string}; error?:string };
        if (!response.ok || !result.generated) throw new Error(`AI 文案生成失败（${row.name}）：${result.error || response.statusText}`);
        const g = result.generated;
        updated[i] = { ...row, short_description: g.short_description, description: g.description,
          features: Array.isArray(g.features) ? g.features.join("\n") : row.features,
          seo_title: g.seo_title, seo_description: g.seo_description };
        completed++;
        setBulkRows([...updated]);
      }
      setNotice(`AI 文案生成完成：${completed} 款。请检查文案与参数后，再批量导入草稿。`);
    } catch (err) { setError(err instanceof Error ? err.message : "AI 文案生成中断。已完成部分产品文案留在预览中。"); }
    finally { setBulkAiBusy(false); }
  }

  function exportBulkImportReport() {
    if (!bulkImportReport.length) return;
    const headers = ["Product Name","Slug","Status","Detail","Image URL"];
    const escapeCsv = (value: string) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const csv = [headers, ...bulkImportReport.map(item => [item.name,item.slug,item.status,item.detail,item.image])].map(row => row.map(escapeCsv).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "youjiu-import-report-" + new Date().toISOString().slice(0,10) + ".csv"; link.click();
    URL.revokeObjectURL(url);
  }

  async function importBulkProducts() {
    if (!bulkRows.length) return;
    setBulkBusy(true);
    setError("");
    setNotice("");
    const successfulSlugs: string[] = [];
    const failures: string[] = [];
    const draftSyncWarnings: string[] = [];
    const reportRows: {name:string;slug:string;status:string;detail:string;image:string}[] = [];
    let created = 0;
    try {
      const normalizedSlugs = bulkRows.map(row => slugify(row.slug));
      if (bulkRows.some(row => !row.name.trim() || !slugify(row.slug))) {
        throw new Error("导入前校验失败：所有产品必须填写名称和有效 Slug。");
      }
      const duplicateSlugs = normalizedSlugs.filter((slug, index) => normalizedSlugs.indexOf(slug) !== index);
      if (duplicateSlugs.length) {
        throw new Error(`导入前校验失败：Excel 中存在重复 Slug：${[...new Set(duplicateSlugs)].join(", ")}。请先修正。`);
      }
      const missingImages = bulkRows.filter(row => !(row.hero_image || "").trim());
      if (missingImages.length) {
        throw new Error(`导入前校验失败：${missingImages.length} 个产品缺少主图。请先关联图片：${missingImages.map(row => row.name || row.slug).join(", ")}`);
      }
      const collisions = bulkRows.filter(row => products.some(product => product.slug === slugify(row.slug)));
      if (collisions.length) {
        throw new Error(`为避免覆盖已有产品（包括已发布产品及其营销内容），本批次已停止。以下 Slug 已存在：${collisions.map(row => row.slug).join(", ")}。请先从 Excel 中移除这些产品；已有产品请通过单品编辑功能更新。`);
      }
      for (const row of bulkRows) {
        const productId = crypto.randomUUID();
        const specifications = parseSpecifications(row.specifications);
        const heroImage = row.hero_image || "";
        const payload = {
          id: productId, name: row.name.trim(), slug: slugify(row.slug), model_code: row.model_code || null,
          category: row.category, image: heroImage || null, hero_image: heroImage || null,
          gallery: lines(row.gallery), short_description: row.short_description || null,
          description: row.description || null,
          specs: Object.entries(specifications).map(([key, value]) => `${key}: ${value}`),
          specifications, features: lines(row.features), certifications: lines(row.certifications),
          featured: row.featured, published: false, sort_order: row.sort_order,
          seo_title: row.seo_title || null, seo_description: row.seo_description || null,
          updated_at: new Date().toISOString()
        };
        try {
          const response = await fetch(`${apiUrl}/rest/v1/products`, {
            method: "POST", headers: { ...jsonHeaders(accessToken), Prefer: "return=minimal" },
            body: JSON.stringify(payload)
          });
          if (!response.ok) {
            const detail = await response.text() || response.statusText;
            failures.push(`${row.name}: 产品写入失败（${detail}）`);
            reportRows.push({ name: row.name, slug: slugify(row.slug), status: "FAILED", detail, image: heroImage });
            continue;
          }
          // Product row is persisted; even if draft sync fails, do not blindly retry and create a duplicate.
          const draftResponse = await fetch(`${apiUrl}/rest/v1/rpc/crm_save_product_website_draft`, {
            method: "POST", headers: jsonHeaders(accessToken),
            body: JSON.stringify({ p_product_id: productId, p_marketing_blocks: [] })
          });
          if (!draftResponse.ok) {
            const syncDetail = await draftResponse.text();
            draftSyncWarnings.push(`${row.name}: 产品已保存，但网站草稿同步失败（${syncDetail}）。已加入可重试队列。`);
            reportRows.push({ name: row.name, slug: slugify(row.slug), status: "CREATED_SYNC_PENDING", detail: syncDetail, image: heroImage });
            setDraftSyncPending(current => current.some(item => item.id === productId) ? current : [...current, { id: productId, name: row.name }]);
          }
          successfulSlugs.push(row.slug);
          created += 1;
          if (draftResponse.ok) reportRows.push({ name: row.name, slug: slugify(row.slug), status: "CREATED_DRAFT_SYNCED", detail: "Product created; website draft synced", image: heroImage });
        } catch (rowError) {
          const detail = rowError instanceof Error ? rowError.message : "未知错误";
          failures.push(`${row.name}: ${detail}`);
          reportRows.push({ name: row.name, slug: slugify(row.slug), status: "FAILED", detail, image: heroImage });
        }
      }
      setBulkImportReport(reportRows);
      await loadAll(accessToken);
      if (successfulSlugs.length) {
        setBulkRows(current => current.filter(row => !successfulSlugs.includes(row.slug)));
      }
      const resultLines = [
        `批量导入结果：成功新增 ${created} 条，失败 ${failures.length} 条。`,
        failures.length ? `失败项目：${failures.join("；")}` : "",
        draftSyncWarnings.length ? `草稿同步警告：${draftSyncWarnings.join("；")}` : "",
        successfulSlugs.length ? "成功项目已从待导入列表移除；失败项目保留，便于修正后重试。" : ""
      ].filter(Boolean);
      setNotice(resultLines.join("\n"));
      if (!failures.length && !draftSyncWarnings.length) {
        setBulkFileName("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "批量导入失败。未执行写入。");
    } finally {
      setBulkBusy(false);
    }
  }

  async function retryDraftSync() {
    if (!draftSyncPending.length) return;
    setBulkBusy(true); setError(""); setNotice("");
    const pending = [...draftSyncPending];
    const remaining: {id:string;name:string}[] = [];
    const completed: string[] = [];
    try {
      for (const item of pending) {
        try {
          const response = await fetch(`${apiUrl}/rest/v1/rpc/crm_save_product_website_draft`, {
            method: "POST", headers: jsonHeaders(accessToken),
            body: JSON.stringify({ p_product_id: item.id, p_marketing_blocks: [] })
          });
          if (response.ok) completed.push(item.name);
          else remaining.push(item);
        } catch { remaining.push(item); }
      }
      setDraftSyncPending(remaining);
      setNotice(`草稿同步重试：成功 ${completed.length} 项，仍待处理 ${remaining.length} 项。${remaining.length ? "失败项保留待重试。" : ""}`);
      await loadAll(accessToken);
    } finally { setBulkBusy(false); }
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const name = productDraft.name.trim();
      const slug = slugify(productDraft.slug || name);
      if (!name || !slug) throw new Error("请填写产品名称和 URL Slug。");
      const specifications = parseSpecifications(productDraft.specifications_text);
      const payload = {
        id: productDraft.id || crypto.randomUUID(),
        name,
        slug,
        model_code: productDraft.model_code.trim() || null,
        category: productDraft.category,
        image: productDraft.hero_image.trim() || null,
        hero_image: productDraft.hero_image.trim() || null,
        gallery: lines(productDraft.gallery_text),
        short_description: productDraft.short_description.trim() || null,
        description: productDraft.description.trim() || null,
        specs: Object.entries(specifications).map(([key, value]) => `${key}: ${value}`),
        specifications,
        features: lines(productDraft.features_text),
        certifications: lines(productDraft.certifications_text),
        featured: productDraft.featured,
        published: productDraft.published,
        sort_order: Number(productDraft.sort_order) || 0,
        seo_title: productDraft.seo_title.trim() || null,
        seo_description: productDraft.seo_description.trim() || null,
        updated_at: new Date().toISOString()
      };
      const isExisting = Boolean(productDraft.id);
      const response = await fetch(
        isExisting
          ? `${apiUrl}/rest/v1/products?id=eq.${encodeURIComponent(productDraft.id)}`
          : `${apiUrl}/rest/v1/products`,
        {
          method: isExisting ? "PATCH" : "POST",
          headers: { ...jsonHeaders(accessToken), Prefer: "return=representation" },
          body: JSON.stringify(payload)
        }
      );
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || "产品保存失败。请检查 slug 是否重复或管理员权限是否有效。");
      }
      let websiteDraftSynced = true;
      try {
        const contentResponse = await fetch(`${apiUrl}/rest/v1/product_website_content?select=draft_content&product_id=eq.${encodeURIComponent(payload.id)}&limit=1`, {
          headers: jsonHeaders(accessToken), cache: "no-store"
        });
        const contentRows = contentResponse.ok ? await contentResponse.json() as Array<{ draft_content?: { marketing_blocks?: unknown[] } }> : [];
        const marketingBlocks = Array.isArray(contentRows[0]?.draft_content?.marketing_blocks) ? contentRows[0].draft_content!.marketing_blocks : [];
        const syncResponse = await fetch(`${apiUrl}/rest/v1/rpc/crm_save_product_website_draft`, {
          method: "POST", headers: jsonHeaders(accessToken),
          body: JSON.stringify({ p_product_id: payload.id, p_marketing_blocks: marketingBlocks })
        });
        websiteDraftSynced = syncResponse.ok;
      } catch { websiteDraftSynced = false; }
      await loadAll(accessToken);
      setProductDraft(emptyProduct());
      setNotice((isExisting ? "产品资料已更新。" : "新产品已创建。") + (websiteDraftSynced ? " 官网产品草稿已同步，原营销模块已保留。" : " 但官网草稿同步未成功，请重新打开产品并保存官网营销草稿。"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "产品保存失败。");
    } finally {
      setLoading(false);
    }
  }

  async function unpublishProduct(product: Product) {
    if (!window.confirm(`确定将「${product.name}」从网站撤下吗？产品资料会保留，可以重新发布。`)) return;
    setError("");
    const response = await fetch(`${apiUrl}/rest/v1/products?id=eq.${encodeURIComponent(product.id)}`, {
      method: "PATCH",
      headers: { ...jsonHeaders(accessToken), Prefer: "return=minimal" },
      body: JSON.stringify({ published: false, updated_at: new Date().toISOString() })
    });
    if (!response.ok) {
      setError("撤下产品失败。");
      return;
    }
    await loadAll(accessToken);
    if (productDraft.id === product.id) setProductDraft(emptyProduct());
    setNotice("产品已撤下，资料仍保留在后台。");
  }

  function editContent(block: ContentBlock) {
    setContentDraft({
      key: block.key,
      page: block.page,
      label: block.label,
      content: { ...(block.content || {}) },
      published: block.published
    });
    setError("");
    setNotice("");
  }

  async function saveContent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contentDraft) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiUrl}/rest/v1/site_content?key=eq.${encodeURIComponent(contentDraft.key)}`, {
        method: "PATCH",
        headers: { ...jsonHeaders(accessToken), Prefer: "return=representation" },
        body: JSON.stringify({
          label: contentDraft.label,
          page: contentDraft.page,
          content: contentDraft.content,
          published: contentDraft.published,
          updated_at: new Date().toISOString()
        })
      });
      if (!response.ok) throw new Error(await response.text() || "营销文案保存失败。");
      await loadAll(accessToken);
      setNotice("营销文案已保存。刷新网站页面即可查看更新。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "营销文案保存失败。");
    } finally {
      setLoading(false);
    }
  }

  const productCount = products.length;
  const publishedCount = products.filter(product => product.published).length;
  const newInquiryCount = inquiries.filter(inquiry => inquiry.status === "new").length;

  if (!accessToken) {
    return <main className="min-h-screen bg-[#f3f5f5] text-[#101923]">
      <header className="bg-[#101923] text-white px-6 py-5"><div className="max-w-7xl mx-auto"><Link href="/" className="font-black tracking-[.18em] text-xl">YOUJIU <span className="text-[#b8ed36]">/</span> MANAGEMENT</Link></div></header>
      <section className="max-w-md mx-auto px-5 py-16">
        <div className="bg-white border border-slate-200 p-8 shadow-sm">
          <div className="text-[10px] tracking-[.2em] text-[#7ca51c] font-black">PRIVATE CONTENT MANAGEMENT</div>
          <h1 className="text-3xl font-black mt-3">管理后台登录</h1>
          <p className="text-sm text-slate-500 mt-3 leading-6">登录后可以上传产品、维护产品详情、更新网站营销文案和管理客户询盘。</p>
          <div className="flex gap-2 mt-7 border-b border-slate-200">
            <button type="button" onClick={()=>{setAuthMode("signin");setError("");setNotice("");}} className={`px-3 py-2 text-xs font-bold border-b-2 ${authMode==="signin"?"border-[#7ca51c]":"border-transparent text-slate-400"}`}>已有账号登录</button>
            <button type="button" onClick={()=>{setAuthMode("signup");setError("");setNotice("");}} className={`px-3 py-2 text-xs font-bold border-b-2 ${authMode==="signup"?"border-[#7ca51c]":"border-transparent text-slate-400"}`}>首次创建账号</button>
          </div>
          <form onSubmit={authMode==="signin"?signIn:signUp} className="mt-6 space-y-5">
            <label className="block text-xs font-bold">管理员邮箱<input type="email" required value={email} onChange={event=>setEmail(event.target.value)} className="block w-full border border-slate-300 mt-2 px-4 py-3 font-normal"/></label>
            <label className="block text-xs font-bold">密码<input type="password" required minLength={8} value={password} onChange={event=>setPassword(event.target.value)} className="block w-full border border-slate-300 mt-2 px-4 py-3 font-normal"/></label>
            <button disabled={loading} className="btn-primary w-full disabled:opacity-50">{loading ? "正在处理..." : authMode==="signin" ? "登录管理后台 ↗" : "创建 Supabase 登录账号 ↗"}</button>
          </form>
          {notice && <p role="status" className="text-sm text-emerald-800 bg-emerald-50 p-3 mt-5">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-700 bg-red-50 p-3 mt-5">{error}</p>}
          <p className="text-[11px] text-slate-400 mt-6 leading-5">请使用你能收取验证邮件的业务邮箱。首位管理员还需完成一次性激活；普通注册账号不会自动获得网站编辑权限。</p>
        </div>
      </section>
    </main>;
  }

  return <main className="min-h-screen bg-[#f3f5f5] text-[#101923]">
    <header className="bg-[#101923] text-white px-5 md:px-8 py-4">
      <div className="max-w-[1500px] mx-auto flex items-center justify-between gap-4">
        <Link href="/" className="font-black tracking-[.16em] text-lg md:text-xl">YOUJIU <span className="text-[#b8ed36]">/</span> CMS</Link>
        <div className="flex items-center gap-3"><Link href="/crm" className="text-xs border border-[#b8ed36] text-[#b8ed36] px-3 py-2 hover:bg-[#b8ed36] hover:text-[#101923]">外贸 CRM</Link><Link href="/admin/translations" className="text-xs border border-[#b8ed36] text-[#b8ed36] px-3 py-2 hover:bg-[#b8ed36] hover:text-[#101923]">多语言翻译管理</Link><span className="hidden sm:block text-[10px] text-slate-400 tracking-widest">CONTENT MANAGEMENT</span><button onClick={()=>void signOut()} className="text-xs border border-white/20 px-3 py-2 hover:border-[#b8ed36]">退出登录</button></div>
      </div>
    </header>
    <div className="max-w-[1500px] mx-auto px-4 md:px-8 py-7">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-7"><div><div className="text-[10px] tracking-[.2em] text-[#7ca51c] font-black">YOUJIU WEBSITE OPERATIONS</div><h1 className="text-3xl md:text-4xl font-black mt-2">网站内容管理</h1><p className="text-sm text-slate-500 mt-2">产品和营销内容直接保存到 Supabase，无需每次修改代码或重新部署。</p></div><button onClick={()=>void loadAll(accessToken)} disabled={loading} className="border border-slate-300 bg-white px-4 py-3 text-xs font-bold disabled:opacity-50">{loading ? "正在刷新..." : "刷新数据 ↻"}</button></div>

      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-slate-200 p-5"><div className="text-[10px] text-slate-500 tracking-widest">产品总数</div><div className="text-3xl font-black mt-2">{productCount}</div><div className="text-xs text-slate-400 mt-1">已发布 {publishedCount} 个</div></div>
        <div className="bg-white border border-slate-200 p-5"><div className="text-[10px] text-slate-500 tracking-widest">待处理询盘</div><div className="text-3xl font-black mt-2">{newInquiryCount}</div><div className="text-xs text-slate-400 mt-1">最近 200 条询盘记录</div></div>
        <div className="bg-white border border-slate-200 p-5"><div className="text-[10px] text-slate-500 tracking-widest">可编辑内容模块</div><div className="text-3xl font-black mt-2">{contentBlocks.length}</div><div className="text-xs text-slate-400 mt-1">首页、About、Contact、产品及询盘页面</div></div>
      </div>

      {needsAdminClaim && <section className="bg-white border border-[#c6d98a] p-5 md:p-6 mb-6"><div className="text-[10px] tracking-widest text-[#7ca51c] font-black">FIRST ADMIN ACTIVATION</div><h2 className="text-xl font-black mt-2">激活首位网站管理员</h2><p className="text-sm text-slate-600 leading-6 mt-2">当前账号已经登录，但尚未获得 YOUJIU CMS 权限。输入一次性激活码即可把当前账号加入管理员名单。激活成功后，激活码立即失效。</p><form onSubmit={activateFirstAdmin} className="mt-4 flex flex-wrap gap-3"><input value={bootstrapCode} onChange={event=>setBootstrapCode(event.target.value)} placeholder="输入一次性激活码" className="border border-slate-300 px-3 py-3 text-sm flex-1 min-w-[240px]"/><button disabled={loading} className="btn-primary disabled:opacity-50">{loading?"正在激活...":"激活管理员权限"}</button></form></section>}
      {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-800 p-4 text-sm mb-5 whitespace-pre-wrap">{error}</div>}
      {notice && <div role="status" className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 text-sm mb-5">{notice}</div>}

      <nav aria-label="后台管理菜单" className="-mx-4 px-4 sm:mx-0 sm:px-0 mb-6 border-b border-slate-300 overflow-x-auto">
        <div className="flex min-w-max gap-2">
          <button onClick={()=>setTab("products")} aria-current={tab==="products"?"page":undefined} className={`whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 ${tab==="products"?"border-[#7ca51c] text-[#101923]":"border-transparent text-slate-500"}`}>产品管理</button>
          <button onClick={()=>setTab("content")} aria-current={tab==="content"?"page":undefined} className={`whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 ${tab==="content"?"border-[#7ca51c] text-[#101923]":"border-transparent text-slate-500"}`}>营销文案</button>
          <button onClick={()=>setTab("blog")} aria-current={tab==="blog"?"page":undefined} className={`whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 ${tab==="blog"?"border-[#7ca51c] text-[#101923]":"border-transparent text-slate-500"}`}>Blog 管理</button>
          <button onClick={()=>setTab("faqs")} aria-current={tab==="faqs"?"page":undefined} className={`whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 ${tab==="faqs"?"border-[#7ca51c] text-[#101923]":"border-transparent text-slate-500"}`}>FAQ 审核</button>
          <button onClick={()=>setTab("images")} aria-current={tab==="images"?"page":undefined} className="whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2">图片迁移</button>
          <button onClick={()=>setTab("inquiries")} aria-current={tab==="inquiries"?"page":undefined} className={`whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 ${tab==="inquiries"?"border-[#7ca51c] text-[#101923]":"border-transparent text-slate-500"}`}>客户询盘</button>
          <button onClick={()=>setTab("visitors")} aria-current={tab==="visitors"?"page":undefined} className={`whitespace-nowrap px-4 sm:px-5 py-3 text-sm font-bold border-b-2 ${tab==="visitors"?"border-[#7ca51c] text-[#101923]":"border-transparent text-slate-500"}`}>实时访客</button>
        </div>
      </nav>

      {tab === "products" && <div className="grid xl:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        <section className="bg-white border border-slate-200">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-3"><div><h2 className="font-black text-lg">产品目录</h2><p className="text-xs text-slate-500 mt-1">{filteredProducts.length} 条记录</p></div><button onClick={()=>{setProductDraft(emptyProduct());setError("");setNotice("");}} className="bg-[#101923] text-white text-xs font-bold px-3 py-3">＋ 新增产品</button></div>
          <div className="mx-4 mt-4 border border-dashed border-slate-300 bg-slate-50 p-4">
            <div className="font-bold text-sm">Excel 批量导入 / 批量发布</div>
            <p className="text-[11px] text-slate-500 mt-1 leading-5">支持 .xlsx / .xls。每行一个产品；先上传产品图片并把图片 URL 填入表格，再导入产品资料。</p>
            <label className="mt-3 inline-flex cursor-pointer items-center bg-[#101923] px-3 py-2.5 text-xs font-bold text-white">
              选择 Excel 文件
              <input type="file" accept=".xlsx,.xls" onChange={readBulkWorkbook} disabled={bulkBusy} className="hidden" />
            </label>
            {bulkFileName && <div className="mt-2 text-[11px] text-slate-600 break-all">{bulkFileName} · {bulkRows.length} 条待导入</div>}
            <div className="mt-3 border-t border-slate-200 pt-3">
              <div className="font-bold text-sm">批量图片上传与自动匹配</div>
              <p className="text-[11px] text-slate-500 mt-1">选取多张图片。文件名建议使用产品 slug（如 model-a.jpg）或型号代码；仅在文件名可匹配时自动关联。</p>
              <label className="mt-2 inline-flex cursor-pointer items-center border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold">
                选择产品图片（多选）
                <input type="file" accept="image/*" multiple onChange={readBulkImages} disabled={bulkBusy||bulkImageBusy} className="hidden"/>
              </label>
              {bulkImageFiles.length>0 && <div className="mt-2 text-xs text-slate-600">{bulkImageFiles.length} 张图片待匹配；预计匹配 {bulkRows.filter(row=>bulkImageFiles.some(file=>bulkImageMatch(row,file))).length} 个产品</div>}
              <button type="button" onClick={()=>void uploadBulkImagesAndImportDrafts()} disabled={!bulkRows.length||!bulkImageFiles.length||bulkImageBusy||bulkBusy} className="mt-2 w-full border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold disabled:opacity-50">{bulkImageBusy?"图片上传中…":"上传并自动关联图片"}</button>
              {bulkImageFiles.length>0 && <button type="button" onClick={()=>setBulkImageFiles([])} disabled={bulkImageBusy} className="mt-2 text-xs underline">清除所选图片</button>}
            </div>
            {draftSyncPending.length > 0 && <div className="mt-3 border border-amber-300 bg-amber-50 p-3">
              <div className="font-bold text-sm text-amber-900">网站草稿同步待恢复：{draftSyncPending.length} 项</div>
              <ul className="mt-2 text-xs list-disc pl-5">{draftSyncPending.map(item=><li key={item.id}>{item.name} (产品ID已保存)</li>)}</ul>
              <button type="button" onClick={()=>void retryDraftSync()} disabled={bulkBusy} className="mt-2 border border-amber-400 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">{bulkBusy?"同步重试中…":"重新同步网站草稿"}</button> <button type="button" onClick={()=>{if(window.confirm("确认清空这些失败记录？不会删除产品，只清除重试队列。"))setDraftSyncPending([]);}} disabled={bulkBusy} className="mt-2 ml-2 border px-3 py-2 text-xs disabled:opacity-50">清空队列</button>
            </div>}
            {bulkImportReport.length > 0 && <button type="button" onClick={exportBulkImportReport} className="mt-3 w-full border border-slate-300 bg-white px-3 py-2 text-xs font-bold">导出最近一次批量导入报告 CSV（{bulkImportReport.length} 项）</button>}
            {bulkRows.length > 0 && <>
              <div className="mt-3 max-h-[520px] overflow-auto border border-slate-200 bg-white text-[11px]">
                {bulkRows.map((row, index) => <details key={row.slug} className="border-b border-slate-100 px-3 py-2" open={index===0}>
                  <summary className="cursor-pointer font-bold flex justify-between gap-2"><span>{index + 1}. {row.name} <span className="font-normal text-slate-500">({row.model_code||row.slug})</span></span><span className="text-slate-500">{row.category}</span></summary>
                  {(() => { const quality = bulkProductQuality(row); return <div className="mt-2 text-xs border border-slate-200 p-2"><div className="font-bold">资料完整度：{quality.score}%</div><div className="text-slate-600">{quality.missing.length ? "待完善：" + quality.missing.join("、") : "基础检查全部通过"}</div></div>; })()}
                  <div className="mt-2 space-y-2">
                    {row.hero_image && <img src={row.hero_image} alt={row.name} className="max-h-40 object-contain border border-slate-100"/>}
                    <div><span className="font-bold">图片 URL:</span> {row.hero_image||"未关联主图"}</div>
                    <div><span className="font-bold">图片集:</span><pre className="whitespace-pre-wrap">{row.gallery||"无"}</pre></div>
                    <div><span className="font-bold">简述:</span> {row.short_description||"未生成"}</div>
                    <div><span className="font-bold">详情:</span><pre className="whitespace-pre-wrap">{row.description||"未生成"}</pre></div>
                    <div><span className="font-bold">技术参数:</span><pre className="whitespace-pre-wrap">{row.specifications||"无"}</pre></div>
                    <div><span className="font-bold">Features:</span><pre className="whitespace-pre-wrap">{row.features||"无"}</pre></div>
                    <div><span className="font-bold">SEO Title:</span> {row.seo_title||"未生成"}</div>
                    <div><span className="font-bold">SEO Description:</span> {row.seo_description||"未生成"}</div>
                    <div><span className="font-bold">认证:</span> {row.certifications||"无"}</div>
                  </div>
                </details>)}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2">
                <button type="button" onClick={() => void generateBulkProductCopy()} disabled={bulkBusy||bulkAiBusy} className="border border-[#7ca51c] bg-white px-3 py-2.5 text-xs font-bold disabled:opacity-50">{bulkAiBusy ? "AI 文案生成中…" : "AI 生成英文文案 / SEO"}</button>
                {bulkRows.length > 0 && bulkRows.some(row => !(row.hero_image || "").trim()) && <div className="mt-2 border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">缺少主图：{bulkRows.filter(row => !(row.hero_image || "").trim()).length} 个产品。关联图片后才能导入。</div>}\n                <button type="button" onClick={() => void importBulkProducts()} disabled={bulkBusy || bulkRows.some(row => !(row.hero_image || "").trim())} className="bg-white border border-slate-300 px-3 py-2.5 text-xs font-bold disabled:opacity-50">{bulkBusy ? "处理中…" : "批量导入为草稿"}</button>

              </div>
            </>}
          </div>
          <div className="mx-4 mb-4 border border-slate-200 p-3 space-y-3"><div className="font-bold text-sm">图片文件自动匹配预览</div><p className="text-xs text-slate-600">选择本地图片文件，系统按型号、Slug、产品名称匹配现有产品。仅预览匹配建议，不上传或修改产品。</p><input type="file" accept="image/*" multiple onChange={event=>setImageMatchFiles(Array.from(event.target.files||[]))} className="text-xs"/>{imageMatchFiles.length>0&&<div className="text-xs">已选 {imageMatchFiles.length} 张图片 · 匹配 {imageMatchFiles.filter(file=>suggestImageMatch(file.name,products)).length} · 未匹配 {imageMatchFiles.filter(file=>!suggestImageMatch(file.name,products)).length}</div>}{imageMatchFiles.length>0&&<div className="max-h-64 overflow-y-auto space-y-1">{imageMatchFiles.map((file,index)=>{const matched=suggestImageMatch(file.name,products);return <div key={index} className="border p-2 text-xs flex justify-between gap-3"><span className="break-all">{file.name}</span><span className={matched?"text-emerald-700":"text-amber-700"}>{matched?matched.name+" · "+(matched.model_code||matched.slug):"未找到可靠匹配"}</span></div>})}</div>}<button type="button" disabled={!imageMatchFiles.length} onClick={()=>{const rows=imageMatchFiles.map(file=>{const p=suggestImageMatch(file.name,products);return [file.name,p?.name||"",p?.model_code||p?.slug||"",p?.id||""];}).map(row=>row.map(v=>'"'+String(v||"").replace(/"/g,'""')+'"').join(",")).join("\n");const blob=new Blob(["\ufeff文件名,匹配产品,型号或Slug,产品ID\n"+rows],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="youjiu-image-match-preview.csv";a.click();URL.revokeObjectURL(url);}} className="border px-3 py-2 text-xs font-bold disabled:opacity-50">导出匹配预览 CSV</button><button type="button" onClick={()=>setImageMatchFiles([])} className="ml-2 text-xs underline">清空</button></div><div className="mx-4 mb-4 border border-slate-200 p-3 space-y-2"><div className="font-bold text-sm">缺主图修复工作区</div><div className="text-xs text-slate-600">选择缺主图产品，可下载 CSV 作为图片匹配清单。此工具不会上传、覆盖或删除图片。</div><button type="button" onClick={()=>{const rows=imageAuditCandidates.map(p=>[p.name,p.model_code||p.slug,p.category,p.id].map(v=>String(v||"").replace(/"/g,'""')).map(v=>'"'+v+'"').join(",")).join("\n");const blob=new Blob(["\ufeff产品名称,型号或Slug,分类,产品ID\n"+rows],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="youjiu-missing-product-images.csv";a.click();URL.revokeObjectURL(url);}} disabled={!imageAuditCandidates.length} className="border px-3 py-2 text-xs font-bold disabled:opacity-50">导出缺主图匹配清单 CSV（{imageAuditCandidates.length}款）</button></div><div className="mx-4 mb-4 border border-slate-200 p-3 space-y-3"><div className="font-bold text-sm">产品图片检查 · {productImageAudit.total} 款产品</div><div className="grid grid-cols-3 gap-2 text-xs"><div className="bg-slate-50 p-2"><div className="text-slate-500">缺主图</div><div className="font-bold text-lg">{productImageAudit.missingHero.length}</div></div><div className="bg-slate-50 p-2"><div className="text-slate-500">缺图片集</div><div className="font-bold text-lg">{productImageAudit.missingGallery.length}</div></div><div className="bg-slate-50 p-2"><div className="text-slate-500">重复主图URL</div><div className="font-bold text-lg">{productImageAudit.duplicateHero.length}</div></div></div>{productImageAudit.missingHero.length>0&&<details><summary className="cursor-pointer text-xs font-bold text-amber-700">查看缺主图产品</summary><ul className="mt-2 list-disc pl-5 text-xs space-y-1">{productImageAudit.missingHero.map(product=><li key={product.id}>{product.name} · {product.model_code||product.slug}</li>)}</ul></details>}{productImageAudit.missingGallery.length>0&&<details><summary className="cursor-pointer text-xs font-bold">查看缺图片集产品</summary><ul className="mt-2 list-disc pl-5 text-xs space-y-1">{productImageAudit.missingGallery.map(product=><li key={product.id}>{product.name} · {product.model_code||product.slug}</li>)}</ul></details>}{productImageAudit.duplicateHero.length>0&&<details><summary className="cursor-pointer text-xs font-bold">查看重复主图 URL（{productImageAudit.duplicateHero.length} 组）</summary><div className="mt-2 space-y-2">{productImageAudit.duplicateHero.map(([url,group])=><div key={url} className="border p-2 text-xs"><ul className="list-disc pl-5">{group.map(product=><li key={product.id}>{product.name} · {product.model_code||product.slug}</li>)}</ul><a href={url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-blue-700 underline">查看图片</a></div>)}</div></details>}</div><div className="p-4 space-y-3"><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="搜索产品名称、型号或 Slug" className="w-full border border-slate-300 px-3 py-3 text-sm"/><select value={filterCategory} onChange={event=>setFilterCategory(event.target.value)} className="w-full border border-slate-300 px-3 py-3 text-sm bg-white"><option value="all">全部产品分类</option>{categories.map(category=><option key={category.value} value={category.value}>{category.label}</option>)}</select></div>
          <div className="mx-4 my-4 border border-slate-200 bg-slate-50 p-3 space-y-3">
<div className="flex items-center justify-between text-xs font-bold"><span>批量管理 · 已选择 {selectedProductIds.length} 款</span><button type="button" className="underline" onClick={()=>setSelectedProductIds([])}>清空选择</button></div>
<button type="button" className="text-xs underline" onClick={()=>setSelectedProductIds(current=>current.length===filteredProducts.length?[]:filteredProducts.map(p=>p.id))}>{selectedProductIds.length===filteredProducts.length&&filteredProducts.length?"取消当前筛选全选":"选择当前筛选全部产品"}</button>
<div className="grid grid-cols-2 gap-2"><select value={batchCategory} onChange={e=>setBatchCategory(e.target.value)} className="border px-2 py-2 text-xs bg-white">{categories.map(cat=><option key={cat.value} value={cat.value}>{cat.label}</option>)}</select><button type="button" disabled={!selectedProductIds.length||loading} onClick={()=>void applyProductBatch({category:batchCategory},"修改分类")} className="border bg-white px-2 py-2 text-xs font-bold disabled:opacity-50">批量改分类</button></div>
<div className="grid grid-cols-2 gap-2"><button type="button" disabled={!selectedProductIds.length||loading} onClick={()=>void applyProductBatch({featured:true},"设为精选")} className="border bg-white px-2 py-2 text-xs font-bold disabled:opacity-50">设为精选</button><button type="button" disabled={!selectedProductIds.length||loading} onClick={()=>void applyProductBatch({featured:false},"取消精选")} className="border bg-white px-2 py-2 text-xs font-bold disabled:opacity-50">取消精选</button><button type="button" disabled={!selectedProductIds.length||loading} onClick={()=>void applyProductBatch({published:true},"发布产品")} className="border bg-white px-2 py-2 text-xs font-bold disabled:opacity-50">批量发布</button><button type="button" disabled={!selectedProductIds.length||loading} onClick={()=>void applyProductBatch({published:false},"下架产品")} className="border bg-white px-2 py-2 text-xs font-bold disabled:opacity-50">批量下架</button></div>
<label className="flex items-center gap-2 text-xs"><span>排序值：</span><input id="batch-sort" type="number" defaultValue={0} className="w-20 border px-2 py-2"/><button type="button" disabled={!selectedProductIds.length||loading} onClick={()=>{const el=document.getElementById("batch-sort") as HTMLInputElement|null; if(el) void applyProductBatch({sort_order:Number(el.value)},"调整排序");}} className="border bg-white px-2 py-2 font-bold disabled:opacity-50">批量设置</button></label></div><div className="divide-y divide-slate-100 max-h-[760px] overflow-y-auto">{filteredProducts.map(product=><div key={product.id} className={`p-4 flex gap-3 ${productDraft.id===product.id?"bg-[#f4f7e9]":""}`}><input type="checkbox" aria-label={`选择 ${product.name}`} checked={selectedProductIds.includes(product.id)} onChange={e=>setSelectedProductIds(current=>e.target.checked?[...current,product.id]:current.filter(id=>id!==product.id))} className="mt-2"/><div className="w-20 h-20 shrink-0 bg-slate-100">{(product.hero_image||product.image)?<img src={product.hero_image||product.image||""} alt={product.name} className="w-full h-full object-cover"/>:<div className="w-full h-full flex items-center justify-center text-[9px] text-slate-400">NO IMAGE</div>}</div><div className="min-w-0 flex-1"><div className="font-bold text-sm truncate">{product.name}</div><div className="text-[10px] text-slate-500 mt-1">{product.model_code||product.slug}</div><div className="flex gap-2 mt-2"><span className={`text-[9px] px-2 py-1 ${product.published?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500"}`}>{product.published?"已发布":"草稿"}</span>{product.featured&&<span className="text-[9px] px-2 py-1 bg-[#eff5d8] text-[#607f12]">推荐</span>}</div><button onClick={()=>editProduct(product)} className="text-xs font-bold underline mt-3">编辑产品 →</button></div></div>)}{!filteredProducts.length&&<div className="p-8 text-sm text-slate-500 text-center">暂时没有产品记录。点击“新增产品”开始建立目录。</div>}</div>
        </section>

        <section className="bg-white border border-slate-200">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4"><div><div className="text-[10px] tracking-widest text-[#7ca51c] font-black">{productDraft.id?"EDIT PRODUCT":"NEW PRODUCT"}</div><h2 className="font-black text-xl mt-1">{productDraft.id ? "编辑产品详情" : "新建产品"}</h2></div>{productDraft.id&&<button onClick={()=>setProductDraft(emptyProduct())} className="text-xs border border-slate-300 px-3 py-2">新建另一款</button>}</div>
          <form onSubmit={saveProduct} className="p-5 md:p-7">
            <div className="grid md:grid-cols-2 gap-4">
              <label className="block text-xs font-bold">产品名称 / Product Name<input required value={productDraft.name} onChange={event=>updateProductDraft("name",event.target.value)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
              <label className="block text-xs font-bold">型号 / Model Code<input value={productDraft.model_code} onChange={event=>updateProductDraft("model_code",event.target.value)} placeholder="e.g. YJ-E01" className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
              <label className="block text-xs font-bold">URL Slug<input required value={productDraft.slug} onChange={event=>updateProductDraft("slug",event.target.value)} placeholder="electric-motorcycle-model" className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label>
              <label className="block text-xs font-bold">产品分类<select value={productDraft.category} onChange={event=>updateProductDraft("category",event.target.value)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal bg-white">{categories.map(category=><option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
            </div>

            <div className="mt-7 border-t border-slate-200 pt-6">
              <div className="flex flex-wrap justify-between items-center gap-3"><div><h3 className="font-black">产品图片</h3><p className="text-xs text-slate-500 mt-1">支持 JPG / PNG / WebP / AVIF，上传时自动压缩并转换为 WebP（原图最大 12MB）。</p></div><label className="inline-flex items-center bg-[#101923] text-white text-xs font-bold px-4 py-3 cursor-pointer">{uploading?"正在上传...":"上传图片"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple disabled={uploading} onChange={uploadProductImages} className="hidden"/></label></div>
              <div className="grid md:grid-cols-[200px_1fr] gap-4 mt-5"><div className="aspect-[4/3] bg-slate-100 border border-slate-200 overflow-hidden">{productDraft.hero_image?<img src={productDraft.hero_image} alt="产品主图预览" className="w-full h-full object-contain"/>:<div className="w-full h-full flex items-center justify-center text-xs text-slate-400">主图预览</div>}</div><div className="space-y-3"><label className="block text-xs font-bold">主图 URL<input value={productDraft.hero_image} onChange={event=>updateProductDraft("hero_image",event.target.value)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-xs font-normal"/></label><label className="block text-xs font-bold">图片集 URL（每行一张）<textarea rows={3} value={productDraft.gallery_text} onChange={event=>updateProductDraft("gallery_text",event.target.value)} placeholder="上传后自动填入；也可粘贴已有图片 URL" className="w-full border border-slate-300 px-3 py-3 mt-2 text-xs font-normal"/></label></div></div>
            </div>

            <div className="mt-7 border-t border-slate-200 pt-6"><h3 className="font-black mb-4">产品文案与详情</h3><label className="block text-xs font-bold">简短介绍 / Short Description<textarea rows={2} value={productDraft.short_description} onChange={event=>updateProductDraft("short_description",event.target.value)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><label className="block text-xs font-bold mt-4">详细描述 / Product Detail<textarea rows={7} value={productDraft.description} onChange={event=>updateProductDraft("description",event.target.value)} placeholder="可分段填写用途、产品特点、选配方案、包装方式、OEM 支持等内容。" className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><p className="text-[10px] text-slate-400 mt-2">详情页会按段落显示。建议每段只写一个主题，便于海外采购商阅读。</p></div>

            <div className="mt-7 border-t border-slate-200 pt-6"><h3 className="font-black mb-4">技术参数与卖点</h3><div className="grid md:grid-cols-2 gap-4"><label className="block text-xs font-bold">技术参数（每行：参数名: 参数值）<textarea rows={7} value={productDraft.specifications_text} onChange={event=>updateProductDraft("specifications_text",event.target.value)} placeholder={"Motor Power: 1500W\nRated Voltage: 72V\nBattery: Lithium / Lead-acid"} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><label className="block text-xs font-bold">产品卖点（每行一项）<textarea rows={7} value={productDraft.features_text} onChange={event=>updateProductDraft("features_text",event.target.value)} placeholder={"Efficient BLDC motor\nReinforced frame\nOEM color options"} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><label className="block text-xs font-bold md:col-span-2">证书 / 文件（每行一项）<textarea rows={3} value={productDraft.certifications_text} onChange={event=>updateProductDraft("certifications_text",event.target.value)} placeholder="仅填写已核实且允许公开的证书或测试文件名称。" className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label></div></div>

            <ProductMarketingEditor productId={productDraft.id} accessToken={accessToken}/>

            <div className="mt-7 border-t border-slate-200 pt-6"><div className="text-[10px] tracking-widest text-[#7ca51c] font-black mb-3">LIVE DETAIL PAGE PREVIEW</div><div className="border border-slate-200 bg-white"><div className="grid md:grid-cols-[.9fr_1.1fr]"><div className="bg-[#eef1f1] min-h-[220px]">{productDraft.hero_image?<img src={productDraft.hero_image} alt="Product preview" className="w-full h-full max-h-[340px] object-contain"/>:<div className="h-full min-h-[220px] flex items-center justify-center text-xs text-slate-400">Upload a product image</div>}</div><div className="p-6"><div className="text-[10px] font-black tracking-widest text-[#7ca51c]">{productDraft.model_code || "YOUJIU PRODUCT"}</div><h3 className="text-2xl font-black mt-2">{productDraft.name || "Product name preview"}</h3><p className="text-sm text-slate-500 leading-6 mt-3 whitespace-pre-line">{productDraft.short_description || "Your short product introduction will appear here."}</p><div className="text-[10px] font-black tracking-widest mt-6">SPECIFICATIONS</div><div className="mt-3 space-y-2">{Object.entries(parseSpecifications(productDraft.specifications_text)).slice(0,5).map(([key,value])=><div key={key} className="flex justify-between gap-4 text-xs border-b border-slate-100 pb-2"><span className="text-slate-500">{key}</span><span className="font-semibold text-right">{value}</span></div>)}</div></div></div><div className="border-t border-slate-200 p-6"><div className="font-black text-sm">Product description</div><p className="text-sm text-slate-600 leading-6 mt-3 whitespace-pre-line">{productDraft.description || "The full product description will appear here."}</p></div></div></div>

            <div className="mt-7 border-t border-slate-200 pt-6"><h3 className="font-black mb-4">搜索引擎设置 / SEO</h3><div className="grid md:grid-cols-2 gap-4"><label className="block text-xs font-bold">SEO Title<input value={productDraft.seo_title} onChange={event=>updateProductDraft("seo_title",event.target.value)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><label className="block text-xs font-bold">SEO Description<textarea rows={2} value={productDraft.seo_description} onChange={event=>updateProductDraft("seo_description",event.target.value)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label></div></div>

            <div className="mt-7 border-t border-slate-200 pt-6 flex flex-wrap items-center gap-6"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={productDraft.featured} onChange={event=>updateProductDraft("featured",event.target.checked)}/>首页推荐产品</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={productDraft.published} onChange={event=>updateProductDraft("published",event.target.checked)}/>立即发布到网站</label><label className="flex items-center gap-2 text-xs">排序<input type="number" value={productDraft.sort_order} onChange={event=>updateProductDraft("sort_order",event.target.value)} className="w-20 border border-slate-300 px-2 py-2"/></label><div className="ml-auto flex gap-2"><button type="button" onClick={()=>setProductDraft(emptyProduct())} className="border border-slate-300 px-4 py-3 text-xs font-bold">清空</button><button disabled={loading||uploading} className="btn-primary disabled:opacity-50">{loading?"保存中...":"保存产品资料"}</button></div></div>
          </form>
        </section>
      </div>}

      {tab === "content" && <div className="grid xl:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        <section className="bg-white border border-slate-200"><div className="p-5 border-b border-slate-200"><h2 className="font-black text-lg">页面内容模块</h2><p className="text-xs text-slate-500 mt-1">选择当前网站页面已绑定的文案区域</p></div>
          
          <div className="divide-y divide-slate-100">{contentBlocks.map(block=><button key={block.key} onClick={()=>editContent(block)} className={`w-full text-left p-4 hover:bg-slate-50 ${contentDraft?.key===block.key?"bg-[#f4f7e9]":""}`}><div className="font-bold text-sm">{block.label}</div><div className="text-[10px] text-slate-400 mt-1">{block.page} / {block.key}</div><div className="mt-2 text-[10px]">{block.published?<span className="text-emerald-700">网站展示中</span>:<span className="text-slate-400">未发布</span>}</div></button>)}{!contentBlocks.length&&<div className="p-8 text-sm text-slate-500">暂时没有文案模块。</div>}</div>
        </section>
        <section className="bg-white border border-slate-200">
          <div className="p-5 border-b border-slate-200"><div className="text-[10px] tracking-widest text-[#7ca51c] font-black">MARKETING COPY EDITOR</div><h2 className="font-black text-xl mt-1">{contentDraft?.label || "选择一个内容模块"}</h2><p className="text-xs text-slate-500 mt-2">编辑后保存，网站读取数据库中的新文案，不需要重新部署。</p></div>
          {contentDraft ? <form onSubmit={saveContent} className="p-5 md:p-7"><div className="grid md:grid-cols-2 gap-4 mb-5"><label className="block text-xs font-bold">模块名称<input value={contentDraft.label} onChange={event=>setContentDraft(current=>current?({...current,label:event.target.value}):current)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/></label><label className="block text-xs font-bold">页面<select value={contentDraft.page} onChange={event=>setContentDraft(current=>current?({...current,page:event.target.value}):current)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal bg-white"><option value="home">首页</option><option value="about">About</option><option value="products">产品中心</option><option value="contact">Contact</option><option value="inquiry">询盘页</option><option value="global">全站</option></select></label></div><div className="space-y-4">{Object.entries(contentDraft.content).map(([key,value])=>key === "image_url" ? <div key={key} className="block text-xs font-bold">{contentFieldLabels[key] || key}<div className="grid md:grid-cols-[1fr_auto] gap-3 mt-2"><input value={value} onChange={event=>setContentDraft(current=>current?({...current,content:{...current.content,[key]:event.target.value}}):current)} className="w-full border border-slate-300 px-3 py-3 text-sm font-normal"/><label className="inline-flex items-center justify-center bg-[#101923] text-white px-4 py-3 text-xs font-bold cursor-pointer">{uploading?"正在上传...":"上传替换图片"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploading} onChange={event=>void uploadContentImage(event,key)} className="hidden"/></label></div>{value&&<img src={value} alt="营销页面图片预览" className="mt-3 max-h-56 w-full object-contain bg-slate-100 border border-slate-200"/>}</div> : <label key={key} className="block text-xs font-bold">{contentFieldLabels[key] || key}{["body","secondary_body","headline"].includes(key)?<textarea rows={key==="body"?5:3} value={value} onChange={event=>setContentDraft(current=>current?({...current,content:{...current.content,[key]:event.target.value}}):current)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/>:<input value={value} onChange={event=>setContentDraft(current=>current?({...current,content:{...current.content,[key]:event.target.value}}):current)} className="w-full border border-slate-300 px-3 py-3 mt-2 text-sm font-normal"/>}</label>) }{!Object.keys(contentDraft.content).length&&<p className="text-sm text-slate-500">该模块暂无字段。请先添加字段或选择其他模块。</p>}</div><div className="mt-8 bg-[#101923] text-white p-7 md:p-9"><div className="text-[10px] tracking-[.2em] text-[#b8ed36] font-black">{contentDraft.content.eyebrow || "MARKETING EYEBROW"}</div><h3 className="text-3xl md:text-4xl font-black mt-4 whitespace-pre-line">{contentDraft.content.headline_before ? <>{contentDraft.content.headline_before}<br/><span className="text-[#b8ed36]">{contentDraft.content.headline_accent}</span><br/>{contentDraft.content.headline_after}</> : contentDraft.content.headline || "Your marketing headline preview"}</h3><p className="text-slate-300 text-sm leading-7 mt-5 whitespace-pre-line">{contentDraft.content.body || "The marketing copy preview will appear here."}</p>{contentDraft.content.primary_label && <span className="inline-block bg-[#b8ed36] text-[#101923] text-xs font-black px-4 py-3 mt-6">{contentDraft.content.primary_label}</span>}</div><div className="mt-7 border-t border-slate-200 pt-5 flex flex-wrap items-center justify-between gap-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={contentDraft.published} onChange={event=>setContentDraft(current=>current?({...current,published:event.target.checked}):current)}/>在网站展示此模块</label><button disabled={loading||uploading} className="btn-primary disabled:opacity-50">{loading?"保存中...":uploading?"图片上传中...":"保存文案"}</button></div></form>:<div className="p-10 text-sm text-slate-500">从左侧选择一个首页、About 或产品分类文案模块。</div>}
        </section>
      </div>}

      {tab === "visitors" && <VisitorMonitor accessToken={accessToken}/>}

      {tab === "blog" && <BlogManager accessToken={accessToken}/>}

      {tab === "faqs" && <FAQManager accessToken={accessToken}/>}

      {tab === "images" && <ImageMigrationManager accessToken={accessToken}/>}

      {tab === "inquiries" && <section className="bg-white border border-slate-200 overflow-x-auto"><div className="p-5 border-b border-slate-200"><h2 className="font-black text-lg">客户询盘</h2><p className="text-xs text-slate-500 mt-1">最新 200 条询盘 · {inquiries.length} 条已加载</p></div><table className="w-full text-left text-sm min-w-[1050px]"><thead className="bg-[#e9edef] text-[10px] tracking-widest uppercase"><tr>{["客户","公司 / 国家","产品","数量","留言","状态","收到时间"].map(label=><th key={label} className="p-4">{label}</th>)}</tr></thead><tbody>{inquiries.map(item=><tr key={item.id} className="border-t border-slate-100 align-top"><td className="p-4"><div className="font-bold">{item.name}</div><a className="text-xs text-blue-700" href={`mailto:${item.email}`}>{item.email}</a>{item.phone&&<div className="text-xs text-slate-500 mt-1">{item.phone}</div>}</td><td className="p-4 text-xs">{item.company||"—"}<div className="text-slate-500 mt-1">{item.country||"—"}</div></td><td className="p-4 text-xs">{item.product_name||item.product_category||"General enquiry"}</td><td className="p-4 text-xs">{item.quantity||"—"}</td><td className="p-4 text-xs max-w-xs whitespace-pre-wrap">{item.message}</td><td className="p-4"><select aria-label="Enquiry status" value={item.status||"new"} onChange={event=>void updateInquiryStatus(item.id,event.target.value)} className="border border-slate-300 px-2 py-2 text-xs bg-white"><option value="new">New</option><option value="contacted">Contacted</option><option value="qualified">Qualified</option><option value="closed">Closed</option></select></td><td className="p-4 text-xs text-slate-500 whitespace-nowrap">{new Date(item.created_at).toLocaleString()}</td></tr>)}</tbody></table>{!inquiries.length&&!loading&&<p className="p-10 text-center text-slate-500 text-sm">暂无询盘记录。</p>}</section>}
    </div>
  </main>;
}
