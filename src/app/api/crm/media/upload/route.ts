import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, randomUUID } from "node:crypto";
import sharp from "sharp";
import { IMAGE_PRESETS, resolveImagePreset } from "@/lib/image-presets";

export const runtime = "nodejs";
export const maxDuration = 60;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const hex = (value: Buffer) => value.toString("hex");
const sha = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const hmac = (key: Buffer | string, value: string) => createHmac("sha256", key).update(value).digest();

function signingKey(secret: string, date: string, region = "auto") {
  const dateKey = hmac("AWS4" + secret, date);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, "s3");
  return hmac(serviceKey, "aws4_request");
}
function signedHeaders(method: string, url: URL, body: Buffer, contentType: string, key: string, secret: string) {
  const now = new Date(), amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""), date = amzDate.slice(0, 8);
  const payloadHash = sha(body), host = url.host;
  const canonicalHeaders = "content-type:" + contentType + "\nhost:" + host + "\nx-amz-content-sha256:" + payloadHash + "\nx-amz-date:" + amzDate + "\n";
  const signed = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonical = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, signed, payloadHash].join("\n");
  const scope = date + "/auto/s3/aws4_request";
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha(Buffer.from(canonical))].join("\n");
  const signature = hex(hmac(signingKey(secret, date), toSign));
  return {
    Authorization: "AWS4-HMAC-SHA256 Credential=" + key + "/" + scope + ", SignedHeaders=" + signed + ", Signature=" + signature,
    "Content-Type": contentType, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate, Host: host
  };
}
async function r2Request(method: string, objectKey: string, body: Buffer, contentType: string) {
  const account = process.env.R2_ACCOUNT_ID, bucket = process.env.R2_BUCKET_NAME || "youjiu-media";
  const access = process.env.R2_ACCESS_KEY_ID, secret = process.env.R2_SECRET_ACCESS_KEY;
  if (!account || !access || !secret) throw new Error("R2 credentials are not configured on the server.");
  const endpoint = process.env.R2_ENDPOINT || "https://" + account + ".r2.cloudflarestorage.com";
  const url = new URL(endpoint.replace(/\/$/, "") + "/" + bucket + "/" + objectKey.split("/").map(encodeURIComponent).join("/"));
  return fetch(url, { method, headers: signedHeaders(method, url, body, contentType, access, secret), body: method === "PUT" ? body : undefined, cache: "no-store" });
}
async function authorize(token: string) {
  const headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + token };
  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", { headers, cache: "no-store" });
  if (!userResponse.ok) return null;
  const user = await userResponse.json() as { id?: string };
  if (!user.id) return null;
  const profileResponse = await fetch(SUPABASE_URL + "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", { headers, cache: "no-store" });
  if (!profileResponse.ok) return null;
  const profiles = await profileResponse.json() as Array<{ role: string; is_active: boolean }>;
  const profile = profiles[0];
  if (profile?.is_active && (profile.role === "admin" || profile.role === "sales")) return { id: user.id, headers };
  const cms = await fetch(SUPABASE_URL + "/rest/v1/cms_admins?select=user_id&user_id=eq." + encodeURIComponent(user.id) + "&limit=1", { headers, cache: "no-store" });
  if (cms.ok && (await cms.json() as Array<{user_id:string}>).length) return { id: user.id, headers };
  return null;
}
async function optimizeWebp(input: Buffer, preset: keyof typeof IMAGE_PRESETS) {
  const config = IMAGE_PRESETS[preset];
  const maxBytes = config.maxBytes;
  const source = sharp(input, { failOn: "error", limitInputPixels: 50_000_000, animated: true });
  const meta = await source.metadata();
  if (!meta.width || !meta.height || !meta.format || !["jpeg","png","webp","avif","gif","tiff"].includes(meta.format)) {
    throw new Error("无法识别图片格式或图片数据损坏，请上传标准图片文件。");
  }
  if (meta.pages && meta.pages > 1) throw new Error("检测到动态 GIF/动画图片。为避免转换后丢失动画，请先导出为静态图片再上传。");
  let width = Math.min(meta.width, config.width), height = Math.min(meta.height, config.height);
  let quality = 84;
  for (let attempt = 0; attempt < 24; attempt++) {
    const output = await sharp(input, { failOn: "error", limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width, height, fit: config.fit, position: "centre", background: config.background || { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: true })
      .webp({ quality, effort: 6, smartSubsample: true, nearLossless: false })
      .toBuffer();
    if (output.length <= maxBytes) { const outputMeta = await sharp(output).metadata(); return { buffer: output, width: outputMeta.width || width, height: outputMeta.height || height, quality, originalWidth: meta.width, originalHeight: meta.height, originalFormat: meta.format }; }
    if (quality > 70) quality -= 4;
    else if (width > 640) { width = Math.max(640, Math.round(width * 0.88)); height = Math.max(1, Math.round(meta.height * width / meta.width)); quality = 78; }
    else break;
  }
  throw new Error("图片内容较复杂，自动优化后仍超过 " + Math.round(maxBytes / 1024) + " KB。请裁剪到更接近网页展示尺寸后再上传；系统不会以明显模糊的方式强行压缩。");
}
export async function POST(request: NextRequest) {
  let optimizedKey = "";
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return NextResponse.json({ error: "Login required." }, { status: 401 });
    const actor = await authorize(token);
    if (!actor) return NextResponse.json({ error: "Image library access denied." }, { status: 403 });
    const form = await request.formData(), file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "请选择图片文件。" }, { status: 400 });
    if (file.size <= 0 || file.size > 15 * 1024 * 1024) return NextResponse.json({ error: "原图大小必须在 1 字节至 15 MB 之间。" }, { status: 413 });
    const collectionValue = String(form.get("collection") || "products");
    const collections = new Set(["products", "content", "seo", "ai-generated", "misc"]);
    const collection = collections.has(collectionValue) ? collectionValue : "misc";
    const folderId = String(form.get("folder_id") || "").trim() || null;
    let folderPath = "";
    const imageRoleValue = String(form.get("image_role") || "other");
    const imageRoles = new Set(["hero", "front", "left", "right", "rear", "detail", "other", "banner", "mobile-banner", "blog-cover", "factory", "logo"]);
    const imageRole = imageRoles.has(imageRoleValue) ? imageRoleValue : "other";
    if (folderId) {
      const folderCheck = await fetch(SUPABASE_URL + "/rest/v1/crm_media_folders?select=id,folder_name&id=eq." + encodeURIComponent(folderId) + "&limit=1", { headers: actor.headers, cache: "no-store" });
      if (!folderCheck.ok) return NextResponse.json({ error: "无法验证型号文件夹。" }, { status: 400 });
      const folderRows = await folderCheck.json() as Array<{ id: string; folder_name: string }>;
      if (!folderRows.length) return NextResponse.json({ error: "所选图片文件夹不存在或无权访问。" }, { status: 404 });
      folderPath = folderRows[0].folder_name.normalize("NFKC").trim().replace(/[^A-Za-z0-9\u4e00-\u9fff-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "folder";
    }
    const input = Buffer.from(await file.arrayBuffer());
    const preset = resolveImagePreset(collection, imageRole, String(form.get("image_preset") || ""));
    const optimized = await optimizeWebp(input, preset);
    const limit = IMAGE_PRESETS[preset].maxBytes;
    const datePath = new Date().toISOString().slice(0,10);
    const id = randomUUID();
    optimizedKey = collection + "/" + (folderPath ? folderPath + "/" : "") + datePath + "/" + id + ".webp";
    const optimizedUpload = await r2Request("PUT", optimizedKey, optimized.buffer, "image/webp");
    if (!optimizedUpload.ok) throw new Error("WebP 图片上传失败：" + optimizedUpload.status + " " + (await optimizedUpload.text()).slice(0,250));
    const publicBase = (process.env.R2_PUBLIC_URL || "https://img.almcp.com").replace(/\/$/, "");
    const metadata = {
      object_key: optimizedKey, original_object_key: null, original_file_size: file.size,
      public_url: publicBase + "/" + optimizedKey, original_name: file.name.slice(0,240),
      mime_type: "image/webp", file_size: optimized.buffer.length, collection, source: "crm-upload",
      uploaded_by: actor.id, status: "active", tags: [], folder_id: folderId, image_role: imageRole,
      width: optimized.width, height: optimized.height, optimization_status: "optimized", optimization_quality: optimized.quality
    };
    const saved = await fetch(SUPABASE_URL + "/rest/v1/crm_media_assets?select=id,object_key,original_object_key,public_url,original_name,mime_type,file_size,original_file_size,width,height,collection,created_at", {
      method: "POST", headers: { ...actor.headers, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(metadata), cache: "no-store"
    });
    if (!saved.ok) {
      const detail = await saved.text();
      await r2Request("DELETE", optimizedKey, Buffer.alloc(0), "application/octet-stream").catch(()=>undefined);
      optimizedKey = "";
      return NextResponse.json({ error: "图片已上传，但资产登记失败：" + detail.slice(0,400) }, { status: 500 });
    }
    const rows = await saved.json() as unknown[];
    return NextResponse.json({ asset: rows[0], optimization: { format:"webp", outputBytes:optimized.buffer.length, originalBytes:file.size, savedPercent:Math.max(0,Math.round((1-optimized.buffer.length/file.size)*100)), width:optimized.width, height:optimized.height, quality:optimized.quality, limitBytes:limit } }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed.", object_key: optimizedKey || undefined }, { status: 500 });
  }
}
