# SEO & GEO Intelligence — Phase 1

## Scope
This phase adds an admin-only CRM dashboard and provider-neutral storage for:
- first-party website analytics events already collected by `site_analytics_events`;
- Google Search Console, Bing Webmaster Tools and Yandex Webmaster search-performance imports;
- URL index inspection history;
- GA4 connection metadata;
- AI-search visibility prompt checks;
- keyword targets, sync logs and optimization tasks.

It does not claim to provide live search rankings before a verified provider connection and successful sync. Empty provider tables must remain empty; no mock values are seeded.

## Current implementation
- CRM admin navigation entry: `SEO & GEO 情报中心`.
- Dashboard component reads the new tables through the authenticated Supabase session.
- New migration: `20261219030000_crm_seo_geo_intelligence_phase1.sql`.
- RLS restricts all new intelligence tables to active CRM administrators.
- CRM administrators are also allowed to read first-party website events; existing CMS-admin access is preserved.
- AI visibility is explicitly labeled as sampled observations, not complete platform-wide coverage.
- Search performance displays clicks, impressions and average position from stored provider rows. These values are not a substitute for live SERP rank tracking.

## Data-source connection work still required
This phase creates the dashboard and storage contract. Real provider ingestion requires:
1. Google Search Console OAuth/API authorization for the verified `https://www.almcp.com/` property.
2. GA4 Data API authorization and the correct GA4 property ID.
3. Bing Webmaster API key / site verification for the canonical site property.
4. Yandex Webmaster API authorization if the account and API scope permit it.

Secrets must be stored server-side only. Do not store OAuth refresh tokens or API keys in the public database or browser bundle. Never commit credentials.

## Sync policy
- Google/Bing search performance is daily reporting data with provider-specific delays, not second-by-second ranking.
- GA4 real-time traffic can be a separate near-real-time data stream.
- URL inspection is rate-limited and should run in batches.
- AI visibility is a scheduled, reproducible prompt sample with prompt, platform, locale, market, timestamp, cited URLs and response evidence.
- Every sync must log provider, status, row counts, timestamps and actionable errors.
- A successful URL submission (including IndexNow) must never be displayed as proof of indexing.

## Next implementation steps
1. Validate this dashboard and migration through CI without applying the migration to production.
2. Apply the migration only after CI passes and review is complete.
3. Add server-side provider connection and sync endpoints, with explicit connection-state visibility.
4. Connect official Google/Bing/GA4 data sources and backfill available reporting history.
5. Add keyword target management and AI prompt management controls.
6. Add scheduled syncs only after one manual sync per provider passes acceptance.

## Acceptance
- Admin can open the dashboard; non-admin roles cannot see the navigation entry and cannot read the tables.
- Existing CRM roles and website analytics collection remain unchanged.
- No provider data is fabricated.
- Dashboard labels data origin and freshness.
- Existing product, content, quote, order and finance modules are unaffected.
