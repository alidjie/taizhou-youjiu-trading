# YOUJIU Full-Site Multilingual Audit

Audit date: 2026-12-10
Scope: public website routing, translation storage, AI translation, CRM translation workflows, page rendering, SEO/GEO signals, and language fallback behavior.

## Current language set

- English (en) is the source language.
- French (fr), German (de), Spanish (es), Arabic (ar), Russian (ru), Portuguese (pt).
- Simplified Chinese (zh) is being added consistently in this change set.

English remains the unprefixed canonical route. Other supported locales use short URL prefixes. This is not yet a complete locale-aware application router.

## Existing architecture

- middleware.ts detects explicit locale prefixes, saved locale preference, and browser Accept-Language. Locale-prefixed document requests are internally rewritten to the existing page; missing translations fall back to the English source. Cookie-based App Router Flight/RSC requests without a locale prefix must pass through without a second rewrite so the client router and rendered route remain synchronized.
- src/lib/i18n.ts provides getLocale() and applyTranslation().
- site_translations stores translated JSON payloads for products, categories, Blog posts and site content.
- FAQ records are stored in faqs with their own locale field.
- CRM translation management stores translations as drafts or published records.
- AI translation uses the server-side Gemini API route and the existing GEMINI_API_KEY.

## Findings

### Routing and language preference
- Public locale routing was missing Simplified Chinese even though FAQ authoring already exposed zh.
- The language switcher previously discarded query strings and URL fragments.
- FAQ translations may use locale-specific slugs; path-only language switching cannot reliably map between those slugs.

### Public page coverage
- Homepage, product listing/category/detail and Blog pages already apply stored translations to some dynamic content.
- Header and footer had hard-coded English navigation and labels.
- FAQ list and detail pages previously read English-only content.
- Contact page can read translated CMS blocks, but fixed labels and supporting text remain English.
- Inquiry form, Track Order portal, portions of the product catalogue/filter UI, Blog index UI, and many static page sections remain English-only.
- CRM management UI remains primarily Chinese; this is separate from public customer-facing localization.

### AI translation quality
- The prior translation prompt was generic and did not include YOUJIU terminology preferences.
- The prior route did not verify returned JSON keys, array structure, numeric values, or key technical/commercial tokens.
- AI output is eligible for an initial machine-translated publication only after JSON structure, numeric values and protected technical/commercial tokens pass validation. Human review is recommended, especially for model names, electrical specifications, battery data, certification wording, customs descriptions and commercial terms. Machine translation is not legal, certification, customs or technical validation.

### Search indexing
- Blog/product pages needed explicit language alternate links based on published translation records.
- FAQ translations needed a stable translation-group relationship to build correct alternate URLs when translated slugs differ.
- Untranslated English fallback pages under a non-English URL must not be indexed as if they were translated pages.
- Sitemap output previously omitted localized FAQ, Blog and product URLs.

## Implemented in this change set

- Register the six requested target locales consistently in middleware, locale configuration, language selector, translation targets and Gemini translation endpoint.
- Preserve query strings and fragments when switching languages; use hreflang alternates when available.
- Localize shared Header and Footer copy for the eight current locales.
- Add preferred YOUJIU glossary terms for product and export terminology in all current target languages.
- Strengthen Gemini prompts and validate JSON structure, array shape/order, primitive types, numeric values and protected technical/commercial tokens.
- Add localized FAQ rendering and AI FAQ translation drafts. Translation records retain original source references and product category codes.
- Add FAQ translation-group schema and multilingual sitemap support.
- Add hreflang metadata for published Blog/product translations and avoid indexing untranslated fallback versions.

## Database migrations in this PR

1. 202612100001_add_chinese_site_translation_locale.sql adds zh to the locale constraint for site_translations.
2. 202612100002_faq_translation_groups.sql adds faqs.translation_of and a non-unique lookup index.

These migrations are intentionally not applied to the production Supabase project in this development task. The FAQ AI translation workflow must not be used until the FAQ migration is applied.

## Remaining work before claiming full multilingual coverage

1. Add language dictionaries/translation records for all static UI strings in Inquiry, Track Order, Contact, Blog index, product catalogue filters and other public pages.
2. Add locale-aware metadata and indexing policy to every localized listing/static route.
3. Extend html lang and dir handling to every supported locale and verify Arabic RTL layout at desktop/mobile breakpoints.
4. Add a managed glossary editor, versioned terminology, translation memory and reviewer approval history in CRM.
5. Add translation quality scoring for fluency, completeness, source coverage, SEO title/description length, keyword localization and protected-token integrity.
6. Add a market-aware workflow for country-specific terminology, currencies, units, certification wording and legal disclaimers. Country-specific claims must require authoritative sources and human approval.
7. Test every language across home, category, product, Blog, FAQ, inquiry and Track Order, including switching between localized slugs and preserving query parameters.
8. Verify published language alternates, canonical URLs, sitemap entries, structured-data inLanguage, and search-console indexing after production rollout.

## Release gates

- Build and type-check pass.
- Preview routes return HTTP 200 for translated and fallback cases.
- AI translation tested with admin credentials and at least one representative product, Blog post and FAQ in each release language.
- Technical values, model codes, battery specifications, URLs and commercial terms survive translation validation.
- FAQ migration and Chinese locale migration reviewed and applied in a separately approved production migration step.
- Human review and public-page verification complete before production merge.

## Follow-up UI localization tranche

The current development branch now also localizes the primary customer-facing interface strings for:
- Inquiry form: field labels, form instructions, submit/loading/success/failure states, and lead-capture validation labels in progress.
- Contact page: main headline, sales description and inquiry CTA.
- Blog index: page heading, introduction, topic filter label, article CTA, empty state and pagination labels; listing metadata is generated from the selected locale.
- Product catalogue: filter labels, search placeholder, browsing history labels, empty state, product card actions and pagination; Products page hero copy is localized.
- Track Order: login, reset, password change, order status, payment, shipping and product section labels; status descriptions and date/currency formatting use the selected locale. Arabic portal content uses RTL direction.

The implementation reads the existing `youjiu-locale` preference cookie. Technical model identifiers, invoice numbers, shipping references, product codes, payment values and API payload keys remain unchanged by localization.

This tranche is still under build validation. It does not yet constitute full translation coverage of every public UI string, all customer-facing transactional email templates, or every market-specific regulatory statement.


## CRM batch AI localization workspace

The CRM translation manager now supports resumable batch translation for published website content:
- Homepage CMS blocks, global shared copy, Header navigation and Footer copy.
- Product category labels/descriptions and published product-category page CMS blocks.
- Product detail content read from `product_website_content`: published content is published as a translation only when the parent product and its website content are both published; unpublished product content is translated and saved as a draft.
- Core Blog set: featured posts plus the most recent published posts, capped to the first 10 unless there are 10 or more featured posts.

Each `entity_type + entity_id + locale` is stored independently in `site_translations`. A successful batch item is saved as `published` only after the Gemini JSON structure, numeric values, technical/commercial tokens, identifiers, slugs and media paths pass validation. Existing published rows with unchanged source content are skipped. Each item is persisted immediately, so a stopped or interrupted browser session can resume without repeating completed translations. Failures are shown per item and can be retried on the next run; the previous published version is not overwritten when translation validation fails.

Header and Footer prefer the published AI translation records for `global.navigation` and `global.footer`, while retaining their existing in-code localized dictionaries as fallback. Missing translations continue to fall back to the existing locale copy or English source.

The current production database locale constraint does not yet allow `zh`; the CRM batch UI keeps Simplified Chinese disabled until the already-prepared locale migration is separately approved and applied. No production migration is executed by this feature.
