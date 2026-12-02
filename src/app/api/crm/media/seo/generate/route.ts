import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 45;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const text = (value: unknown, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

async function authorize(token: string) {
  const headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + token };
  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", { headers, cache: "no-store" });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as { id?: string };
  if (!user.id) return null;
  const profileResponse = await fetch(
    SUPABASE_URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1",
    { headers, cache: "no-store" }
  );
  if (!profileResponse.ok) return null;
  const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
  const profile = profiles[0];
  if (profile?.is_active && ["admin", "sales"].includes(profile.role)) return { id: user.id, headers };
  const cms = await fetch(SUPABASE_URL + "/rest/v1/cms_admins?select=user_id&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", { headers, cache: "no-store" });
  if (cms.ok && (await cms.json() as Array<{ user_id: string }>).length) return { id: user.id, headers };
  return null;
}

function parseJson(raw: string) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI 返回内容不是有效 JSON，请重新生成。");
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

export async function POST(request: NextRequest) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return NextResponse.json({ error: "Login required." }, { status: 401 });
    const actor = await authorize(token);
    if (!actor) return NextResponse.json({ error: "Image SEO access denied." }, { status: 403 });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "服务器未配置 GEMINI_API_KEY，暂时无法使用 AI 图片 SEO。" }, { status: 503 });
    const body = await request.json() as { asset_id?: string; language?: string; market?: string; extra_context?: string };
    const assetId = text(body.asset_id, 80);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
      return NextResponse.json({ error: "Valid asset_id required." }, { status: 400 });
    }

    const assetResponse = await fetch(
      SUPABASE_URL + "/rest/v1/crm_media_assets?select=id,public_url,original_name,collection,image_role,folder_id,width,height,mime_type,image_title,alt_text,caption,description,seo_keywords&id=eq." + encodeURIComponent(assetId) + "&status=eq.active&limit=1",
      { headers: actor.headers, cache: "no-store" }
    );
    if (!assetResponse.ok) throw new Error("读取图片资产失败：" + (await assetResponse.text()).slice(0, 250));
    const assets = await assetResponse.json() as Array<Record<string, unknown>>;
    const asset = assets[0];
    if (!asset) return NextResponse.json({ error: "图片不存在或已归档。" }, { status: 404 });

    let productContext = "";
    if (typeof asset.folder_id === "string") {
      const folderResponse = await fetch(
        SUPABASE_URL + "/rest/v1/crm_media_folders?select=product_id,folder_name,model_code&id=eq." + encodeURIComponent(asset.folder_id) + "&limit=1",
        { headers: actor.headers, cache: "no-store" }
      );
      if (folderResponse.ok) {
        const folders = await folderResponse.json() as Array<{ product_id?: string | null; folder_name?: string; model_code?: string | null }>;
        const folder = folders[0];
        if (folder) {
          productContext = "Product folder: " + text(folder.folder_name, 120) + "; model code: " + text(folder.model_code, 80) + ". ";
          if (folder.product_id) {
            const productResponse = await fetch(
              SUPABASE_URL + "/rest/v1/products?select=*&id=eq." + encodeURIComponent(folder.product_id) + "&limit=1",
              { headers: actor.headers, cache: "no-store" }
            );
            if (productResponse.ok) {
              const products = await productResponse.json() as Array<Record<string, unknown>>;
              const product = products[0];
              if (product) {
                const allowed = ["name", "model_code", "category", "motor_power", "power", "max_speed", "speed", "range_km", "range", "battery_type", "battery_voltage", "battery_capacity", "tire_size", "front_tire", "rear_tire", "charging_time", "load_capacity", "price", "description", "specifications"];
                const facts = allowed.flatMap(key => {
                  const value = product[key];
                  if (value == null || value === "" || typeof value === "object") return [];
                  return [key.replace(/_/g, " ") + ": " + String(value).slice(0, 180)];
                });
                if (facts.length) productContext += "Verified product record facts: " + facts.join("; ") + ". ";
              }
            }
          }
        }
      }
    }

    const imageUrl = text(asset.public_url, 1000);
    let parsedUrl: URL;
    try { parsedUrl = new URL(imageUrl); } catch { throw new Error("图片公开地址无效。"); }
    if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "img.almcp.com") {
      throw new Error("为保护服务器安全，AI 仅处理 YOUJIU 图片存储域名中的图片。");
    }
    const imageResponse = await fetch(parsedUrl, { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!imageResponse.ok) throw new Error("无法读取图片文件：" + imageResponse.status);
    const mime = (imageResponse.headers.get("content-type") || String(asset.mime_type || "image/webp")).split(";")[0];
    if (!mime.startsWith("image/")) throw new Error("文件不是可识别的图片格式。");
    const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
    if (!imageBuffer.length || imageBuffer.length > 8 * 1024 * 1024) throw new Error("图片文件为空或超过 AI 分析限制（8 MB）。");

    const model = (process.env.GEMINI_TRANSLATION_MODEL || "gemini-2.5-flash").trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error("GEMINI_TRANSLATION_MODEL 配置格式无效。");
    const language = text(body.language, 30) || "English";
    const market = text(body.market, 100) || "global B2B";
    const extra = text(body.extra_context, 500);
    const prompt = [
      "You are a senior international B2B e-mobility SEO and Generative Engine Optimization (GEO) specialist.",
      "Analyze the attached product image and create accurate image metadata for a global electric motorcycle/e-mobility export website.",
      "Output language: " + language + ". Target market: " + market + ".",
      "Image filename: " + text(asset.original_name, 200) + ". Collection: " + text(asset.collection, 50) + ". Image role: " + text(asset.image_role, 50) + ". Dimensions: " + String(asset.width || "unknown") + " x " + String(asset.height || "unknown") + ".",
      productContext,
      extra ? "Additional user context: " + extra : "",
      "Rules: describe only visible facts; use product database facts only when supplied above; never invent motor power, top speed, range, battery chemistry, tire size, certifications, price, or country of origin. If a spec is not confirmed, omit it.",
      "SEO: write a concise descriptive title, useful natural ALT text, a short human caption, and a factual description. Avoid keyword stuffing and repetitive phrasing.",
      "GEO: make the description entity-clear and independently understandable to AI answer engines: identify the visible product/type, view or component, relevant verified differentiators, and relevant B2B/OEM/ODM context only where justified. Do not claim the company manufactures something unless supplied facts support it.",
      "Keywords: return 4 to 12 distinct, relevant search phrases, no hashtags, prioritize product entity + category + visible feature + buyer intent; no fabricated specs.",
      "Return ONLY valid JSON with exactly these keys: image_title (string, max 160 chars), alt_text (string, max 500 chars), caption (string, max 300 chars), description (string, max 1000 chars), seo_keywords (array of 4-12 strings), is_decorative (boolean). Product photos are not decorative."
    ].filter(Boolean).join("\n");

    const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(apiKey);
    const aiResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [
          { text: prompt },
          { inline_data: { mime_type: mime, data: imageBuffer.toString("base64") } }
        ] }],
        generationConfig: { temperature: 0.35, responseMimeType: "application/json" }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(35000)
    });
    const aiPayload = await aiResponse.json() as { error?: { message?: string }; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    if (!aiResponse.ok) throw new Error("Gemini 图片分析失败：" + text(aiPayload.error?.message, 300));
    const raw = aiPayload.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "";
    if (!raw) throw new Error("AI 未返回可用文案，请稍后重试。");
    const generated = parseJson(raw);
    const keywords = Array.isArray(generated.seo_keywords)
      ? [...new Set(generated.seo_keywords.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean))].slice(0, 12)
      : [];
    const result = {
      image_title: text(generated.image_title, 160),
      alt_text: text(generated.alt_text, 500),
      caption: text(generated.caption, 300),
      description: text(generated.description, 1000),
      seo_keywords: keywords,
      is_decorative: generated.is_decorative === true
    };
    if (!result.image_title || !result.alt_text || !result.description) throw new Error("AI 生成的关键字段不完整，请重新生成。");
    return NextResponse.json({ generated: result, model, source: "image+verified-product-data", review_required: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI image SEO generation failed." }, { status: 500 });
  }
}
