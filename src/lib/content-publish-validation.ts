export type BlogPublishInput = {
  title: string; slug: string; excerpt: string; content: string;
  seo_title: string; seo_description: string; cover_image: string;
};
export type FAQPublishInput = {
  question: string; slug: string; answer: string;
  sources: Array<{ title: string; url: string; publisher?: string; verified_on?: string }>;
  research_date?: string | null;
};

function wordCount(value: string): number {
  return (value.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;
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
  if (!/^https:\/\//i.test(input.cover_image.trim())) issues.push("发布前必须设置 HTTPS 封面图片 URL。");
  const imageTags = [...input.content.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g)];
  if (imageTags.some(match => !match[1].trim())) issues.push("正文中的每张图片都必须填写准确、描述性的 ALT 文本。");
  return issues;
}

export function validateFAQForPublish(input: FAQPublishInput): string[] {
  const issues: string[] = [];
  if (input.question.trim().length < 12) issues.push("FAQ 问题至少 12 个字符，应明确表达一个采购或技术问题。");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) issues.push("FAQ URL Slug 只能使用小写英文字母、数字和连字符。");
  if (wordCount(input.answer) < 60) issues.push("FAQ 答案至少需要 60 个英文单词，并提供足够上下文。");
  const firstParagraph = input.answer.trim().split(/\n\s*\n/)[0] || "";
  if (firstParagraph.replace(/[#>*_]/g, "").trim().length < 40) issues.push("答案开头必须先给出清晰、独立可理解的直接答案。");
  if (!input.sources.length) issues.push("FAQ 至少需要 1 条可核验的参考来源。");
  if (input.sources.some(source => !source.title.trim() || !/^https:\/\//i.test(source.url.trim()))) issues.push("所有 FAQ 来源必须有标题和 HTTPS 链接。");
  if (!input.research_date) issues.push("请填写研究/核实日期，便于后续更新维护。");
  return issues;
}
