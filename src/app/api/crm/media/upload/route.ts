import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac, randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 30;

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://fsqpeuulaglnnwfyxndj.supabase.co";
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const MAX_BLOG_IMAGE_BYTES = 200 * 1024;

const sha256 = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");
const hmac = (key: Buffer | string, value: string) =>
  createHmac("sha256", key).update(value).digest();
const hex = (value: Buffer) => value.toString("hex");

function signingKey(secret: string, date: string) {
  const dateKey = hmac("AWS4" + secret, date);
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  return hmac(serviceKey, "aws4_request");
}

function signedHeaders(
  method: string,
  url: URL,
  body: Buffer,
  contentType: string,
  accessKey: string,
  secretKey: string,
) {
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const canonicalHeaders =
    "content-type:" + contentType + "\n" +
    "host:" + url.host + "\n" +
    "x-amz-content-sha256:" + payloadHash + "\n" +
    "x-amz-date:" + amzDate + "\n";
  const signed = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    method,
    url.pathname,
    url.searchParams.toString(),
    canonicalHeaders,
    signed,
    payloadHash,
  ].join("\n");
  const scope = date + "/auto/s3/aws4_request";
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(Buffer.from(canonicalRequest)),
  ].join("\n");
  const signature = hex(hmac(signingKey(secretKey, date), stringToSign));

  return {
    Authorization:
      "AWS4-HMAC-SHA256 Credential=" + accessKey + "/" + scope +
      ", SignedHeaders=" + signed + ", Signature=" + signature,
    "Content-Type": contentType,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
}

async function r2Request(
  method: "PUT" | "DELETE",
  objectKey: string,
  body: Buffer,
  contentType: string,
) {
  const accountId = process.env.R2_ACCOUNT_ID;
  const bucket = process.env.R2_BUCKET_NAME || "youjiu-media";
  const accessKey = process.env.R2_ACCESS_KEY_ID;
  const secretKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKey || !secretKey) {
    throw new Error("R2 server credentials are not configured.");
  }

  const endpoint =
    process.env.R2_ENDPOINT ||
    "https://" + accountId + ".r2.cloudflarestorage.com";
  const url = new URL(
    endpoint.replace(/\/$/, "") + "/" + bucket + "/" +
    objectKey.split("/").map(encodeURIComponent).join("/"),
  );

  return fetch(url, {
    method,
    headers: signedHeaders(method, url, body, contentType, accessKey, secretKey),
    ...(method === "PUT" ? { body } : {}),
    cache: "no-store",
  });
}

async function authorize(token: string) {
  const headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + token };
  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers,
    cache: "no-store",
  });
  if (!userResponse.ok) return null;

  const user = (await userResponse.json()) as { id?: string };
  if (!user.id) return null;

  const profileResponse = await fetch(
    SUPABASE_URL +
      "/rest/v1/crm_user_profiles?select=role,is_active&user_id=eq." +
      encodeURIComponent(user.id) +
      "&limit=1",
    { headers, cache: "no-store" },
  );

  if (profileResponse.ok) {
    const profiles = (await profileResponse.json()) as Array<{
      role: string;
      is_active: boolean;
    }>;
    const profile = profiles[0];
    if (profile?.is_active && ["admin", "sales"].includes(profile.role)) {
      return { id: user.id, headers };
    }
  }

  const cmsResponse = await fetch(
    SUPABASE_URL +
      "/rest/v1/cms_admins?select=user_id&user_id=eq." +
      encodeURIComponent(user.id) +
      "&limit=1",
    { headers, cache: "no-store" },
  );
  if (cmsResponse.ok) {
    const admins = (await cmsResponse.json()) as Array<{ user_id: string }>;
    if (admins.length) return { id: user.id, headers };
  }

  return null;
}

function isWebP(buffer: Buffer) {
  return (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  );
}

export async function POST(request: NextRequest) {
  let uploadedObjectKey = "";

  try {
    const token = (request.headers.get("authorization") || "")
      .replace(/^Bearer\s+/i, "")
      .trim();
    if (!token) {
      return NextResponse.json({ error: "Login required." }, { status: 401 });
    }

    const actor = await authorize(token);
    if (!actor) {
      return NextResponse.json(
        { error: "Blog media upload access denied." },
        { status: 403 },
      );
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid upload form data." },
        { status: 400 },
      );
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select an image." }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_BLOG_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Blog WebP images must be between 1 byte and 200 KB." },
        { status: 413 },
      );
    }

    const input = Buffer.from(await file.arrayBuffer());
    if (file.type !== "image/webp" || !isWebP(input)) {
      return NextResponse.json(
        { error: "Only valid WebP images are accepted by this upload endpoint." },
        { status: 415 },
      );
    }

    const datePath = new Date().toISOString().slice(0, 10);
    const id = randomUUID();
    uploadedObjectKey = "content/blog/" + datePath + "/" + id + ".webp";

    const uploaded = await r2Request(
      "PUT",
      uploadedObjectKey,
      input,
      "image/webp",
    );
    if (!uploaded.ok) {
      const detail = (await uploaded.text()).slice(0, 300);
      throw new Error("Cloudflare R2 upload failed (" + uploaded.status + "): " + detail);
    }

    const publicBase = (process.env.R2_PUBLIC_URL || "https://img.almcp.com")
      .replace(/\/$/, "");
    const publicUrl = publicBase + "/" + uploadedObjectKey;

    const metadata = {
      object_key: uploadedObjectKey,
      original_object_key: null,
      original_file_size: file.size,
      public_url: publicUrl,
      original_name: file.name.slice(0, 240),
      alt_text: String(form.get("alt_text") || "").trim().slice(0, 300) || null,
      mime_type: "image/webp",
      file_size: input.length,
      collection: "content",
      source: "crm-upload",
      uploaded_by: actor.id,
      status: "active",
      tags: [],
      image_role: "blog-cover",
      optimization_status: "optimized",
    };

    const saved = await fetch(
      SUPABASE_URL + "/rest/v1/crm_media_assets?select=id,object_key,public_url,original_name,mime_type,file_size,collection,created_at",
      {
        method: "POST",
        headers: {
          ...actor.headers,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify(metadata),
        cache: "no-store",
      },
    );

    if (!saved.ok) {
      const detail = (await saved.text()).slice(0, 400);
      await r2Request(
        "DELETE",
        uploadedObjectKey,
        Buffer.alloc(0),
        "application/octet-stream",
      ).catch(() => undefined);
      uploadedObjectKey = "";
      throw new Error("R2 upload succeeded but media registration failed: " + detail);
    }

    const rows = (await saved.json()) as Array<{
      id: string;
      object_key: string;
      public_url: string;
      file_size: number;
    }>;

    return NextResponse.json(
      {
        asset: rows[0],
        optimization: {
          format: "webp",
          outputBytes: input.length,
          limitBytes: MAX_BLOG_IMAGE_BYTES,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Blog image upload failed.",
        object_key: uploadedObjectKey || undefined,
      },
      { status: 500 },
    );
  }
}
