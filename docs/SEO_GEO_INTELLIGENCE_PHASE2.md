# SEO & GEO Intelligence — Phase 2: IndexNow and AI visibility controls

## IndexNow URL notifications
- Server-only secret: `INDEXNOW_API_KEY` (8–128 hexadecimal/dash characters).
- Public key verification file: `https://www.almcp.com/indexnow-key/{key}`.
- Admin-only submission endpoint: `POST /api/crm/seo/indexnow`.
- Only HTTPS URLs on `www.almcp.com` are accepted; maximum 100 unique URLs per request.
- Submissions are sent to the shared IndexNow endpoint. Participating engines can share the notification.
- HTTP 200/202 means the notification was received, not that the URL was crawled or indexed.
- Each submission is written to `crm_seo_sync_logs`; failed upstream submissions are logged.

## Bing Webmaster API
The Bing Webmaster API credentials and ingestion remain a separate integration. Do not use legacy SOAP/POX endpoints: Microsoft documents their retirement on 31 August 2026 and directs integrations to the REST API. The official API key is user-scoped and must be stored only in a server-side Vercel Production secret. Before enabling ingestion, confirm the current REST API reference and response schema. The dashboard must not display fabricated metrics.

## AI answer-engine visibility
ChatGPT Search, Gemini, Perplexity and Copilot visibility is not a conventional webmaster ranking feed. Store reproducible prompt samples with platform, locale, target market, timestamp, response evidence, cited URLs, brand mention and domain citation. Label observations as sampled checks and do not imply comprehensive coverage or guaranteed rankings.

## Rollout
1. Add `INDEXNOW_API_KEY` to Vercel Production and redeploy.
2. Verify the public key file returns HTTP 200 and exact plain-text key.
3. Submit a small batch of published product/blog/FAQ URLs from the CRM.
4. Confirm IndexNow response and sync log; separately verify crawl/index state in each webmaster console.
5. Add publish-event automation only after manual acceptance.
6. Implement Bing REST API ingestion and Yandex OAuth after credentials and official endpoint schemas are verified.
