# YOUJIU CRM Unified Website Administration

## Decision

CRM becomes the single authenticated administration entry point for the YOUJIU website. The public website remains a separate presentation layer and continues to read approved/published records from the existing Supabase content model and media delivery layer.

This is a consolidation of administration, permissions, and publishing workflows—not a rewrite of the public website and not a second copy of content data.

## Existing system inventory (verified against main and the live database)

- CRM entry: `/crm`; authentication and roles are provided by `CRMAuthProvider` and `crm_user_profiles`.
- Existing CRM modules: dashboard, customers, AI prospect pool, products, quotes, orders, trade documents, accounts, branding, password.
- Legacy CMS entry: `/admin`; it has a separate client-side session key (`youjiu-cms-session`) and a separate admin dashboard.
- Legacy CMS features: site page copy (`site_content`), Blog, FAQ review/publishing, image migration, website visitor monitoring, public inquiry inbox, and product administration.
- Separate translation entry: `/admin/translations`.
- CRM already has a product workspace, product website-content review/publishing workflow, product media tools, and shared R2 media library.
- The live database contains existing content that must be preserved: 8 Blog records, 24 FAQ records, 15 page-copy records, 20 translation records, and 85 CRM media assets at the time of audit.
- The current CMS administrator and the active CRM administrator resolve to the same Supabase user ID. This makes shared CRM authentication feasible without creating a second user identity.
- Public Blog/FAQ/product pages are independent of the admin route and must remain available throughout the migration.

## Target administration navigation

1. Dashboard
2. Customers & follow-ups
3. AI overseas prospect pool
4. Products
5. Website administration
   - Page copy / site content
   - Blog
   - FAQ
   - Translation management
   - Media library / legacy image migration
   - Website inquiries
   - Visitor analytics
   - SEO / sitemap / publication checks
6. Quotes
7. Orders
8. Trade documents
9. Accounts and roles
10. Branding / company settings
11. Track Order customer portal security alerts
12. Password and security

Product authoring remains in the CRM Products module; Website Administration provides the unified content operations entry point and links back to Products rather than introducing a second product editor.

## Permissions

- Admin: full website content administration, publishing, translation publication, media management, inquiry assignment/conversion, and SEO settings.
- Sales: read website content and relevant website inquiries; draft/edit permissions may be enabled selectively after review. No unrestricted publish permission by default.
- Factory: no website administration access.
- Website public routes continue to expose published content only.
- Do not expose private CRM fields, supplier costs, margins, internal notes, credentials, or unpublished content through public APIs.
- Existing `cms_admins` authorization must be reconciled with CRM roles before removing legacy routes. The first integration uses the current authenticated CRM token; it does not weaken database RLS.

## Delivery phases

### Phase 1 — Unified CRM entry (started in this branch)

- Add an admin-only Website Administration module to CRM.
- Embed the existing Blog, FAQ, image migration, and visitor components under the CRM session.
- Add a CRM-native page-copy editor backed by the existing `site_content` table.
- Move multilingual translation management into the CRM session and navigation.
- Add a website inquiry inbox with status updates and idempotence checks before conversion into CRM customer records.
- Keep the legacy CMS routes available as a rollback path while parity is verified.

### Phase 2 — Complete CMS parity

- Shared R2 media picker is now implemented for Blog cover/body content, FAQ answers, and page-copy JSON; authenticated browser acceptance remains pending. Do not create another image store.
- A partial unique-index migration now enforces one CRM customer per non-null `source_inquiry_id`; the conversion UI handles concurrent duplicate-key responses. The migration is drafted only and has not been applied. Preserve the original inquiry record and source relationship.
- Add website settings, navigation/footer content, SEO metadata, sitemap controls, publication scheduling, preview, and publication history where supported by existing data.
- Reuse the existing product workflow; do not duplicate product records or overwrite product content.

### Phase 3 — Authentication and authorization consolidation

- A draft RLS migration moves CMS content authorization to the active CRM `admin` role, updates translation/media/workflow policies, and retains `cms_admins` for rollback. It has not been applied; verify all policy dependencies and run role-based acceptance before production.
- Ensure all website write actions are performed by active authorized CRM users.
- Retire the CMS-specific session mechanism only after every function has a CRM equivalent.
- Keep backward-compatible routes during a controlled transition.

### Track Order integration (included in the unified release)

- `/about` is now the customer Track Order portal and the public navigation label is Track Order; the route is `noindex` and retains its existing URL.
- Customer login uses the order-level Commercial Invoice No. and the password sent to the registered work email. Initial login forces a password change.
- The portal shows customer-approved progress updates only, order items, customer-visible payment milestones, and whitelisted shipping fields; internal CRM notes, payment references, costs, and supplier data are excluded.
- Three failed logins trigger a 30-minute lockout. A single-use reset link expires after 30 minutes; reset requests are rate-limited and previous unused links are invalidated.
- Sessions use HttpOnly/Secure/SameSite cookies, HMAC signatures, and credential-version checks so password changes revoke previous sessions.
- CRM order details show the canonical Commercial Invoice No., allow credential issuance, manage payment milestones, and poll security events for desktop/mobile alerts. Sales-owner email alerts use the owner email stored in CRM.
- First-login password change is enforced by the session API itself; order, payment, shipping, and recommendation data are not returned until the customer changes the initial password.
- Only CRM administrators can change order status or delete orders. Sales users can update delivery progress and customer-visible updates on their own orders; the database trigger enforces the status restriction.
- New migrations: `20261209150648_track_order_payment_ledger.sql` (payment ledger and customer-visible progress flag), `20261209150652_track_order_atomic_password_reset.sql` (single-use reset transaction), `20261209150656_crm_order_status_admin_only.sql` (database-enforced admin-only order status changes and delete permissions), and `20261209150659_track_order_password_changed_event.sql` (allows the `password_changed` audit event emitted by the password-change API). These migrations are drafted only and must be applied in order after review.
- Required Vercel server environment variables: `SUPABASE_SERVICE_ROLE_KEY`, `TRACK_ORDER_SESSION_SECRET`, `TRACK_ORDER_TOKEN_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`; existing `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must remain configured. Verify the Resend sender domain before enabling customer emails.

### Phase 4 — Retirement and verification

- Redirect `/admin` and `/admin/translations` to CRM Website Administration only after feature parity and access checks pass.
- Remove obsolete CMS-only UI code after the rollback window.
- Verify all existing Blog, FAQ, site copy, translations, media references, SEO metadata, and publication states remain intact.
- Verify public home, products, Blog, FAQ, contact/inquiry, sitemap, robots, and multilingual routes.
- Deploy through Preview first; production release requires a separate verified deployment and must not be inferred from a successful build.

## Release migration order

1. `202612080001_track_order_unified_invoice.sql` — canonical Commercial Invoice No., portal credential/reset/security tables, lockout RPC.
2. `20261209150638_unique_inquiry_customer_link.sql` — one CRM customer per website inquiry.
3. `20261209150643_crm_admin_role_content_policies.sql` — CRM admin role replaces legacy CMS membership checks while retaining `cms_admins`.
4. `20261209150648_track_order_payment_ledger.sql` — payment milestones and customer-visible progress control.
5. `20261209150652_track_order_atomic_password_reset.sql` — atomic one-time password reset.
6. `20261209150656_crm_order_status_admin_only.sql` — administrator-only order status changes and order deletion.
7. `20261209150659_track_order_password_changed_event.sql` — allowlist the `password_changed` security audit event.

Migration 0001 is already reflected in the live schema; do not rerun it. Apply pending migrations 0002–0007 only after reviewing current live schema and confirming migration 0001 is already applied or safely idempotent. Back up database first. Do not run duplicate data backfills blindly.

## Non-negotiable safeguards

- No content table recreation, destructive data migration, bulk rewriting, or media deletion as part of this consolidation.
- No change to public URL structure, canonical URLs, sitemap URLs, or published content IDs without a separate migration plan.
- No direct production deployment from an unverified branch.
- A successful build is not functional acceptance. Test create/edit/save/draft/publish/unpublish, image selection, permissions, and public rendering.
- The legacy CMS is not considered retired until the CRM version passes the complete acceptance checklist.

## Phase 1 acceptance checklist

- [ ] CRM admin sees Website Administration; sales and factory do not.
- [ ] CRM admin can select existing R2 assets in Blog cover/body, FAQ answer, and page-copy editors without uploading duplicate files.
- [ ] CRM admin session loads Blog records and can create/edit/save/publish safely.
- [ ] CRM admin session loads FAQ records and can review/publish safely.
- [ ] Page copy can be edited, saved, published, and unpublished.
- [ ] Translation management loads, translates, saves drafts, and publishes using the CRM access token.
- [ ] Website inquiry inbox loads, updates status, and converts an inquiry to a CRM customer without duplicate conversion.
- [ ] Image migration and visitor monitoring load with the CRM access token.
- [ ] Existing CRM Products remains unchanged and reachable.
- [ ] Track Order login, first-login password change (including API-level data withholding), lockout, reset request, single-use reset confirmation, session revocation, order progress, payments, shipping fields, and recommended product links pass end-to-end tests.
- [ ] Sales users cannot change order status or delete orders through either CRM UI or direct API; administrators retain those permissions.
- [ ] CRM payment milestones appear correctly in the customer portal; internal payment references and internal progress updates are never exposed.
- [ ] CRM security alerts appear for the assigned sales owner/admin and email notifications are delivered to the CRM owner email.
- [ ] No public page, SEO URL, or published content is changed by the integration.
- [ ] Legacy CMS remains available until later phases are accepted.


### Resend diagnostic test (completed and removed)

- `POST /api/crm/admin/test-email` requires a valid CRM Bearer access token and an active `admin` role. Sales and factory roles are rejected.
- Request body must be `{"confirm":"SEND_TEST_EMAIL"}`; recipient is hard-coded to `alidjie@gmail.com` and cannot be overridden by the request.
- Sends one diagnostic email using the configured `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Response includes the Resend message ID and configured From value when accepted.
- The CTA opens `https://www.almcp.com/about` only. It is explicitly not a password-reset URL; no order, credential, or reset token is created.
- Acceptance result: the user confirmed the administrator-only test email was sent successfully to `alidjie@gmail.com` using the verified `inquiry@almcp.com` sender.
- The temporary diagnostic endpoint and CRM button were removed after the successful test to avoid retaining an unnecessary mail-sending surface. Future email tests should use a controlled operational test workflow, not a permanent diagnostic button.


### Production Supabase migration execution — 2026-12-09

- The user explicitly authorized execution of the six pending migrations. All six were applied successfully in order through the Supabase migration interface.
- Supabase recorded applied versions: `20261209150638`, `20261209150643`, `20261209150648`, `20261209150652`, `20261209150656`, and `20261209150659`.
- Repository migration filenames were aligned to those exact recorded versions to prevent a later CLI push from attempting to replay the same schema changes.
- Read-only verification confirmed the unique inquiry index, payment ledger table, customer-visible order update field, atomic password-reset RPC, admin-only order-status trigger, and the `password_changed` event constraint.
- Existing records were not deleted or rewritten by these migrations. The database currently contains no Track Order orders/credentials, so customer portal end-to-end behavior still requires a controlled test order.
