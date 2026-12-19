# SEO & GEO Intelligence — Yandex Webmaster API v4

## Scope
- Adds an administrator-only Yandex Webmaster connector to CRM → SEO & GEO Intelligence.
- Accepts a Yandex OAuth token only through the authenticated CRM server API.
- Validates the token by calling `GET /v4/user` and lists sites through `GET /v4/user/{user-id}/hosts`.
- Allows binding only a verified `almcp.com` / `www.almcp.com` site.
- Imports daily all-query totals for the latest 90-day available window: impressions (`TOTAL_SHOWS`), clicks (`TOTAL_CLICKS`) and average display position (`AVG_SHOW_POSITION`).
- Uses the existing `crm_seo_search_performance`, `crm_seo_integrations`, and `crm_seo_sync_logs` tables.
- Encrypts the OAuth token with the existing `SEO_TOKEN_ENCRYPTION_KEY` using AES-256-GCM. Plaintext token is not stored or returned.

## Credential setup
1. Register an application in Yandex OAuth.
2. Enable the Yandex Webmaster read-only permission(s) required for site and search-query statistics.
3. Obtain an OAuth token for the Yandex account that owns or has verified access to almcp.com.
4. In CRM → SEO & GEO Intelligence, paste the token into the Yandex connector and click “验证并安全保存 Token”.
5. Select the verified HTTPS almcp.com site, bind it, then run the first sync.

Never paste the token into chat, email, issue comments, or source code. The CRM sends it over HTTPS to the administrator-only API, validates it, encrypts it on the server, and clears the browser input after successful connection.

## Data and limits
- The first phase stores daily site-wide totals, not fabricated query-level or page-level rankings.
- Query-level popular search reports and indexing history can be added after validating live account permissions and response shapes.
- Yandex Webmaster may return no data for dates outside its available reporting window. Empty results are recorded as a successful zero-row read only when the API itself returns a valid response.
- A token revoked or expired by Yandex must be reconnected by an administrator.

## API references
- Yandex Webmaster API v4: https://yandex.com/dev/webmaster/
- User's sites: https://yandex.com/dev/webmaster/doc/en/reference/hosts
- All search-query history and indicators: https://yandex.com/dev/webmaster/doc/en/reference/host-search-queries-history-all
- Yandex OAuth code flow: https://yandex.com/dev/id/doc/en/codes/code-url

## Scheduled reporting
- The existing daily 09:00 Asia/Shanghai cron now fans out to Google Search Console, GA4, Bing Webmaster, and Yandex Webmaster.
- Bing and Yandex are skipped cleanly until a verified site is bound; a missing optional provider does not block the other providers.
- Scheduled provider failures are recorded in `crm_seo_sync_logs` and the corresponding integration status. The scheduler reuses the existing single Vercel Cron schedule; no additional schedule is created.
