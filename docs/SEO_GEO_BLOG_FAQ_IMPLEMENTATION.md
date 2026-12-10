# YOUJIU Blog & FAQ SEO/GEO implementation

## Scope and non-goals

This work extends the existing Next.js + CRM content workflow. It must not create a second CMS, duplicate Blog/FAQ records, change public URLs, rewrite existing content, or publish AI output automatically. AI output is a reviewable proposal; the administrator explicitly applies and saves it.

## Current source-of-truth fields

- Blog: `blog_posts.seo_title`, `seo_description`, `title`, `excerpt`, `content`, `tags`, `category`, publication timestamps.
- FAQ: `faqs.question`, `answer`, `keywords`, `sources`, `research_summary`, `research_date`, `locale`, publication status.
- Existing public rendering already emits BlogPosting JSON-LD for individual Blog articles and FAQPage JSON-LD for the FAQ listing. Do not add duplicate JSON-LD blocks.
- Existing product generation uses server-side Gemini via `GEMINI_API_KEY`; default model is `gemini-3.5-flash-lite`.

## Phase 1 API contract

Endpoint: `POST /api/crm/seo-geo/optimize`

Authentication:
- Requires a valid Supabase bearer token.
- Requires an active `crm_user_profiles` record with role `admin`.
- No legacy `cms_admins` fallback: the CRM role profile is the authorization source.

Request:
- Blog: `content_type=blog`, `title`, `excerpt`, `content`, optional `category`, `tags`, `market`, `locale`.
- FAQ: `content_type=faq`, `question`, `answer`, optional `category`, `keywords`, `market`, `locale`.
- Source payload limit: 18,000 characters.

Response:
- SEO title and meta description.
- Primary and secondary keywords and search intents.
- Direct answer/abstract, key facts, entities and grounded FAQ suggestions.
- Internal-link topic suggestions (not invented URLs).
- Citation requirements and editorial improvements.
- Schema recommendation and editorial quality review.
- Includes model identifier and `persistence=preview_only`.

Safety:
- Output is not automatically saved or published.
- The model must not invent facts, citations, regulations, certifications, prices, specifications or URLs.
- Scores are editorial heuristics, not ranking or AI citation predictions.
- Regulatory claims require authoritative source verification.

## Current integration notes\n\n- Blog AI suggestions can apply SEO title and meta description to the existing Blog draft fields.\n- FAQ AI suggestions can prepend a direct-answer summary and add keywords to the existing FAQ draft. FAQ-level SEO title/meta suggestions remain preview-only because the current FAQ data model stores no per-item SEO metadata and the public FAQ is currently one listing page. Do not imply that each FAQ has its own indexed URL. A later phase should decide whether to add FAQ landing-page metadata in the existing site-content settings or create individual FAQ routes.\n- AI suggestions are applied only to the in-memory draft; the administrator must save explicitly.\n\n## Phase 2 CRM UI integration

Add a shared SEO/GEO Optimization panel to existing BlogManager and FAQManager:
- Button: “AI SEO/GEO Optimize”.
- Market and language context.
- Preview generated suggestions and score breakdown.
- Apply selected fields to the unsaved draft only.
- Keep existing Save, Review and Publish workflows unchanged.
- Never overwrite original content silently; preserve a before/after preview.
- Display citation requirements and blocking issues prominently.

## Phase 3 technical SEO/GEO

- Review robots policy per crawler. Keep search retrieval crawlers separate from model-training crawlers. Do not change Google-Extended or GPTBot policy without an explicit business decision.
- Preserve existing canonical URLs and sitemap routes.
- Verify rendered HTML metadata, BlogPosting and FAQ structured data.
- Do not add FAQ rich-result claims: Google limits FAQ rich results primarily to authoritative government and health sites.
- Improve visible answer structure and internal links; structured data must match visible page content.
- Add crawl/access checks and Search Console/Bing Webmaster monitoring.

## Acceptance criteria

- Active CRM admin can call the endpoint; unauthenticated, inactive, sales and factory accounts cannot.
- Blog and FAQ payloads are validated and bounded.
- Model output is schema-validated.
- Missing API key, provider errors and malformed JSON return actionable errors.
- Preview does not mutate Supabase.
- Existing Blog/FAQ CRUD, scheduled publishing, revisions and public URLs remain unchanged.
- Build and route tests pass before any production merge.


## Phase 4 individual FAQ landing pages

- Add a stable public detail route at `/faq/[slug]` for each published English FAQ. The existing `/faq` listing URL and database records remain unchanged.
- Generate per-FAQ title, meta description, canonical URL, Open Graph metadata and visible answer content from the existing question, answer, category and keywords fields. No database migration or duplicated SEO fields are required for this first release.
- Link each FAQ listing item to its detail page and include published FAQ detail URLs in the XML sitemap.
- Emit one FAQPage JSON-LD entity per detail page, matching the visible question and answer. Keep the listing-page schema for its visible list; do not claim Google rich-result eligibility.
- If manually authored SEO title/description fields are added later, they require a reviewed database migration and CRM form changes; this phase deliberately avoids schema changes.


## Phase 5 deterministic editorial quality gate

- Validate every AI score as an integer from 0 to 100 and reject malformed quality-review payloads.
- Validate SEO title and meta description are non-empty and within hard maximum lengths (100 and 220 characters respectively); editorial target lengths remain shorter.
- Block applying AI suggestions when blocking issues exist or the overall score is below 80. Scores 70–79 require revision; below 70 is blocked.
- Scores 80–89 are marked for administrator manual review. Scores 90–100 pass only the internal pre-review threshold.
- This is a workflow guard, not a factual certification, ranking prediction or automatic publication approval. Saving and publishing remain explicit administrator actions.


## Editorial scoring rubric (100 points)

- Keyword and search intent: 15
- Content depth and completeness: 15
- Citability and extractable answers: 15
- Factual accuracy and authoritative source support: 20
- SEO metadata and structured-data readiness: 15
- Internal-link usefulness: 10
- Image/ALT and readability: 5
- Freshness and updateability: 5

The API validates every subscore against its maximum and requires the overall score to equal the exact sum. Missing evidence must reduce factual-support points and create blocking or revision notes; scores are editorial checks, not ranking forecasts.
