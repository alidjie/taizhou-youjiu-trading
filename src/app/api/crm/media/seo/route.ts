import { NextRequest, NextResponse } from "next/server";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";

type SeoBody = {
  asset_id?: string;
  image_title?: string;
  alt_text?: string;
  caption?: string;
  description?: string;
  seo_keywords?: string[];
  is_decorative?: boolean;
  focal_point_x?: number | null;
  focal_point_y?: number | null;
  seo_review_status?: "needs_review" | "optimized" | "not_applicable";
};

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

async function authorize(token: string) {
  const headers = { apikey: KEY, Authorization: "Bearer " + token };
  const userResponse = await fetch(URL + "/auth/v1/user", { headers, cache: "no-store" });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as { id?: string };
  if (!user.id) return null;
  const profileResponse = await fetch(
    URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1",
    { headers, cache: "no-store" }
  );
  if (!profileResponse.ok) return null;
  const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
  const profile = profiles[0];
  return profile?.is_active && (profile.role === "admin" || profile.role === "sales")
    ? { id: user.id, headers } : null;
}

export async function PATCH(request: NextRequest) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "").trim();
    if (!token) return NextResponse.json({ error: "Login required." }, { status: 401 });
    const actor = await authorize(token);
    if (!actor) return NextResponse.json({ error: "Image SEO access denied." }, { status: 403 });

    const body = await request.json() as SeoBody;
    const assetId = text(body.asset_id, 80);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
      return NextResponse.json({ error: "Valid asset_id required." }, { status: 400 });
    }
    const decorative = body.is_decorative === true;
    const alt = text(body.alt_text, 500);
    if (!decorative && !alt) {
      return NextResponse.json({ error: "非装饰图片必须填写 ALT 替代文本。" }, { status: 400 });
    }
    if (decorative && alt) {
      return NextResponse.json({ error: "装饰图片的 ALT 应留空。" }, { status: 400 });
    }
    const keywords = Array.isArray(body.seo_keywords)
      ? [...new Set(body.seo_keywords.filter((x): x is string => typeof x === "string").map(x => x.trim()).filter(Boolean))].slice(0, 12)
      : [];
    const coordinate = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
    if (body.focal_point_x != null && coordinate(body.focal_point_x) === null ||
        body.focal_point_y != null && coordinate(body.focal_point_y) === null) {
      return NextResponse.json({ error: "焦点坐标必须在 0 到 100 之间。" }, { status: 400 });
    }
    const status = body.seo_review_status === "optimized" || body.seo_review_status === "not_applicable"
      ? body.seo_review_status : "needs_review";
    const patch = {
      image_title: text(body.image_title, 160) || null,
      alt_text: decorative ? null : alt,
      caption: text(body.caption, 300) || null,
      description: text(body.description, 1000) || null,
      seo_keywords: keywords,
      is_decorative: decorative,
      focal_point_x: coordinate(body.focal_point_x),
      focal_point_y: coordinate(body.focal_point_y),
      seo_review_status: status,
      seo_reviewed_at: status === "optimized" || status === "not_applicable" ? new Date().toISOString() : null,
      seo_reviewed_by: status === "optimized" || status === "not_applicable" ? actor.id : null,
      updated_at: new Date().toISOString()
    };
    const response = await fetch(
      URL + "/rest/v1/crm_media_assets?id=eq." + encodeURIComponent(assetId) + "&select=id,image_title,alt_text,caption,description,seo_keywords,is_decorative,focal_point_x,focal_point_y,seo_review_status,seo_reviewed_at,seo_reviewed_by,updated_at",
      {
        method: "PATCH",
        headers: { ...actor.headers, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(patch),
        cache: "no-store"
      }
    );
    if (!response.ok) {
      const detail = await response.text();
      return NextResponse.json({ error: "图片 SEO 保存失败。", detail: detail.slice(0, 500) }, { status: 500 });
    }
    const rows = await response.json() as unknown[];
    if (!rows.length) return NextResponse.json({ error: "图片不存在或无权修改。" }, { status: 404 });
    return NextResponse.json({ asset: rows[0] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Image SEO update failed." }, { status: 500 });
  }
}
