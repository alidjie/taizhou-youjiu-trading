# YOUJIU CRM – WhatsApp Cloud API deployment

This integration uses Meta's official WhatsApp Business Platform Cloud API. It does not use WhatsApp Web automation or unofficial personal-account libraries.

## Required Vercel environment variables

Set these as server-side variables (never prefix them with NEXT_PUBLIC_):

| Variable | Purpose |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | Meta System User access token with WhatsApp permissions |
| `WHATSAPP_APP_SECRET` | Meta App Secret; verifies X-Hub-Signature-256 |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Private random string used only for webhook subscription verification |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Business phone-number ID |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | WhatsApp Business Account (WABA) ID |
| `WHATSAPP_GRAPH_API_VERSION` | Graph API version, currently set to `v27.0` |

Configure Preview first for testing, then Production after acceptance. Do not paste tokens or secrets into CRM records, GitHub issues, source code, or chat messages.

## Meta setup checklist

1. In Meta Business Portfolio, confirm the business owns or has access to the WhatsApp Business Account and business phone number.
2. In Meta for Developers, create/use a Business app and add the WhatsApp product.
3. Create a System User in Business Settings, assign the WABA and phone-number assets, and generate a token with the required `whatsapp_business_messaging` and `whatsapp_business_management` permissions.
4. Copy the WABA ID, Phone Number ID, App Secret and access token into the Vercel environment variables above.
5. Set the webhook callback URL to `https://crm.almcp.com/api/webhooks/whatsapp`.
6. Set the webhook verify token to the exact value stored in `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
7. Subscribe the WhatsApp Business Account webhook field `messages`; delivery/read/failure status updates are delivered through this field as well.
8. Register the business phone number for Cloud API if Meta onboarding has not already completed registration and two-step verification.
9. In YOUJIU CRM > 多渠道消息中心, an administrator clicks **验证 Meta 账号**, then **同步已批准模板**.
10. Only after webhook verification, real inbound/outbound test, and permission checks pass should an administrator click **管理员启用发送**.

## Implemented server endpoints

- `POST /api/crm/whatsapp/verify`: admin-only provider connectivity check; records public account metadata. Does not enable sending.
- `POST /api/crm/whatsapp/enable`: explicit admin-only sending enablement; rechecks Meta phone-number access.
- `POST /api/crm/whatsapp/templates/sync`: imports Meta templates; only Meta `APPROVED` templates become active in CRM.
- `POST /api/crm/whatsapp/consent`: admin-only, evidence-backed opt-in / opt-out record.\n- `GET /api/crm/whatsapp/inbox`: permission-filtered inbound WhatsApp inbox for CRM admins and assigned sales owners.
- `GET /api/webhooks/whatsapp`: Meta webhook challenge verification.
- `POST /api/webhooks/whatsapp`: validates Meta HMAC SHA-256 signature, deduplicates events, stores inbound messages and updates delivery/read/failure statuses.
- `POST /api/crm/messages/dispatch`: shared CRM permission gateway; WhatsApp Cloud API dispatch is available only when the channel is connected and explicitly enabled.

## Sending policy enforced by the server

- A free-form text reply is allowed only within 24 hours of the customer's latest inbound WhatsApp message.
- Outside that service window, an active Meta-approved template is required.
- Proactive prospecting requires a recorded WhatsApp opt-in with traceable evidence and an approved template.
- Recipient must exactly match the WhatsApp number saved on the CRM customer or qualified, claimed prospect.
- Existing CRM owner, lead approval/claim, order ownership, blacklist and role checks remain in force.
- A Meta API acceptance response is recorded as `sent`; final `delivered`, `read`, or `failed` status is set only from webhook receipts.
- Unknown inbound contacts are saved in the WhatsApp inbox for later CRM matching; they are not automatically promoted into approved sales leads.

## Production safety

Real sending remains disabled until an administrator completes account verification and explicit enablement. Keep Meta test phone numbers and real customer phone numbers separate during testing. Use a test recipient first, and do not send marketing messages without the required opt-in evidence.
