# YOUJIU CRM Inquiry AI Auto Reply

## Scope
- The CRM Website Inquiries module includes an admin-only AI Knowledge Base tab.
- Administrators can create, edit, approve, archive/delete knowledge and import published website FAQs as drafts.
- Only knowledge rows with status `approved` are eligible for retrieval.
- The inquiry endpoint performs spam review first. Spam, suspicious, or unreviewed inquiries are not eligible for substantive AI auto-replies.
- Auto-reply is disabled by default in `crm_inquiry_ai_settings`.

## Provider and cost controls
- Uses Cloudflare Workers AI with `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN`, and optional `INQUIRY_AI_MODEL`.
- Default model: `@cf/zai-org/glm-4.7-flash`.
- No OpenAI fallback. Provider errors, quota exhaustion, timeout, or malformed model output stop AI generation and mark the inquiry for human follow-up.
- If enabled, the separate fixed receipt acknowledgement may be sent when substantive AI generation is unavailable; this acknowledgement contains no product, price, delivery, or warranty claims.
- No AI-generated reply is sent unless the inquiry passes the existing spam classifier, has status `clean`, and the generated confidence reaches the administrator threshold (default 85%).

## Knowledge governance
- FAQ import creates drafts only; an administrator must review and approve them.
- Knowledge must contain verified facts. Do not enter unapproved prices, stock, production schedules, certifications, warranty promises, or contract terms.
- The model is instructed to treat customer text as untrusted and to answer only from approved knowledge.
- If retrieved knowledge does not answer the question, the model should request clarification and hand off to sales. It must not invent facts.

## Required environment
- `SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (server only)
- `SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_AI_TOKEN`
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` (verified sender recommended)

## Rollout checklist
1. Apply migration `202612200001_crm_website_inquiry_inbox_antispam.sql` and `202612200002_crm_inquiry_ai_knowledge_auto_reply.sql`.
2. Deploy the CRM inquiry inbox and AI API.
3. Import published FAQs as drafts and manually approve accurate answers.
4. Add verified product specifications, CKD/SKD information, MOQ, packaging, payment, shipping, warranty, and after-sales policies. Only add terms the business has confirmed.
5. Test with auto-reply disabled; verify spam and human-handoff cases.
6. Enable auto-reply for a small controlled test only after successful end-to-end email delivery.
7. Review sent replies and failed attempts before expanding use.

## Data handling
- Customer inquiry data is sent to Cloudflare Workers AI only for classification and response generation when configured and enabled.
- Knowledge and inquiry audit records remain in Supabase.
- Customer inquiries are not discarded when AI fails.
