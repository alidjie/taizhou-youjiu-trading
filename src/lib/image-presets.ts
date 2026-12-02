export type ImagePreset = "product" | "banner" | "mobile-banner" | "blog-cover" | "editorial" | "factory" | "logo";

export const IMAGE_PRESETS: Record<ImagePreset, { width:number; height:number; maxBytes:number; fit:"contain"|"cover"|"inside"; background?:string; label:string }> = {
  product: { width:1200, height:1200, maxBytes:100*1024, fit:"contain", background:"#ffffff", label:"产品主图 / 多角度图" },
  banner: { width:1920, height:720, maxBytes:250*1024, fit:"cover", label:"首页桌面 Banner" },
  "mobile-banner": { width:900, height:1200, maxBytes:180*1024, fit:"cover", label:"首页移动端 Banner" },
  "blog-cover": { width:1200, height:675, maxBytes:180*1024, fit:"cover", label:"Blog 封面" },
  editorial: { width:1200, height:900, maxBytes:200*1024, fit:"inside", label:"页面宣传 / 正文图片" },
  factory: { width:1400, height:900, maxBytes:200*1024, fit:"cover", label:"工厂 / About Us 图片" },
  logo: { width:600, height:300, maxBytes:80*1024, fit:"contain", label:"Logo / 品牌标识" },
};

export function resolveImagePreset(collection:string, role:string, requested?:string): ImagePreset {
  if (requested && requested in IMAGE_PRESETS) return requested as ImagePreset;
  if (collection === "products") return "product";
  if (role === "blog-cover") return "blog-cover";
  if (role === "banner") return "banner";
  if (role === "mobile-banner") return "mobile-banner";
  if (role === "logo") return "logo";
  if (role === "factory") return "factory";
  return "editorial";
}
