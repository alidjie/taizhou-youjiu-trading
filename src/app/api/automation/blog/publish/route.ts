import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, timingSafeEqual, randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 60;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const MAX_IMAGE_BYTES = 200 * 1024;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

type Payload = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  seo_title: string;
  seo_description: string;
  category?: string;
  tags?: string[];
  image_title?: string;
  image_caption?: string;
  image_description?: string;
  seo_keywords?: string[];
  author?: string;
  image_base64: string;
  image_alt: string;
  publish?: boolean;
};

const sha256 = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");
const hmac = (key: Buffer | string, value: string) =>
  createHmac("sha256", key).update(value).digest();
const hex = (value: Buffer) => value.toString("hex");

function secureSecretMatch(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

function isWebP(buffer: Buffer) {
  return buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
}

function wordCount(value: string) {
  return (value.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;
}

function validate(payload: Payload): string[] {
  const errors: string[] = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return ["request body must be a JSON object"];
  if (typeof payload.title !== "string" || payload.title.trim().length < 12) errors.push("title must be at least 12 characters");
  if (typeof payload.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(payload.slug)) errors.push("slug format is invalid");
  if (typeof payload.excerpt !== "string" || payload.excerpt.trim().length < 70) errors.push("excerpt must be at least 70 characters");
  const content = typeof payload.content === "string" ? payload.content : "";
  if (wordCount(content) < 250) errors.push("content must contain at least 250 English words");
  if ((content.match(/^##\s+.+$/gm) || []).length < 2) errors.push("content must contain at least two H2 headings");
  if (typeof payload.seo_title !== "string" || payload.seo_title.trim().length < 10 || payload.seo_title.trim().length > 70) errors.push("seo_title must be 10-70 characters");
  if (typeof payload.seo_description !== "string" || payload.seo_description.trim().length < 70 || payload.seo_description.trim().length > 170) errors.push("seo_description must be 70-170 characters");
  if (typeof payload.image_alt !== "string" || !payload.image_alt.trim()) errors.push("image_alt is required");
  if (payload.tags !== undefined && (!Array.isArray(payload.tags) || payload.tags.length > 12 || payload.tags.some(tag => typeof tag !== "string" || tag.length > 80))) errors.push("tags must be an array of at most 12 strings, each no longer than 80 characters");
  for (const [field, max] of [["image_title", 160], ["image_caption", 300], ["image_description", 1000]] as const) {
    const value = payload[field];
    if (value !== undefined && (typeof value !== "string" || value.length > max)) errors.push(field + " must be a string of at most " + max + " characters");
  }
  if (payload.seo_keywords !== undefined && (!Array.isArray(payload.seo_keywords) || payload.seo_keywords.length > 12 || payload.seo_keywords.some(keyword => typeof keyword !== "string" || keyword.length > 80))) errors.push("seo_keywords must be an array of at most 12 strings, each no longer than 80 characters");
  if (payload.category !== undefined && (typeof payload.category !== "string" || payload.category.length > 80)) errors.push("category must be a string of at most 80 characters");
  if (payload.author !== undefined && (typeof payload.author !== "string" || payload.author.length > 120)) errors.push("author must be a string of at most 120 characters");
  if (payload.publish !== undefined && typeof payload.publish !== "boolean") errors.push("publish must be a boolean");
  if (typeof payload.image_base64 !== "string" || payload.image_base64.length > 280000) errors.push("image_base64 is required and must fit the 200 KB image limit");
  return errors;
}
function signingKey(secret: string, date: string) {
  const dateKey = hmac("AWS4" + secret, date);
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  return hmac(serviceKey, "aws4_request");
}

function signedHeaders(method: string, url: URL, body: Buffer, contentType: string, accessKey: string, secretKey: string) {
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const canonicalHeaders = "content-type:" + contentType + "\n" +
    "host:" + url.host + "\n" +
    "x-amz-content-sha256:" + payloadHash + "\n" +
    "x-amz-date:" + amzDate + "\n";
  const signed = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, signed, payloadHash].join("\n");
  const scope = date + "/auto/s3/aws4_request";
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(Buffer.from(canonicalRequest))].join("\n");
  const signature = hex(hmac(signingKey(secretKey, date), stringToSign));
  return {
    Authorization: "AWS4-HMAC-SHA256 Credential=" + accessKey + "/" + scope + ", SignedHeaders=" + signed + ", Signature=" + signature,
    "Content-Type": contentType,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
}

async function r2Request(method: "PUT" | "DELETE", objectKey: string, body: Buffer, contentType: string) {
  const accountId = process.env.R2_ACCOUNT_ID;
  const bucket = process.env.R2_BUCKET_NAME || "youjiu-media";
  const accessKey = process.env.R2_ACCESS_KEY_ID;
  const secretKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !accessKey || !secretKey) throw new Error("R2 server credentials are not configured.");
  const endpoint = process.env.R2_ENDPOINT || "https://" + accountId + ".r2.cloudflarestorage.com";
  const url = new URL(endpoint.replace(/\/$/, "") + "/" + bucket + "/" + objectKey.split("/").map(encodeURIComponent).join("/"));
  return fetch(url, {
    method,
    headers: signedHeaders(method, url, body, contentType, accessKey, secretKey),
    ...(method === "PUT" ? { body } : {}),
    cache: "no-store",
  });
}

async function supabaseRest(path: string, init: RequestInit = {}) {
  return fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
}

export async function POST(request: NextRequest) {
  const secret = process.env.BLOG_AUTOMATION_SECRET;
  if (!secret || !SUPABASE_URL || !SERVICE_KEY) {
    return NextResponse.json({ error: "Blog automation endpoint is not configured." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization") || "";
  const provided = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!secureSecretMatch(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body exceeds 2 MB." }, { status: 413 });
  }

  let payload: Payload;
  try {
    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json({ error: "Request body is required." }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();
        return NextResponse.json({ error: "Request body exceeds 2 MB." }, { status: 413 });
      }
      chunks.push(value);
    }
    const rawBody = Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString("utf8");
    payload = JSON.parse(rawBody) as Payload;
  } catch {
    return NextResponse.json({ error: "Request must be valid JSON." }, { status: 400 });
  }
  const errors = validate(payload);
  if (errors.length) return NextResponse.json({ error: "Validation failed.", details: errors }, { status: 422 });

  let image: Buffer;
  try {
    const encoded = payload.image_base64.replace(/^data:image\/webp;base64,/i, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error("Invalid base64");
    image = Buffer.from(encoded, "base64");
  } catch {
    return NextResponse.json({ error: "image_base64 must contain a valid WebP image." }, { status: 400 });
  }
  if (image.length < 12 || image.length > MAX_IMAGE_BYTES || !isWebP(image)) {
    return NextResponse.json({ error: "Cover image must be a valid WebP file no larger than 200 KB." }, { status: 415 });
  }

  const existing = await supabaseRest("blog_posts?select=id,slug,status&slug=eq." + encodeURIComponent(payload.slug) + "&limit=1");
  if (!existing.ok) return NextResponse.json({ error: "Could not check existing Blog slug." }, { status: 502 });
  const existingRows = await existing.json() as Array<{ id: string; slug: string; status: string }>;
  if (existingRows.length) {
    return NextResponse.json({ error: "Slug already exists; refusing duplicate write.", existing: existingRows[0] }, { status: 409 });
  }

  const objectKey = "content/blog/" + new Date().toISOString().slice(0, 10) + "/" + randomUUID() + ".webp";
  let objectUploaded = false;
  let assetId: string | null = null;
  let blogId: string | null = null;
  let auditAttempted = false;
  try {
    const uploaded = await r2Request("PUT", objectKey, image, "image/webp");
    if (!uploaded.ok) throw new Error("R2 upload failed with HTTP " + uploaded.status + ": " + (await uploaded.text()).slice(0, 250));
    objectUploaded = true;

    const publicUrl = (process.env.R2_PUBLIC_URL || "https://img.almcp.com").replace(/\/$/, "") + "/" + objectKey;
    const imageCheck = await fetch(publicUrl, { method: "HEAD", cache: "no-store" });
    if (!imageCheck.ok) throw new Error("Uploaded image public URL failed verification (HTTP " + imageCheck.status + ").");

    const mediaResponse = await supabaseRest("crm_media_assets?select=id,object_key,public_url,alt_text,image_title,caption,description,seo_keywords,tags,file_size,collection,image_role,optimization_status,seo_review_status", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        object_key: objectKey,
        original_object_key: null,
        original_file_size: image.length,
        public_url: publicUrl,
        original_name: payload.slug + "-cover.webp",
        alt_text: payload.image_alt.trim().slice(0, 300),
        image_title: (payload.image_title || payload.title).trim().slice(0, 160),
        caption: (payload.image_caption || payload.excerpt).trim().slice(0, 300),
        description: (payload.image_description || payload.excerpt).trim().slice(0, 1000),
        seo_keywords: payload.seo_keywords || payload.tags || [],
        mime_type: "image/webp",
        file_size: image.length,
        collection: "content",
        source: "blog-automation",
        uploaded_by: null,
        status: "active",
        tags: payload.tags,
        image_role: "blog-cover",
        optimization_status: "optimized",
      }),
    });
    if (!mediaResponse.ok) throw new Error("Media asset registration failed: " + (await mediaResponse.text()).slice(0, 350));
    const mediaRows = await mediaResponse.json() as Array<{
      id: string;
      object_key: string;
      public_url: string;
      alt_text: string | null;
      image_title: string | null;
      caption: string | null;
      description: string | null;
      seo_keywords: string[];
      tags: string[];
      file_size: number;
      collection: string;
      image_role: string;
      optimization_status: string;
      seo_review_status: string;
    }>;
    const media = mediaRows[0];
    assetId = media?.id || null;
    if (
      !assetId ||
      media.object_key !== objectKey ||
      media.public_url !== publicUrl ||
      media.alt_text !== payload.image_alt.trim().slice(0, 300) ||
      media.image_title !== (payload.image_title || payload.title).trim().slice(0, 160) ||
      media.caption !== (payload.image_caption || payload.excerpt).trim().slice(0, 300) ||
      media.description !== (payload.image_description || payload.excerpt).trim().slice(0, 1000) ||
      JSON.stringify(media.seo_keywords) !== JSON.stringify(payload.seo_keywords || payload.tags || []) ||
      JSON.stringify(media.tags || []) !== JSON.stringify(payload.tags || []) ||
      media.file_size !== image.length ||
      media.collection !== "content" ||
      media.image_role !== "blog-cover" ||
      media.optimization_status !== "optimized" ||
      media.seo_review_status !== "needs_review"
    ) {
      throw new Error("Media asset write verification did not match the submitted metadata.");
    }

    const now = new Date().toISOString();
    const status = payload.publish === true ? "published" : "draft";
    const newBlogId = randomUUID();
    blogId = newBlogId;
    const blogResponse = await supabaseRest("blog_posts?select=id,slug,title,excerpt,content,status,published_at,image,cover_image,seo_title,seo_description", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        id: newBlogId,
        slug: payload.slug,
        title: payload.title.trim(),
        excerpt: payload.excerpt.trim(),
        content: payload.content,
        image: publicUrl,
        cover_image: publicUrl,
        author: (payload.author || "YOUJIU Editorial Team").slice(0, 120),
        date: now.slice(0, 10),
        category: (payload.category || "Industry Insights").slice(0, 80),
        tags: payload.tags,
        status,
        featured: false,
        published_at: status === "published" ? now : null,
        scheduled_publish_at: null,
        publish_attempts: 0,
        publish_last_error: null,
        seo_title: payload.seo_title.trim(),
        seo_description: payload.seo_description.trim(),
        updated_at: now,
      }),
    });
    if (!blogResponse.ok) throw new Error("Blog database write failed: " + (await blogResponse.text()).slice(0, 500));
    const rows = await blogResponse.json() as Array<{
      id: string;
      slug: string;
      title: string;
      excerpt: string;
      content: string;
      status: string;
      published_at: string | null;
      image: string;
      cover_image: string;
      seo_title: string;
      seo_description: string;
    }>;
    const post = rows[0];
    if (
      !post?.id ||
      post.slug !== payload.slug ||
      post.title !== payload.title.trim() ||
      post.excerpt !== payload.excerpt.trim() ||
      post.content !== payload.content ||
      post.status !== status ||
      post.image !== publicUrl ||
      post.cover_image !== publicUrl ||
      post.seo_title !== payload.seo_title.trim() ||
      post.seo_description !== payload.seo_description.trim() ||
      (status === "published" && !post.published_at) ||
      (status === "draft" && post.published_at !== null)
    ) {
      throw new Error("Blog write verification did not match the submitted article fields.");
    }
    if (status === "published") {
      auditAttempted = true;
      const logResponse = await supabaseRest("cms_publication_logs", {
        method: "POST",
        body: JSON.stringify({
          content_type: "blog",
          content_id: post.id,
          content_title: payload.title.trim(),
          scheduled_at: null,
          result: "published",
          attempt: 1,
          error_message: null,
        }),
      });
      if (!logResponse.ok) throw new Error("Blog publication audit log failed: " + (await logResponse.text()).slice(0, 350));
    }

    return NextResponse.json({
      success: true,
      post,
      media_asset_id: assetId,
      image_url: publicUrl,
      publication: status,
    }, { status: 201 });
  } catch (error) {
    let rollbackComplete = true;
    const rollbackErrors: string[] = [];
    if (auditAttempted && blogId) {
      const response = await supabaseRest(
        "cms_publication_logs?content_type=eq.blog&content_id=eq." + encodeURIComponent(blogId),
        { method: "DELETE" },
      ).catch(() => null);
      if (!response?.ok) {
        rollbackComplete = false;
        rollbackErrors.push("publication log cleanup failed");
      }
    }
    if (blogId) {
      const response = await supabaseRest(
        "blog_posts?id=eq." + encodeURIComponent(blogId),
        { method: "DELETE" },
      ).catch(() => null);
      const verify = await supabaseRest(
        "blog_posts?select=id&id=eq." + encodeURIComponent(blogId) + "&limit=1",
      ).catch(() => null);
      const remaining = verify?.ok ? await verify.json().catch(() => null) : null;
      if (!response?.ok || !Array.isArray(remaining) || remaining.length > 0) {
        rollbackComplete = false;
        rollbackErrors.push("Blog record cleanup failed or could not be verified");
      }
    }
    let objectRemoved = !objectUploaded;
    if (objectUploaded) {
      const response = await r2Request(
        "DELETE", objectKey, Buffer.alloc(0), "application/octet-stream",
      ).catch(() => null);
      objectRemoved = Boolean(response?.ok);
      if (!objectRemoved) {
        rollbackComplete = false;
        rollbackErrors.push("R2 object cleanup failed; media record retained for recovery");
      }
    }
    // Keep the media row if R2 deletion fails so the orphaned object remains discoverable.
    if (objectRemoved) {
      // object_key is unique and remains available even if the INSERT response was lost.
      const mediaFilter = assetId
        ? "id=eq." + encodeURIComponent(assetId)
        : "object_key=eq." + encodeURIComponent(objectKey);
      const mediaDelete = await supabaseRest(
        "crm_media_assets?" + mediaFilter,
        { method: "DELETE" },
      ).catch(() => null);
      const mediaVerify = await supabaseRest(
        "crm_media_assets?select=id&object_key=eq." + encodeURIComponent(objectKey) + "&limit=1",
      ).catch(() => null);
      const remainingMedia = mediaVerify?.ok ? await mediaVerify.json().catch(() => null) : null;
      if (!mediaDelete?.ok || !Array.isArray(remainingMedia) || remainingMedia.length > 0) {
        rollbackComplete = false;
        rollbackErrors.push("media asset cleanup failed or could not be verified");
      }
    }
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Blog automation publish failed.",
      rolled_back: rollbackComplete,
      rollback_errors: rollbackErrors,
    }, { status: 502 });
  }
}
