import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import sharp from "sharp";

export const runtime = "nodejs";
export const maxDuration = 300;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const MAX_IMAGE_BYTES = 200 * 1024;
const AI_PROVIDER = (process.env.BLOG_AI_PROVIDER || "cloudflare").toLowerCase();
const TEXT_MODEL = process.env.BLOG_TEXT_MODEL || (AI_PROVIDER === "cloudflare" ? "@cf/zai-org/glm-4.7-flash" : "gpt-6.3-astra");
const IMAGE_MODEL = process.env.BLOG_IMAGE_MODEL || (AI_PROVIDER === "cloudflare" ? "@cf/black-forest-labs/flux-1-schnell" : "gpt-image-2.5-flare");

type Article = {
  title: string; slug: string; excerpt: string; content: string;
  seo_title: string; seo_description: string; category: string;
  tags: string[]; image_prompt: string; image_alt: string;
  image_title: string; image_caption: string; image_description: string;
  seo_keywords: string[];
};

const sha256 = (v: Buffer | string) => createHash("sha256").update(v).digest("hex");
const hmac = (k: Buffer | string, v: string) => createHmac("sha256", k).update(v).digest();
const hex = (v: Buffer) => v.toString("hex");

function matchesSecret(provided: string, expected: string) {
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
function signingKey(secret: string, date: string) {
  return hmac(hmac(hmac(hmac("AWS4" + secret, date), "auto"), "s3"), "aws4_request");
}
function signedHeaders(method: string, url: URL, body: Buffer, type: string, access: string, secret: string) {
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8), hash = sha256(body);
  const canonicalHeaders = "content-type:" + type + "\n" + "host:" + url.host + "\n" +
    "x-amz-content-sha256:" + hash + "\n" + "x-amz-date:" + amzDate + "\n";
  const signed = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonical = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, signed, hash].join("\n");
  const scope = date + "/auto/s3/aws4_request";
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(Buffer.from(canonical))].join("\n");
  return {
    Authorization: "AWS4-HMAC-SHA256 Credential=" + access + "/" + scope + ", SignedHeaders=" + signed + ", Signature=" + hex(hmac(signingKey(secret, date), stringToSign)),
    "Content-Type": type, "x-amz-content-sha256": hash, "x-amz-date": amzDate
  };
}
async function r2(method: "PUT" | "DELETE", key: string, body: Buffer, type: string) {
  const account = process.env.R2_ACCOUNT_ID, bucket = process.env.R2_BUCKET_NAME || "youjiu-media";
  const access = process.env.R2_ACCESS_KEY_ID, secret = process.env.R2_SECRET_ACCESS_KEY;
  if (!account || !access || !secret) throw new Error("R2 credentials are not configured.");
  const endpoint = (process.env.R2_ENDPOINT || "https://" + account + ".r2.cloudflarestorage.com").replace(/\/$/, "");
  const url = new URL(endpoint + "/" + bucket + "/" + key.split("/").map(encodeURIComponent).join("/"));
  return fetch(url, { method, headers: signedHeaders(method, url, body, type, access, secret), ...(method === "PUT" ? { body } : {}), cache: "no-store" });
}
async function db(path: string, init: RequestInit = {}) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init, headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, "Content-Type": "application/json", ...(init.headers || {}) }, cache: "no-store"
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Supabase request failed (" + response.status + "): " + body.slice(0, 500));
  return body ? JSON.parse(body) : null;
}
async function providerText(prompt: string, useSearch = false, maxOutputTokens = 6000) {
  if (AI_PROVIDER === "cloudflare") {
    if (useSearch) throw new Error("Cloudflare Workers AI text generation does not provide live web search in this workflow.");
    const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_AI_TOKEN;
    if (!account || !token) throw new Error("Cloudflare Workers AI credentials are not configured.");
    const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/ai/v1/chat/completions", {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: TEXT_MODEL,
        messages: [{ role: "user", content: prompt }],
        max_completion_tokens: maxOutputTokens,
        temperature: 0.35,
        response_format: { type: "json_object" },
        // GLM-4.7-Flash defaults to reasoning mode; disable it for direct
        // editorial output so the completion budget is spent on usable text.
        chat_template_kwargs: { enable_thinking: false, clear_thinking: true }
      }),
      cache: "no-store", signal: AbortSignal.timeout(60000)
    });
    const data = await response.json() as {
      success?: boolean; errors?: Array<{ message?: string }>; error?: { message?: string };
      model?: string; usage?: { completion_tokens?: number };
      choices?: Array<{ finish_reason?: string; message?: { content?: string | Array<{ type?: string; text?: string }>; reasoning_content?: string; reasoning?: string } }>;
    };
    if (!response.ok || data.success === false) {
      const detail = data.errors?.map(x => x.message).filter(Boolean).join("; ") || data.error?.message;
      throw new Error(detail || "Cloudflare Workers AI text request failed (HTTP " + response.status + ").");
    }
    const rawContent = data.choices?.[0]?.message?.content;
    const text = (typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map(part => typeof part === "string" ? part : part?.text || "").join("")
        : "").trim();
    if (!text) {
      const choice = data.choices?.[0];
      const message = choice?.message;
      const diagnostics = [
        "model=" + (data.model || TEXT_MODEL),
        "choices=" + (data.choices?.length || 0),
        "finish_reason=" + (choice?.finish_reason || "missing"),
        "completion_tokens=" + (data.usage?.completion_tokens ?? "missing"),
        "reasoning_present=" + Boolean(message?.reasoning_content || message?.reasoning),
        "message_fields=" + Object.keys(message || {}).join(",")
      ].join("; ");
      throw new Error("Cloudflare Workers AI returned an empty text response (" + diagnostics + ").");
    }
    return { text, sources: [] as Array<{ title: string; url: string }> };
  }
  if (AI_PROVIDER === "openai") {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error("BLOG_AI_PROVIDER=openai but OPENAI_API_KEY is not configured.");
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: TEXT_MODEL, input: prompt, max_output_tokens: maxOutputTokens,
        ...(useSearch ? { reasoning: { effort: "low" }, tools: [{ type: "web_search", search_context_size: "high" }], tool_choice: "required", include: ["web_search_call.action.sources"] } : {}) }),
      cache: "no-store", signal: AbortSignal.timeout(75000)
    });
    const data = await response.json() as { error?: { message?: string }; output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }>; action?: { sources?: Array<{ url?: string; title?: string }> } }> };
    if (!response.ok) throw new Error(data.error?.message || "OpenAI Responses API request failed.");
    const output = data.output || [];
    const text = output.filter(item => item.type === "message").flatMap(item => item.content || []).filter(part => part.type === "output_text").map(part => part.text || "").join("\n").trim();
    if (!text) throw new Error("OpenAI returned an empty text response.");
    const sources = new Map<string, { title: string; url: string }>();
    for (const item of output) {
      for (const source of item.action?.sources || []) if (source.url) sources.set(source.url, { title: source.title || source.url, url: source.url });
      for (const part of item.content || []) for (const annotation of part.annotations || []) if (annotation.type === "url_citation" && annotation.url) sources.set(annotation.url, { title: annotation.title || annotation.url, url: annotation.url });
    }
    return { text, sources: Array.from(sources.values()) };
  }
  throw new Error("Unsupported BLOG_AI_PROVIDER. Use cloudflare or openai. No provider fallback is performed.");
}
function wordCount(text: string) { return (text.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length; }
function normalizeSeoTitle(value: string) {
  return value.trim()
    .replace(/(?:\s*[|–—-]\s*YOUJIU\s*)+$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}
function readabilityMetrics(markdown: string) {
  const prose = markdown.split("\n")
    .filter(line => {
      const value = line.trim();
      return value && !/^#{1,6}\s/.test(value) && !/^[-*]\s/.test(value) &&
        !/^\d+[.)]\s/.test(value) && !/^\|/.test(value) && !/^>/.test(value);
    })
    .join(" ");
  const sentences = prose.split(/[.!?]+(?:\s|$)/).map(x => x.trim()).filter(Boolean);
  const sentenceLengths = sentences.map(sentence => wordCount(sentence));
  const averageSentenceWords = sentenceLengths.length
    ? sentenceLengths.reduce((sum, count) => sum + count, 0) / sentenceLengths.length : 0;
  const paragraphs = markdown.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
    .filter(p => !/^#{1,6}\s/.test(p) && !/^[-*]\s/m.test(p) && !/^\|/.test(p));
  const longParagraphs = paragraphs.filter(p => wordCount(p) > 100).length;
  return {
    averageSentenceWords,
    longestSentenceWords: Math.max(0, ...sentenceLengths),
    longParagraphs
  };
}
function parseArticle(raw: string): Article {
  let cleaned = raw.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("AI article output did not contain a JSON object.");
  }
  const value = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Article;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("AI article output is not a JSON object.");
  const required: Array<keyof Article> = ["title","slug","excerpt","content","seo_title","seo_description","category","tags","image_prompt","image_alt","image_title","image_caption","image_description","seo_keywords"];
  for (const field of required) if (value[field] === undefined || value[field] === null) throw new Error("AI article missing field: " + field);
  value.slug = String(value.slug).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
  const validationIssues: string[] = [];
  const title = typeof value.title === "string" ? value.title.trim() : "";
  const excerpt = typeof value.excerpt === "string" ? value.excerpt.trim() : "";
  const content = typeof value.content === "string" ? value.content : "";
  const seoTitle = normalizeSeoTitle(typeof value.seo_title === "string" ? value.seo_title : "");
  value.seo_title = seoTitle;
  const seoDescription = typeof value.seo_description === "string" ? value.seo_description.trim() : "";
  const imageAlt = typeof value.image_alt === "string" ? value.image_alt.trim() : "";
  const h2Count = content.split("\n").filter((line) => line.trim().startsWith("## ")).length;
  const contentWords = wordCount(content);
  const readability = readabilityMetrics(content);
  if (title.length < 12) validationIssues.push("title_length");
  if (!value.slug) validationIssues.push("slug_empty");
  if (excerpt.length < 70) validationIssues.push("excerpt_length=" + excerpt.length);
  if (contentWords < 250) validationIssues.push("content_words=" + contentWords);
  if (h2Count < 3) validationIssues.push("h2_count=" + h2Count);
  if (readability.averageSentenceWords > 25) validationIssues.push("average_sentence_words=" + readability.averageSentenceWords.toFixed(1));
  if (readability.longestSentenceWords > 38) validationIssues.push("longest_sentence_words=" + readability.longestSentenceWords);
  if (readability.longParagraphs > 0) validationIssues.push("paragraph_over_100_words=" + readability.longParagraphs);
  if (seoTitle.length < 10 || seoTitle.length > 70) validationIssues.push("seo_title_length=" + seoTitle.length);
  if (seoDescription.length < 70 || seoDescription.length > 170) validationIssues.push("seo_description_length=" + seoDescription.length);
  if (!imageAlt) validationIssues.push("image_alt_empty");
  if (!Array.isArray(value.tags)) validationIssues.push("tags_not_array");
  else if (value.tags.length > 12) validationIssues.push("tags_count=" + value.tags.length);
  if (!Array.isArray(value.seo_keywords)) validationIssues.push("seo_keywords_not_array");
  else if (value.seo_keywords.length > 12) validationIssues.push("seo_keywords_count=" + value.seo_keywords.length);
  if (validationIssues.length) {
    throw new Error("Generated article failed YOUJIU content/SEO validation: " + validationIssues.join(", ") + ".");
  }
  return value;
}
async function generateCover(prompt: string) {
  if (AI_PROVIDER === "cloudflare") {
    const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_AI_TOKEN;
    if (!account || !token) throw new Error("Cloudflare Workers AI credentials are not configured.");
    const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/ai/run/" + IMAGE_MODEL, {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: prompt.slice(0, 2048), steps: 4 }), cache: "no-store", signal: AbortSignal.timeout(90000)
    });
    const data = await response.json() as { success?: boolean; errors?: Array<{ message?: string }>; result?: { image?: string } };
    if (!response.ok || data.success === false) {
      const detail = data.errors?.map(x => x.message).filter(Boolean).join("; ");
      throw new Error(detail || "Cloudflare Workers AI image request failed (HTTP " + response.status + ").");
    }
    const encoded = data.result?.image;
    if (!encoded) throw new Error("Cloudflare image model returned no image bytes.");
    const sourceImage = Buffer.from(encoded, "base64");
    if (sourceImage.length < 16 || sourceImage[0] !== 0xff || sourceImage[1] !== 0xd8 || sourceImage[2] !== 0xff) {
      throw new Error("Cloudflare image model did not return a valid JPEG image.");
    }
    // Normalize Cloudflare's large JPEG output to an optimized WebP asset before
    // enforcing the existing 200 KB CRM/R2 content-image limit.
    const variants = [
      { width: 1024, quality: 72 },
      { width: 896, quality: 66 },
      { width: 768, quality: 60 },
      { width: 640, quality: 54 },
      { width: 512, quality: 48 }
    ];
    let lastSize = 0;
    for (const variant of variants) {
      const optimized = await sharp(sourceImage, { failOn: "error" })
        .rotate()
        .resize({ width: variant.width, height: Math.round(variant.width * 9 / 16), withoutEnlargement: true, fit: "cover", position: "attention" })
        .webp({ quality: variant.quality, effort: 5, smartSubsample: true })
        .toBuffer();
      lastSize = optimized.length;
      if (optimized.length <= MAX_IMAGE_BYTES) {
        return { bytes: optimized, mimeType: "image/webp", extension: "webp" };
      }
    }
    throw new Error("Optimized Cloudflare WebP remains above the YOUJIU 200 KB content-image limit (" + lastSize + " bytes). No oversized asset was uploaded.");
  }
  if (AI_PROVIDER === "openai") {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error("BLOG_AI_PROVIDER=openai but OPENAI_API_KEY is not configured.");
    const variants = [{ size: "1536x1024", compression: 35 }, { size: "1024x1024", compression: 10 }];
    let lastSize = 0;
    for (const variant of variants) {
      const response = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ model: IMAGE_MODEL, prompt, size: variant.size, quality: "medium", output_format: "webp", output_compression: variant.compression, n: 1 }),
        cache: "no-store", signal: AbortSignal.timeout(90000)
      });
      const data = await response.json() as { error?: { message?: string }; data?: Array<{ b64_json?: string }> };
      if (!response.ok) throw new Error(data.error?.message || "OpenAI image generation failed.");
      const encoded = data.data?.[0]?.b64_json;
      if (!encoded) throw new Error("Image generation returned no image bytes.");
      const image = Buffer.from(encoded, "base64"); lastSize = image.length;
      if (image.length < 16 || image.toString("ascii", 8, 12) !== "WEBP") throw new Error("Generated cover is not a valid WebP image.");
      if (image.length <= MAX_IMAGE_BYTES) return { bytes: image, mimeType: "image/webp", extension: "webp" };
    }
    throw new Error("Generated WebP remains above the 200 KB content-image limit after compression (" + lastSize + " bytes).");
  }
  throw new Error("Unsupported BLOG_AI_PROVIDER. Use cloudflare or openai. No provider fallback is performed.");
}

export async function POST(request: NextRequest) {
  const expected = process.env.BLOG_GENERATION_SECRET;
  const authorization = request.headers.get("authorization") || "";
  const supplied = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!expected || !matchesSecret(supplied, expected)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const providerReady = AI_PROVIDER === "cloudflare" ? Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN)
    : AI_PROVIDER === "openai" ? Boolean(process.env.OPENAI_API_KEY) : false;
  if (!SUPABASE_URL || !SERVICE_KEY || !providerReady) return NextResponse.json({ error: "Blog AI generation environment is incomplete for provider: " + AI_PROVIDER }, { status: 503 });

  let objectKey = "", mediaId = "";
  try {
    const recent = await db("blog_posts?select=title,slug&order=created_at.desc&limit=12") as Array<{ title: string; slug: string }>;
    const recentTitles = recent.map(x => x.title + " [" + x.slug + "]").join("\n");
    const research = AI_PROVIDER === "openai"
      ? await providerText("Research current, verifiable developments relevant to YOUJIU's B2B export audience: electric motorcycles, electric scooters, e-motorcycle CKD/SKD assembly, BLDC motors, batteries, motorcycle shock absorbers, and import/compliance opportunities in Africa, Pakistan and selected export markets. Focus on developments from the last 90 days where possible. Return concise factual findings, dates, numeric evidence only when sourced, and source titles plus URLs. Avoid speculation. Recent published article titles to avoid duplicating: " + recentTitles, true)
      : {
          text: "Evergreen editorial brief: explain practical B2B sourcing, engineering, quality-control, importer qualification and after-sales considerations for electric motorcycles, electric scooters, CKD/SKD assembly, BLDC motors, batteries and motorcycle shock absorbers. Do not claim live market figures, current legal requirements, tariffs, dates or certification status. Clearly identify items buyers must verify with current official authorities and suppliers.",
          sources: [] as Array<{ title: string; url: string }>
        };
    if (AI_PROVIDER === "cloudflare") research.sources = [
      { title: "UN Comtrade international trade database", url: "https://comtradeplus.un.org/" },
      { title: "International Trade Centre Market Access Map", url: "https://www.macmap.org/" },
      { title: "UNEP Electric Mobility", url: "https://www.unep.org/explore-topics/transport/what-we-do/electric-mobility" },
      { title: "International Energy Agency Global EV Outlook", url: "https://www.iea.org/reports/global-ev-outlook-2025" }
    ];
    const draftingPrompt =       "You are YOUJIU's senior B2B export editor. Based on the research below, create one original, commercially useful English Blog article for overseas electric mobility importers, assemblers, distributors and OEM buyers. Prioritize concrete sourcing, technical, regulatory or market decision value. Do not invent statistics, laws, dates, certifications or quotations. If a point cannot be verified, qualify it or omit it. Use only the supplied sources for current factual claims.\n\nResearch notes:\n" + research.text.slice(0, 18000) +
      "\n\nSource list:\n" + JSON.stringify(research.sources.slice(0, 12)) +
      "\n\nRecently published titles to avoid:\n" + recentTitles +
      "\n\nReturn ONLY valid JSON with these exact keys: title, slug, excerpt, content, seo_title, seo_description, category, tags, image_prompt, image_alt, image_title, image_caption, image_description, seo_keywords. content must be Markdown with 450-600 English words and at least FOUR H2 headings. Every H2 heading MUST begin on its own line with the Markdown H2 marker (two hash characters followed by a space) followed by a descriptive heading; use actual newline characters between all Markdown blocks. Do not replace H2 headings with bold text. Include useful practical detail and a final Sources section. Write for international B2B buyers whose first language may not be English. Keep most sentences between 12 and 22 words; never exceed 38 words per sentence. Use short paragraphs of 2-3 sentences and keep each prose paragraph under 100 words. Prefer plain English over jargon; explain a technical term briefly the first time it appears. Use numbered steps, bullet lists, and a concise checklist/table where useful. Avoid long introductions, repeated ideas, filler, and complex clauses. Keep title, excerpt, content, SEO fields and image metadata as strings; tags and seo_keywords must be arrays of strings. excerpt must be at least 90 characters. seo_title must be 35-60 characters and must not contain YOUJIU or a brand suffix. seo_description must be 90-160 characters inclusive. image_alt must be plain descriptive alt text of 80-125 characters, with no Markdown, links, URLs, or keyword stuffing. Put source links only in the article's Sources section. tags and seo_keywords arrays must each contain no more than 12 strings. image_prompt must request a premium realistic editorial photograph for an international electric-mobility B2B publication, no logos, no text, landscape composition. Ensure the topic and slug are not duplicates."
;
    const draftingStartedAt = Date.now();
    let drafting: Awaited<ReturnType<typeof providerText>>;
    try {
      drafting = await providerText(draftingPrompt, false, 4500);
    } catch (draftError) {
      const message = draftError instanceof Error ? draftError.message : String(draftError);
      const retryable = AI_PROVIDER === "cloudflare" && /timeout|aborted|fetch failed|HTTP (429|5\\d\\d)|empty text response/i.test(message);
      if (!retryable) throw draftError;
      console.warn("[blog-generation] retrying_transient_text_error", JSON.stringify({ error: message }));
      drafting = await providerText(draftingPrompt, false, 4500);
    }
    console.info("[blog-generation] article_text_ready", JSON.stringify({ duration_ms: Date.now() - draftingStartedAt, provider: AI_PROVIDER }));
    let article: Article;
    try {
      article = parseArticle(drafting.text);
    } catch (firstError) {
      const reason = firstError instanceof Error ? firstError.message : "Article validation failed.";
      // One bounded repair pass: ask the configured provider to correct structure and
      // SEO limits. This does not switch providers or bypass parseArticle validation.
      const repaired = await providerText(
        "You are correcting a YOUJIU B2B article draft that failed strict validation. " +
        "Return ONLY one valid JSON object with the exact required keys and no Markdown code fence. " +
        "Keep the original topic, factual meaning and useful detail. " +
        "CRITICAL FORMAT: content must contain at least FOUR Markdown H2 headings. " +
        "Each H2 must start at the beginning of its own line with exactly two hash characters and a space: ## Heading. " +
        "Use actual newline characters between headings and paragraphs. Do not use bold text as a substitute for headings. " +
        "SEO DESCRIPTION must be 90-160 characters inclusive. EXCERPT must be at least 90 characters. " +
        "Write 450-600 English words, short paragraphs, and preserve all required metadata fields. " +
        "Do not invent facts, numbers, laws, dates, certifications or sources. " +
        "Original validation error: " + reason + "\\n\\nOriginal JSON draft:\\n" + drafting.text.slice(0, 22000),
        false,
        5000
      );
      article = parseArticle(repaired.text);
    }
    const duplicate = await db("blog_posts?select=id&slug=eq." + encodeURIComponent(article.slug) + "&limit=1") as Array<{ id: string }>;
    if (duplicate.length) throw new Error("Generated slug already exists; duplicate article rejected.");

    let publicUrl = "";
    let imageBytes = 0;
    let imageStatus: "generated" | "pending" = "pending";
    let imageError: string | null = null;
    const date = new Date().toISOString().slice(0, 10);
    try {
      const generated = await generateCover(article.image_prompt);
      const image = generated.bytes;
      objectKey = "content/blog/" + date + "/" + randomUUID() + "." + generated.extension;
      const uploaded = await r2("PUT", objectKey, image, generated.mimeType);
      if (!uploaded.ok) throw new Error("R2 upload failed (" + uploaded.status + "): " + (await uploaded.text()).slice(0, 300));
      publicUrl = (process.env.R2_PUBLIC_URL || "https://img.almcp.com").replace(/\/$/, "") + "/" + objectKey;
      const check = await fetch(publicUrl, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!check.ok) throw new Error("R2 public image verification failed (" + check.status + ").");

      const media = await db("crm_media_assets?select=id", {
        method: "POST", headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          object_key: objectKey, public_url: publicUrl, original_name: article.slug + "." + generated.extension,
          mime_type: generated.mimeType, file_size: image.length, collection: "content", source: "ai-generated",
          uploaded_by: null, status: "active", tags: article.tags, alt_text: article.image_alt,
          image_title: article.image_title, caption: article.image_caption, description: article.image_description,
          seo_keywords: article.seo_keywords, image_role: "blog-cover", optimization_status: "optimized"
        })
      }) as Array<{ id: string }>;
      mediaId = media?.[0]?.id || "";
      if (!mediaId) throw new Error("R2 image uploaded but CRM media registration returned no ID.");
      imageBytes = image.length;
      imageStatus = "generated";
    } catch (coverError) {
      imageError = coverError instanceof Error ? coverError.message : "Cover image generation failed.";
      console.warn("[blog-generation] cover_image_failed", JSON.stringify({ error: imageError }));
      if (mediaId) {
        await db("crm_media_assets?id=eq." + encodeURIComponent(mediaId), { method: "DELETE" }).catch(() => null);
        mediaId = "";
      }
      if (objectKey) {
        await r2("DELETE", objectKey, Buffer.alloc(0), "application/octet-stream").catch(() => null);
        objectKey = "";
      }
      publicUrl = "";
    }

    const postId = "blog-" + date.replace(/-/g, "") + "-" + randomUUID().slice(0, 8);
    const saved = await db("blog_posts?select=id,slug,title,status,cover_image", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        id: postId, slug: article.slug, title: article.title, excerpt: article.excerpt, content: article.content,
        image: publicUrl || null, cover_image: publicUrl || null, author: "YOUJIU Editorial Team", date,
        category: article.category, tags: article.tags, status: "draft", featured: false,
        seo_title: article.seo_title, seo_description: article.seo_description
      })
    }) as Array<{ id: string; slug: string; title: string; status: string; cover_image: string }>;
    if (!saved?.[0]) throw new Error("Blog draft insert returned no record.");
    console.info("[blog-generation] completed", JSON.stringify({ article_id: saved[0].id, image_status: imageStatus, image_bytes: imageBytes, research_sources: research.sources.length }));
    return NextResponse.json({ ok: true, status: "draft", article: saved[0], media_id: mediaId || null, image_bytes: imageBytes, image_status: imageStatus, image_error: imageError, research_sources: research.sources.length, ai_provider: AI_PROVIDER, research_mode: AI_PROVIDER === "openai" ? "live_web_search" : "evergreen_model_knowledge_with_official_reference_links" }, { status: 201 });
  } catch (error) {
    if (mediaId) await db("crm_media_assets?id=eq." + encodeURIComponent(mediaId), { method: "DELETE" }).catch(() => null);
    if (objectKey) await r2("DELETE", objectKey, Buffer.alloc(0), "application/octet-stream").catch(() => null);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Blog generation failed." }, { status: 500 });
  }
}
