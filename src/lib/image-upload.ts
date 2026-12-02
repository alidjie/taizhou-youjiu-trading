/**
 * Browser-side safety resize before sending files through the Vercel function body limit.
 * The server performs the final WebP conversion and enforces the 100/200 KB delivery budget.
 */
export async function convertImageToWebP(file: File, maxBytes = 3.5 * 1024 * 1024): Promise<File> {
  const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  if (!supportedTypes.has(file.type)) throw new Error(`${file.name}：仅支持 JPG、PNG、WebP 或 AVIF 图片。`);
  if (file.size <= 0 || file.size > 30 * 1024 * 1024) throw new Error(`${file.name}：原始图片不能超过 30MB。`);

  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error(`${file.name}：浏览器无法读取此图片，请另存为 JPG 或 PNG 后重试。`); }

  try {
    let maxEdge = 2560;
    let quality = 0.84;
    for (let attempt = 0; attempt < 24; attempt++) {
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext("2d", { alpha: true });
      if (!context) throw new Error("无法创建图片压缩画布，请更换浏览器后重试。");
      context.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => value && value.type === "image/webp" ? resolve(value) : reject(new Error("当前浏览器不支持 WebP 编码，请使用最新版 Chrome、Edge 或 Safari。")), "image/webp", quality);
      });
      if (blob.size <= maxBytes) {
        const baseName = file.name.replace(/\\.[^.]+$/, "") || "image";
        return new File([blob], `${baseName}.webp`, { type: "image/webp", lastModified: Date.now() });
      }
      if (quality > 0.70) quality -= 0.04;
      else if (maxEdge > 960) { maxEdge = Math.max(960, Math.round(maxEdge * 0.88)); quality = 0.80; }
      else break;
    }
    throw new Error(`${file.name}：预处理后仍超过 ${Math.round(maxBytes / 1024)} KB，建议先裁剪到接近网页展示比例。`);
  } finally { bitmap.close(); }
}

export function formatImageCompression(originalBytes: number, compressedBytes: number): string {
  const saved = originalBytes > 0 ? Math.max(0, Math.round((1 - compressedBytes / originalBytes) * 100)) : 0;
  return `${(originalBytes / 1024 / 1024).toFixed(2)} MB → ${(compressedBytes / 1024 / 1024).toFixed(2)} MB（${saved}% 压缩）`;
}
