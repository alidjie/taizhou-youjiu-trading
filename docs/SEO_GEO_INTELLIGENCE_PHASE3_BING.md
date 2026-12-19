# SEO & GEO Intelligence — Phase 3: Bing Webmaster REST integration

## Scope
- Uses Bing Webmaster's JSON/HTTP REST protocol, not the retired SOAP or POX protocols.
- Reads the verified-site list with `GetUserSites`.
- Allows an active CRM administrator to bind only the verified HTTPS `almcp.com` property.
- Reads daily site-level clicks and impressions with `GetRankAndTrafficStats`.
- Stores daily totals in `crm_seo_search_performance` with a stable source hash for idempotent upserts.
- Stores sync results in `crm_seo_sync_logs` and connection metadata in `crm_seo_integrations`.
- The API key is read only from the server-side `BING_WEBMASTER_API_KEY` environment variable. It is never returned to the browser or written to the database.

## API behavior
- Endpoint base: `https://ssl.bing.com/webmaster/api.svc/json`.
- Requests use the JSON/HTTP protocol and the API key query parameter required by Bing Webmaster.
- Supported actions:
  - `GET /api/crm/seo/bing`: administrator-only credential and verified-site check.
  - `POST /api/crm/seo/bing` with `action=bind`: bind an account-verified `almcp.com` property.
  - `POST /api/crm/seo/bing` with `action=sync`: import daily site-level traffic rows.
- This first integration intentionally imports only daily site totals. Query/page-level reporting will be added only after response schemas are validated against the live account; no fabricated query or page data is generated.

## Production acceptance
1. Confirm `BING_WEBMASTER_API_KEY` exists in Vercel Production.
2. Open CRM → SEO & GEO Intelligence as an active administrator.
3. Click “检查连接”; confirm Bing returns the account's verified sites.
4. Bind the exact HTTPS `almcp.com` site property shown by Bing.
5. Run “同步官方数据”.
6. Confirm the Bing connection status, sync log and daily clicks/impressions rows in the dashboard.

## Official references
- Bing Webmaster API overview: https://learn.microsoft.com/en-us/bingwebmaster
- API access and API key generation: https://learn.microsoft.com/bingwebmaster/getting-access
- Bing's JSON/HTTP REST migration notice: https://www.bing.com/webmasters/help/?topicid=s0appox01

The legacy SOAP and POX protocols were scheduled for retirement on 31 August 2026. This integration uses the JSON/HTTP REST protocol.
