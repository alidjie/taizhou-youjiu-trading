/**
 * Browser-side WebP conversion.
 * Call with a delivery budget (for example 200 KB for Blog images).
 * The server validates the final WebP payload before storing it in R2.
 */
export async function convertImageToWebP(
  file: File,
  maxBytes = 3.5 * 1024 * 1024,
): Promise<File> {
  const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  if (!supportedTypes.has(file.type)) {
    throw new Error(`${file.name}：仅支持 JPG、PNG、WebP 或 AVIF 图片。`);
  }
  if (file.size <= 0 || file.size > 30 * 1024 * 1024) {
    throw new Error(`${file.name}：原始图片不能超过 30MB。`);
  }
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new Error("图片输出大小限制无效。");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`${file.name}：浏览器无法读取此图片，请另存为 JPG 或 PNG 后重试。`);
  }

  try {
    let maxEdge = 2560;
    let quality = 0.84;

    for (let attempt = 0; attempt < 28; attempt++) {
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { alpha: true });
      if (!context) throw new Error("无法创建图片压缩画布，请更换浏览器后重试。");
      context.drawImage(bitmap, 0, 0, width, height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          value => value && value.type === "image/webp"
            ? resolve(value)
            : reject(new Error("当前浏览器不支持 WebP 编码，请使用最新版 Chrome、Edge 或 Safari。")),
          "image/webp",
          quality,
        );
      });

      if (blob.size <= maxBytes) {
        const baseName = file.name.replace(/\\.[^.]+$/, "") || "image";
        return new File([blob], `${baseName}.webp`, {
          type: "image/webp",
          lastModified: Date.now(),
        });
      }

      if (quality > 0.70) {
        quality = Math.max(0.70, quality - 0.04);
      } else if (maxEdge > 640) {
        maxEdge = Math.max(640, Math.round(maxEdge * 0.88));
        quality = 0.80;
      } else {
        break;
      }
    }

    throw new Error(
      `${file.name}：自动转换后仍超过 ${Math.round(maxBytes / 1024)} KB。请裁剪图片或降低复杂背景后重试。`,
    );
  } finally {
    bitmap.close();
  }
}

export function formatImageCompression(originalBytes: number, compressedBytes: number): string {
  const saved = originalBytes > 0
    ? Math.max(0, Math.round((1 - compressedBytes / originalBytes) * 100))
    : 0;
  return `${(originalBytes / 1024 / 1024).toFixed(2)} MB → ${(compressedBytes / 1024 / 1024).toFixed(2)} MB（${saved}% 压缩）`;
}
