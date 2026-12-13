import { NextRequest, NextResponse } from "next/server";
import { getTranslationGlossary } from "../../../../lib/translation-glossary";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const localeNames: Record<string, string> = {
  zh: "Simplified Chinese",
  fr: "French",
  de: "German",
  es: "Spanish",
  ar: "Arabic",
  ru: "Russian",
  pt: "Portuguese"
};
const TRANSLATION_MODEL = process.env.GEMINI_TRANSLATION_MODEL || "gemini-3.5-flash-lite";
const MAX_SOURCE_CHARS = 30000;

// These identifiers are technical/commercial tokens, not prose. They must remain unchanged.
const protectedTokenPattern = /https?:\/\/[^\s"'<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\d+(?:[.,]\d+)?\b|\b\d+(?:[.,]\d+)?\s?(?:W|kW|V|Ah|mAh|Wh|kWh|km\/h|mph|km|mm|cm|kg|g|Hz|rpm|A|%|HQ|CBM|PCS)\b|\b(?:CKD|SKD|OEM|ODM|BLDC|BMS|VIN|HS\s?Code|FOB|CIF|EXW|FCA|CFR|CPT|CIP|DAP|DPU|DDP|MOQ|TT|L\/C|UN38\.3|MSDS|IEC|ISO\s?\d{4,5})\b|\b[A-Z]{2,}[A-Z0-9-]*\d+[A-Z0-9-]*\b/gi;

function collectProtectedTokens(value: unknown, output = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    for (const match of value.matchAll(protectedTokenPattern)) output.add(match[0]);
  } else if (Array.isArray(value)) {
    value.forEach(item => collectProtectedTokens(item, output));
  } else if (value && typeof value === "object") {
    Object.values(value as Record<string, unknown>).forEach(item => collectProtectedTokens(item, output));
  }
  return output;
}

function compareProtectedFields(source: unknown, translated: unknown, path = "$", field = ""): string[] {
  const immutableFields = new Set(["id", "slug", "model_code", "category", "product_categories", "type", "image", "hero_image", "gallery", "button_url", "video_url", "image_url", "url"]);
  if (immutableFields.has(field) && JSON.stringify(source) !== JSON.stringify(translated)) return [path + ": protected identifier or asset path changed"];
  if (Array.isArray(source)) {
    if (!Array.isArray(translated)) return [];
    return source.flatMap((item, index) => compareProtectedFields(item, translated[index], path + "[" + index + "]", field));
  }
  if (source && typeof source === "object" && translated && typeof translated === "object" && !Array.isArray(translated)) {
    return Object.keys(source as Record<string, unknown>).flatMap(key => compareProtectedFields((source as Record<string, unknown>)[key], (translated as Record<string, unknown>)[key], path + "." + key, key));
  }
  return [];
}
function compareStructure(source: unknown, translated: unknown, path = "$"): string[] {
  if (Array.isArray(source)) {
    if (!Array.isArray(translated)) return [`${path}: array type changed`];
    if (source.length !== translated.length) return [`${path}: array length changed`];
    return source.flatMap((item, index) => compareStructure(item, translated[index], `${path}[${index}]`));
  }
  if (source && typeof source === "object") {
    if (!translated || typeof translated !== "object" || Array.isArray(translated)) return [`${path}: object type changed`];
    const sourceObject = source as Record<string, unknown>;
    const translatedObject = translated as Record<string, unknown>;
    const sourceKeys = Object.keys(sourceObject).sort();
    const translatedKeys = Object.keys(translatedObject).sort();
    if (sourceKeys.join("|") !== translatedKeys.join("|")) return [`${path}: JSON keys changed`];
    return sourceKeys.flatMap(key => compareStructure(sourceObject[key], translatedObject[key], `${path}.${key}`));
  }
  if (typeof source !== typeof translated) return [`${path}: value type changed`];
  if (typeof source === "number" && source !== translated) return [`${path}: numeric value changed`];
  if (typeof source === "boolean" && source !== translated) return [`${path}: boolean value changed`];
  if (source === null && translated !== null) return [`${path}: null value changed`];
  return [];
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { locale?: string; source?: unknown; translated?: unknown; mode?: "translate" | "review"; accessToken?: string };
    const authorization = request.headers.get("authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() || body.accessToken?.trim();
    if (!token) return NextResponse.json({ error: "翻译请求未收到登录凭证。请退出 YOUJIU 后台重新登录，再重试。" }, { status: 401 });

    const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    if (userResponse.status === 401) return NextResponse.json({ error: "Supabase 登录凭证已失效。请重新登录 CRM 后再试一次。" }, { status: 401 });
    if (!userResponse.ok) return NextResponse.json({ error: `无法验证 CRM 登录身份（Supabase HTTP ${userResponse.status}）。` }, { status: 401 });
    const user = await userResponse.json() as { id?: string };
    if (!user.id) return NextResponse.json({ error: "CRM 登录身份无效，请重新登录。" }, { status: 401 });

    const profileResponse = await fetch(`${SUPABASE_URL}/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq.${encodeURIComponent(user.id)}&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    if (!profileResponse.ok) return NextResponse.json({ error: "无法验证 CRM 管理员权限。" }, { status: 403 });
    const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
    if (!profiles[0] || profiles[0].role !== "admin" || !profiles[0].is_active) return NextResponse.json({ error: "当前账号没有有效的 CRM 管理员权限。" }, { status: 403 });

    const locale = body.locale || "";
    if (!localeNames[locale]) return NextResponse.json({ error: "Unsupported target language." }, { status: 400 });
    if (!body.source || typeof body.source !== "object" || Array.isArray(body.source)) return NextResponse.json({ error: "Source content must be a JSON object." }, { status: 400 });
    if (body.mode === "review" && (!body.translated || typeof body.translated !== "object" || Array.isArray(body.translated))) return NextResponse.json({ error: "An existing translation JSON object is required for AI review." }, { status: 400 });
    const sourceJson = JSON.stringify(body.source);
    if (sourceJson.length > MAX_SOURCE_CHARS) return NextResponse.json({ error: `Source content exceeds the ${MAX_SOURCE_CHARS.toLocaleString()} character limit. Split long articles into sections before translating.` }, { status: 413 });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GEMINI_API_KEY is not configured." }, { status: 503 });

    const glossary = getTranslationGlossary(locale);
    const instruction = [
      "You are the senior localization editor for YOUJIU, a B2B electric mobility vehicle and industrial components exporter.",
      body.mode === "review" ? `Review and professionally edit the supplied existing ${localeNames[locale]} translation against the English source for professional importers, distributors, assemblers and OEM buyers. Correct mistranslations, omissions, awkward wording and inconsistent terminology while preserving meaning.` : `Translate all reader-facing text into ${localeNames[locale]} for professional importers, distributors, assemblers and OEM buyers.`,
      "Use natural, market-appropriate business language; do not translate word-for-word when that would sound unnatural.",
      "Preserve every JSON key, object structure, array order and array length. Translate only human-readable string values.",
      "Preserve every number, decimal value, URL, email address, SKU, model code, product name, brand name, slug, identifier, measurement, technical unit, HTML tag, Markdown link destination and template placeholder exactly.",
      "Never change or infer motor power, voltage, battery capacity, range, speed, tire size, loading quantity, HS code, certification, legal requirement, price, MOQ, Incoterm, delivery term or payment term.",
      "Keep these industry abbreviations and trade terms unchanged: CKD, SKD, OEM, ODM, BLDC, BMS, VIN, HS Code, FOB, CIF, EXW, FCA, CFR, CPT, CIP, DAP, DPU, DDP, MOQ, TT, L/C, UN38.3, MSDS, IEC and ISO.",
      "Use consistent terminology throughout the supplied content. Avoid unsupported superlatives, marketing claims, legal conclusions and fabricated facts.",
      "For Arabic, use clear Modern Standard Arabic and right-to-left natural phrasing. For Chinese, use Simplified Chinese.",
      glossary ? "Apply this preferred YOUJIU industry glossary consistently:\n" + glossary : "",
      "Return only a valid JSON object. Do not include Markdown fences, explanations or additional keys."
    ].join("\n");

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${TRANSLATION_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const aiResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instruction }] },
        contents: [{ role: "user", parts: [{ text: body.mode === "review" ? JSON.stringify({ english_source: body.source, existing_translation: body.translated }) : sourceJson }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.1 }
      }),
      cache: "no-store"
    });
    const result = await aiResponse.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; error?: { message?: string } };
    if (!aiResponse.ok) return NextResponse.json({ error: result.error?.message || `Gemini request failed (HTTP ${aiResponse.status}).` }, { status: 502 });
    const output = result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!output) return NextResponse.json({ error: "Gemini returned no translation text." }, { status: 502 });

    let translated: unknown;
    try { translated = JSON.parse(output); } catch { return NextResponse.json({ error: "Gemini returned invalid JSON. Please retry or reduce the source content size." }, { status: 502 }); }
    if (!translated || typeof translated !== "object" || Array.isArray(translated)) return NextResponse.json({ error: "Gemini returned an invalid JSON object." }, { status: 502 });

    const structuralIssues = [...compareStructure(body.source, translated), ...compareProtectedFields(body.source, translated)];
    if (structuralIssues.length) {
      return NextResponse.json({ error: "Translation quality check failed: JSON structure or protected values changed.", quality_issues: structuralIssues.slice(0, 20) }, { status: 422 });
    }
    const translatedText = JSON.stringify(translated);
    const missingTokens = [...collectProtectedTokens(body.source)].filter(token => !translatedText.includes(token));
    if (missingTokens.length) {
      return NextResponse.json({ error: "Translation quality check failed: one or more technical/commercial tokens were changed or omitted.", quality_issues: missingTokens.slice(0, 30) }, { status: 422 });
    }

    return NextResponse.json({ translated, provider: "Google Gemini", model: TRANSLATION_MODEL, mode: body.mode || "translate", quality: { structure_valid: true, protected_tokens_valid: true, publish_allowed: true, human_review_recommended: true } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Translation failed." }, { status: 500 });
  }
}
