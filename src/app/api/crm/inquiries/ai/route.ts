import { NextRequest, NextResponse } from "next/server";
import { productCategories } from "@/data/company";
import { SUPPORTED_LOCALES, localeNames } from "@/lib/i18n";

export const runtime = "edge";

const URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";

async function requireAdmin(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || !URL || !SERVICE || !ANON) return null;
  const userResponse = await fetch(URL + "/auth/v1/user", { headers: { apikey: ANON, Authorization: "Bearer " + token }, cache: "no-store" });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as { id?: string };
  if (!user.id) return null;
  const profileResponse = await fetch(URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", {
    headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE }, cache: "no-store"
  });
  if (!profileResponse.ok) return null;
  const rows = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
  return rows[0]?.role === "admin" && rows[0]?.is_active ? user.id : null;
}

async function db(path: string, init: RequestInit = {}) {
  const response = await fetch(URL + "/rest/v1/" + path, {
    ...init, headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", ...(init.headers || {}) }, cache: "no-store"
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Database request failed (" + response.status + "): " + body.slice(0, 500));
  return body ? JSON.parse(body) : null;
}

export async function GET(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  try {
    const [knowledge, settings, products, faqs] = await Promise.all([
      db("crm_inquiry_ai_knowledge?select=*&order=updated_at.desc&limit=500"),
      db("crm_inquiry_ai_settings?select=*&id=eq.true&limit=1"),
      db("products?select=id,name,category,model_code,short_description,seo_title,seo_description&order=name.asc&limit=2000"),
      db("faqs?select=question,keywords,category,status&status=eq.published&limit=1000")
    ]);
    const productRows = products as Array<{id:string;name:string;category:string;model_code?:string|null;short_description?:string|null;seo_title?:string|null;seo_description?:string|null}>;
    const categoryMap = new Map<string,{value:string;label:string;products:string[]}>();
    for (const category of productCategories) categoryMap.set(category.id,{value:category.id,label:category.name,products:[]});
    for (const product of productRows) {
      const value = String(product.category || "").trim();
      if (!value) continue;
      const current = categoryMap.get(value) || {value,label:value.replace(/[-_]/g," ").replace(/\\b\\w/g,x=>x.toUpperCase()),products:[]};
      if (product.name && !current.products.includes(product.name)) current.products.push(product.name);
      categoryMap.set(value,current);
    }
    const keywordSet = new Set<string>();
    const addTerms = (value: unknown) => {
      const raw = String(value || "").trim();
      if (!raw) return;
      if (raw.length <= 64) keywordSet.add(raw);
      raw.split(/[;,，、|\\n]+/).map(x=>x.trim()).filter(x=>x.length>=2&&x.length<=48).forEach(x=>keywordSet.add(x));
    };
    for (const product of productRows) {
      addTerms(product.name); addTerms(product.model_code); addTerms(product.category);
      addTerms(product.short_description); addTerms(product.seo_title); addTerms(product.seo_description);
    }
    for (const faq of faqs as Array<{question?:string;keywords?:string[];category?:string}>) {
      addTerms(faq.question); addTerms(faq.category);
      for (const keyword of faq.keywords || []) addTerms(keyword);
    }
    const locales = SUPPORTED_LOCALES.map(code=>({code,label:localeNames[code]}));
    return NextResponse.json({
      knowledge,
      settings: settings?.[0] || { auto_reply_enabled: false, min_confidence: 75, acknowledgement_enabled: true, allowed_locales: ["en"] },
      options: {
        productCategories: [...categoryMap.values()].sort((a,b)=>a.label.localeCompare(b.label)),
        keywords: [...keywordSet].sort((a,b)=>a.localeCompare(b)),
        locales
      }
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load AI settings." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  try {
    const body = await request.json() as Record<string, unknown>;
    if (body.action === "save_knowledge") {
      const title = String(body.title || "").trim().slice(0, 200);
      const content = String(body.content || "").trim().slice(0, 12000);
      if (title.length < 3 || content.length < 20) return NextResponse.json({ error: "标题至少3个字符，知识内容至少20个字符。" }, { status: 400 });
      const payload = {
        title, content, category: String(body.category || "general").slice(0, 80),
        product_categories: Array.isArray(body.product_categories) ? body.product_categories.map(String).slice(0, 20) : [],
        keywords: Array.isArray(body.keywords) ? body.keywords.map(String).slice(0, 30) : [],
        locale: String(body.locale || "en").slice(0, 12),
        source_type: ["manual","faq","product","policy"].includes(String(body.source_type)) ? body.source_type : "manual",
        status: body.status === "approved" ? "approved" : "draft",
        updated_by: adminId, ...(body.status === "approved" ? { approved_by: adminId, approved_at: new Date().toISOString() } : {})
      };
      const id = String(body.id || "");
      const rows = await db("crm_inquiry_ai_knowledge" + (id ? "?id=eq." + encodeURIComponent(id) : ""), {
        method: id ? "PATCH" : "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(id ? payload : { ...payload, created_by: adminId })
      });
      return NextResponse.json({ item: Array.isArray(rows) ? rows[0] : rows });
    }
    if (body.action === "delete_knowledge") {
      const id = String(body.id || "");
      if (!id) return NextResponse.json({ error: "Knowledge id is required." }, { status: 400 });
      await db("crm_inquiry_ai_knowledge?id=eq." + encodeURIComponent(id), { method: "DELETE" });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "save_settings") {
      const confidence = Math.max(75, Math.min(100, Math.round(Number(body.min_confidence) || 75)));
      const payload = {
        id: true, auto_reply_enabled: body.auto_reply_enabled === true,
        min_confidence: confidence, acknowledgement_enabled: body.acknowledgement_enabled !== false,
        allowed_locales: Array.isArray(body.allowed_locales) ? body.allowed_locales.map(String).slice(0, 12) : ["en"],
        updated_by: adminId, updated_at: new Date().toISOString()
      };
      const rows = await db("crm_inquiry_ai_settings?on_conflict=id", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(payload)
      });
      return NextResponse.json({ settings: Array.isArray(rows) ? rows[0] : rows });
    }
    if (body.action === "import_published_faqs") {
      const faqs = await db("faqs?select=id,question,answer,category,product_categories,keywords,locale&status=eq.published&limit=500");
      let imported = 0;
      for (const faq of faqs as Array<Record<string, unknown>>) {
        if (!String(faq.answer || "").trim()) continue;
        const existing = await db("crm_inquiry_ai_knowledge?select=id&source_type=eq.faq&source_ref=eq." + encodeURIComponent(String(faq.id)) + "&limit=1");
        if (Array.isArray(existing) && existing.length) continue;
        await db("crm_inquiry_ai_knowledge", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({
          title: faq.question, content: faq.answer, category: faq.category || "faq",
          product_categories: faq.product_categories || [], keywords: faq.keywords || [],
          locale: faq.locale || "en", source_type: "faq", source_ref: faq.id,
          status: "draft", created_by: adminId, updated_by: adminId
        }) });
        imported++;
      }
      return NextResponse.json({ imported, message: "Published FAQs imported as drafts. Review and approve before auto-reply can use them." });
    }
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI knowledge operation failed." }, { status: 500 });
  }
}
