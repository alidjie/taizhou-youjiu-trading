export type BlogPublishInput = {
  title: string; slug: string; excerpt: string; content: string;
  seo_title: string; seo_description: string; cover_image: string;
};
export type FAQPublishInput = {
  question: string; slug: string; answer: string; locale?: string;
  sources: Array<{ title: string; url: string; publisher?: string; verified_on?: string }>;
  research_date?: string | null;
};

function wordCount(value: string): number {
  return (value.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && Boolean(url.hostname) &&
      !["localhost", "127.0.0.1", "::1"].includes(url.hostname.toLowerCase()) &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

function readableText(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/[>*_`~]/g, "")
    .replace(/<[^>]*>/g, " ")
    .trim();
}

function faqContentMeasure(value: string, locale = "en"): number {
  const text = readableText(value);
  if (/^(zh|ja|ko)(-|$)/i.test(locale)) {
    return (text.match(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g) || []).length;
  }
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length;
}

function isValidResearchDate(value: string | null | undefined): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value &&
    parsed.getTime() <= Date.now() + 24 * 60 * 60 * 1000;
}

export function validateBlogForPublish(input: BlogPublishInput): string[] {
  const issues: string[] = [];
  if (input.title.trim().length < 12) issues.push("文章标题至少 12 个字符。");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) issues.push("URL Slug 只能使用小写英文字母、数字和连字符。");
  if (input.excerpt.trim().length < 70) issues.push("文章摘要至少 70 个字符，需独立说明文章主题。");
  if (wordCount(input.content) < 250) issues.push("正文至少需要 250 个英文单词，避免发布过薄内容。");
  if ((input.content.match(/^##\s+.+$/gm) || []).length < 2) issues.push("正文至少需要 2 个二级标题（H2）。");
  if (input.seo_title.trim().length < 10 || input.seo_title.trim().length > 70) issues.push("SEO Title 必须为 10–70 个字符。");
  if (input.seo_description.trim().length < 70 || input.seo_description.trim().length > 170) issues.push("Meta Description 必须为 70–170 个字符。");
  if (!isHttpsUrl(input.cover_image)) issues.push("发布前必须设置有效的 HTTPS 封面图片 URL。");
  const imageTags = [...input.content.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g)];
  if (imageTags.some(match => !match[1].trim())) issues.push("正文中的每张图片都必须填写准确、描述性的 ALT 文本。");
  return issues;
}

export function validateFAQForPublish(input: FAQPublishInput): string[] {
  const issues: string[] = [];
  const locale = input.locale || "en";
  const cjk = /^(zh|ja|ko)(-|$)/i.test(locale);
  if (input.question.trim().length < 12) issues.push("FAQ 问题至少 12 个字符，应明确表达一个采购或技术问题。");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) issues.push("FAQ URL Slug 只能使用小写英文字母、数字和连字符。");
  const minimum = cjk ? 120 : 60;
  if (faqContentMeasure(input.answer, locale) < minimum) {
    issues.push(cjk
      ? "该语言的 FAQ 答案至少需要 120 个有效文字字符，并提供足够上下文。"
      : "FAQ 答案至少需要 60 个有效单词，并提供足够上下文。");
  }
  const firstParagraph = readableText(input.answer.trim().split(/\n\s*\n/)[0] || "");
  if (firstParagraph.length < (cjk ? 20 : 40)) issues.push("答案开头必须先给出清晰、独立可理解的直接答案。");
  if (!input.sources.length) issues.push("FAQ 至少需要 1 条可核验的参考来源。");
  if (input.sources.some(source => !source.title.trim() || !isHttpsUrl(source.url))) {
    issues.push("所有 FAQ 来源必须有标题、有效 HTTPS 链接，且不能使用本地地址或带账号密码的 URL。");
  }
  if (input.sources.some(source => source.verified_on && !isValidResearchDate(source.verified_on))) {
    issues.push("来源核实日期必须是有效的 YYYY-MM-DD 日期，且不能填写未来日期。");
  }
  if (!isValidResearchDate(input.research_date)) issues.push("请填写有效的研究/核实日期（YYYY-MM-DD），且不能是未来日期。");
  return issues;
}
