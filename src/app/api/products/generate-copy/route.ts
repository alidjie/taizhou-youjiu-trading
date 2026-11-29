import { NextRequest, NextResponse } from "next/server";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const MODEL = "gemini-3.5-flash-lite";

export async function POST(request: NextRequest) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return NextResponse.json({ error: "Missing CMS login token." }, { status: 401 });
    const adminResponse = await fetch(`${SUPABASE_URL}/rest/v1/cms_admins?select=user_id&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, cache: "no-store"
    });
    if (!adminResponse.ok) return NextResponse.json({ error: "Unable to verify CMS admin access." }, { status: 403 });
    const admins = await adminResponse.json() as Array<{user_id:string}>;
    if (!admins.length) return NextResponse.json({ error: "CMS admin access required." }, { status: 403 });
    const body = await request.json() as { product?: Record<string, unknown> };
    if (!body.product || typeof body.product !== "object") return NextResponse.json({ error: "Product data required." }, { status: 400 });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GEMINI_API_KEY is not configured." }, { status: 503 });
    const prompt = `Write accurate English B2B product page copy for YOUJIU electric mobility products. Use ONLY the supplied facts; do not invent specifications, performance, certifications, warranties, ranges, battery chemistry, or claims. Avoid competitor brands. Output JSON keys: short_description (1-2 sentences), description (3 concise paragraphs, OEM/ODM customization only if reasonable and framed as capability not confirmed feature), features (array of 4-6 grounded bullet points; if insufficient facts, use neutral procurement/production options and label them as configurable rather than confirmed), seo_title (max 60 characters), seo_description (max 155 characters). Do not include Markdown or any extra text. Product data: ${JSON.stringify(body.product)}`;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.25 } }), cache: "no-store" });
    const result = await response.json() as { candidates?: Array<{content?:{parts?:Array<{text?:string}>}}>; error?:{message?:string} };
    if (!response.ok) return NextResponse.json({ error: result.error?.message || "Gemini generation failed." }, { status: 502 });
    const text = result.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("").trim();
    if (!text) return NextResponse.json({ error: "AI returned empty output." }, { status: 502 });
    const generated = JSON.parse(text) as Record<string, unknown>;
    if (typeof generated.short_description !== "string" || typeof generated.description !== "string" ||
        !Array.isArray(generated.features) || typeof generated.seo_title !== "string" || typeof generated.seo_description !== "string")
      return NextResponse.json({ error: "AI output does not match expected fields." }, { status: 502 });
    return NextResponse.json({ generated, model: MODEL });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Generation failed." }, { status: 500 });
  }
}
