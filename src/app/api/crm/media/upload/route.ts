import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, randomUUID } from "node:crypto";

export const runtime = "nodejs";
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
function signedHeaders(method: string, url: URL, body: Buffer, contentType: string, account: string, key: string, secret: string) {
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
    "Content-Type": contentType, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate,
    Host: host
  };
}
async function r2Request(method: string, objectKey: string, body: Buffer, contentType: string) {
  const account = process.env.R2_ACCOUNT_ID, bucket = process.env.R2_BUCKET_NAME || "youjiu-media";
  const access = process.env.R2_ACCESS_KEY_ID, secret = process.env.R2_SECRET_ACCESS_KEY;
  if (!account || !access || !secret) throw new Error("R2 credentials are not configured on the server.");
  const endpoint = process.env.R2_ENDPOINT || "https://" + account + ".r2.cloudflarestorage.com";
  const url = new URL(endpoint.replace(/\/$/, "") + "/" + bucket + "/" + objectKey.split("/").map(encodeURIComponent).join("/"));
  const headers = signedHeaders(method, url, body, contentType, account, access, secret);
  return fetch(url, { method, headers, body: method === "PUT" ? body : undefined, cache: "no-store" });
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
  return profile?.is_active && (profile.role === "admin" || profile.role === "sales") ? { id: user.id, headers } : null;
}
export async function POST(request: NextRequest) {
  let objectKey = "";
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return NextResponse.json({ error: "Login required." }, { status: 401 });
    const actor = await authorize(token);
    if (!actor) return NextResponse.json({ error: "Image library access denied." }, { status: 403 });
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "请选择图片文件。" }, { status: 400 });
    const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
    if (!allowed.has(file.type)) return NextResponse.json({ error: "仅支持 JPG、PNG、WebP、AVIF、GIF 图片。" }, { status: 415 });
    if (file.size <= 0 || file.size > 15 * 1024 * 1024) return NextResponse.json({ error: "单张图片大小必须在 1 字节至 15 MB 之间。" }, { status: 413 });
    const collectionValue = String(form.get("collection") || "products");
    const collections = new Set(["products", "content", "seo", "ai-generated", "misc"]);
    const collection = collections.has(collectionValue) ? collectionValue : "misc";
    const folderId = String(form.get("folder_id") || "").trim() || null;
    const imageRoleValue = String(form.get("image_role") || "other");
    const imageRoles = new Set(["hero", "front", "left", "right", "rear", "detail", "other"]);
    const imageRole = imageRoles.has(imageRoleValue) ? imageRoleValue : "other";
    if (folderId) {
      const folderCheck = await fetch(SUPABASE_URL + "/rest/v1/crm_media_folders?select=id&id=eq." + encodeURIComponent(folderId) + "&limit=1", {
        headers: { ...actor.headers }, cache: "no-store"
      });
      if (!folderCheck.ok) return NextResponse.json({ error: "无法验证型号文件夹。" }, { status: 400 });
      const folderRows = await folderCheck.json() as Array<{ id: string }>;
      if (!folderRows.length) return NextResponse.json({ error: "所选型号文件夹不存在或无权访问。" }, { status: 404 });
    }
    const originalName = file.name.slice(0, 240);
    const ext = ({ "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp", "image/avif":"avif", "image/gif":"gif" } as Record<string,string>)[file.type];
    const bytes = Buffer.from(await file.arrayBuffer());
    objectKey = collection + "/" + new Date().toISOString().slice(0, 10) + "/" + randomUUID() + "." + ext;
    const uploaded = await r2Request("PUT", objectKey, bytes, file.type);
    if (!uploaded.ok) throw new Error("R2 上传失败：" + uploaded.status + " " + (await uploaded.text()).slice(0, 300));
    const publicBase = (process.env.R2_PUBLIC_URL || "https://img.almcp.com").replace(/\/$/, "");
    const metadata = {
      object_key: objectKey, public_url: publicBase + "/" + objectKey, original_name: originalName,
      mime_type: file.type, file_size: file.size, collection, source: "crm-upload",
      uploaded_by: actor.id, status: "active", tags: [],
      folder_id: folderId, image_role: imageRole
    };
    const saved = await fetch(SUPABASE_URL + "/rest/v1/crm_media_assets?select=id,object_key,public_url,original_name,mime_type,file_size,collection,created_at", {
      method: "POST", headers: { ...actor.headers, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(metadata), cache: "no-store"
    });
    if (!saved.ok) {
      const detail = await saved.text();
      await r2Request("DELETE", objectKey, Buffer.alloc(0), "application/octet-stream").catch(() => undefined);
      objectKey = "";
      return NextResponse.json({ error: "图片已上传，但资产登记失败：" + detail.slice(0, 400) }, { status: 500 });
    }
    const rows = await saved.json() as unknown[];
    return NextResponse.json({ asset: rows[0] }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed.", object_key: objectKey || undefined }, { status: 500 });
  }
}
