type CRMRequest = <T>(path: string, init?: RequestInit) => Promise<T>;

export type ProductWorkspaceData<TProduct, TPrice, TPublicPrice, TFactory, TAttribute, TWebsite, THistory> = {
  products: TProduct[];
  prices: TPrice[];
  publicQuotePrices: TPublicPrice[];
  factories: TFactory[];
  attributeDefinitions: TAttribute[];
  websiteRecords: TWebsite[];
  publicationHistory: THistory[];
};

export async function loadProductWorkspace<TProduct, TPrice, TPublicPrice, TFactory, TAttribute, TWebsite, THistory>(
  req: CRMRequest,
  role: string,
): Promise<ProductWorkspaceData<TProduct, TPrice, TPublicPrice, TFactory, TAttribute, TWebsite, THistory>> {
  const [products, prices, publicQuotePrices, factories, attributeDefinitions, websiteRecords] = await Promise.all([
    req<TProduct[]>("products?select=*&order=created_at.desc&limit=2000"),
    req<TPrice[]>("crm_product_prices?select=product_id,factory_id,skd_price_usd,skd_price_cny,ckd_price_usd,ckd_price_cny,packing_quantity_40hq&limit=2000"),
    role === "factory"
      ? Promise.resolve([] as TPublicPrice[])
      : req<TPublicPrice[]>("crm_public_quote_prices?select=id,product_id,price_basis,currency,unit_price,min_order_quantity,status,is_active,approved_at&limit=4000"),
    req<TFactory[]>("crm_factories?select=id,factory_code,name,status&order=name"),
    req<TAttribute[]>("crm_product_attribute_definitions?select=*&order=factory_id.asc,sort_order.asc&limit=500"),
    req<TWebsite[]>("product_website_content?select=product_id,draft_content,is_published,published_at,draft_updated_at&limit=2000"),
  ]);

  let publicationHistory: THistory[] = [];
  if (role === "admin") {
    try {
      publicationHistory = await req<THistory[]>(
        "product_publication_history?select=id,product_id,action,status,created_at,details&order=created_at.desc&limit=30",
      );
    } catch {
      publicationHistory = [];
    }
  }

  return { products, prices, publicQuotePrices, factories, attributeDefinitions, websiteRecords, publicationHistory };
}
