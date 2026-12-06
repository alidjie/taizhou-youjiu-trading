import type { CRMProfile } from "../auth/CRMAuthProvider";

export type CRMProduct = {
  id: string; slug: string; name: string; model_code: string | null; category: string;
  factory_id: string | null; image: string | null; hero_image: string | null;
  published: boolean; updated_at: string; short_description?: string | null; description?: string | null;
  gallery?: string[]; features?: string[]; certifications?: string[]; seo_title?: string | null; seo_description?: string | null;
  featured?: boolean; sort_order?: number; specifications?: Record<string, string>; custom_attributes?: Record<string, unknown>;
};
export type CRMProductPrice = {
  product_id: string; factory_id: string; skd_price_usd: number | null; skd_price_cny: number | null;
  ckd_price_usd: number | null; ckd_price_cny: number | null; packing_quantity_40hq: number | null;
};
export type CRMFactory = { id: string; factory_code: string; name: string; status: string };
export type CRMWebsiteRecord = {
  product_id: string; draft_content: Record<string, unknown> | null; is_published: boolean;
  published_at: string | null; draft_updated_at: string;
};
export type CRMAttributeDefinition = {
  id: string; factory_id: string | null; field_key: string; label: string;
  data_type: "text" | "number" | "select"; options: string[]; is_required: boolean; sort_order: number;
};
export type CRMPublicationHistory = {
  id: string; product_id: string; action: string; status: string; created_at: string;
  details?: Record<string, unknown>;
};

type CRMRequest = <T>(path: string, init?: RequestInit) => Promise<T>;

export async function loadProductWorkspace(req: CRMRequest, profile: CRMProfile) {
  const [products, prices, publicPrices, factories, attributes, websiteRecords] = await Promise.all([
    req<CRMProduct[]>("products?select=*&order=created_at.desc&limit=2000"),
    req<CRMProductPrice[]>("crm_product_prices?select=product_id,factory_id,skd_price_usd,skd_price_cny,ckd_price_usd,ckd_price_cny,packing_quantity_40hq&limit=2000"),
    profile.role === "factory"
      ? Promise.resolve([])
      : req<Array<{ id: string; product_id: string; price_basis: string; currency: string; unit_price: number; min_order_quantity: number; status: string; is_active: boolean }>>("crm_public_quote_prices?select=id,product_id,price_basis,currency,unit_price,min_order_quantity,status,is_active&limit=4000"),
    req<CRMFactory[]>("crm_factories?select=id,factory_code,name,status&order=name"),
    req<CRMAttributeDefinition[]>("crm_product_attribute_definitions?select=*&order=factory_id.asc,sort_order.asc&limit=500"),
    req<CRMWebsiteRecord[]>("product_website_content?select=product_id,draft_content,is_published,published_at,draft_updated_at&limit=2000"),
  ]);
  let publicationHistory: CRMPublicationHistory[] = [];
  if (profile.role === "admin") {
    try {
      publicationHistory = await req<CRMPublicationHistory[]>("product_publication_history?select=id,product_id,action,status,created_at,details&order=created_at.desc&limit=30");
    } catch {
      publicationHistory = [];
    }
  }
  return { products, prices, publicPrices, factories, attributes, websiteRecords, publicationHistory };
}
