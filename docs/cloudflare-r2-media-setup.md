# Cloudflare R2 configuration for YOUJIU

Create an R2 bucket: `youjiu-media`. Bind custom domain `img.almcp.com` in R2 bucket settings.

Vercel project environment variables (server-side only; do not prefix NEXT_PUBLIC_):
- `R2_ACCOUNT_ID`
- `R2_BUCKET_NAME` (youjiu-media)
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_PUBLIC_URL` (https://img.almcp.com)

The planned uploader uses server-side authorization and temporary signed PUT URLs. No secret is ever sent to browser code. Before enabling uploads, configure admin-only issuance of signed upload URLs and file type/size validation; public CDN read access is intended only for approved media assets.

Suggested object-key namespaces: `products/<sku>/<uuid>.webp`, `content/blog/<uuid>.webp`, `content/seo/<uuid>.webp`, `ai-generated/<uuid>.webp`.
