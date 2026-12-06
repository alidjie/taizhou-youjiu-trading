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

import type { CmsMarketingBlock } from "../../../lib/cms";

export async function persistProductDraft<TProduct extends { id: string }, TPrices extends object>(
  req: CRMRequest,
  input: {
    product: TProduct;
    prices: TPrices;
    isUpdate: boolean;
    role: string;
    userId: string;
    factoryId: string;
    folderName: string;
    modelCode: string;
    heroImage: string | null;
    gallery: string[];
    websiteBlocks: CmsMarketingBlock[];
  },
): Promise<{ marketingBlocks: CmsMarketingBlock[] }> {
  const { product, prices, isUpdate, role, userId, factoryId, folderName, modelCode, heroImage, gallery, websiteBlocks } = input;
  const id = product.id;

  if (isUpdate) {
    const patch = { ...product } as Record<string, unknown>;
    delete patch.id;
    await req("products?id=eq." + encodeURIComponent(id), {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
    });
    await req("crm_product_prices?on_conflict=product_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ ...prices, product_id: id, factory_id: factoryId, updated_by: userId }),
    });
  } else {
    const createdId = await req<string>("rpc/crm_create_product_with_prices", {
      method: "POST",
      body: JSON.stringify({ p_product: product, p_prices: prices }),
    });
    if (createdId !== id) {
      throw new Error("产品已提交，但数据库返回的产品 ID 与当前记录不一致；为防止跳转到错误详情页，已中止后续操作。");
    }
  }

  if (role !== "factory") {
    const folderRows = await req<Array<{ id: string }>>(
      "crm_media_folders?select=id&product_id=eq." + encodeURIComponent(id) + "&limit=1",
    );
    let folderId = folderRows[0]?.id;
    if (!folderId) {
      const created = await req<Array<{ id: string }>>("crm_media_folders?select=id", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ product_id: id, folder_name: folderName, model_code: modelCode || null }),
      });
      folderId = created[0]?.id;
    }
    if (folderId) {
      const mediaUrls = Array.from(new Set(
        [heroImage, ...gallery, ...websiteBlocks.map((block) => block.content.image_url || "")]
          .filter((url): url is string => Boolean(url && url.startsWith("https://img.almcp.com/"))),
      ));
      for (const url of mediaUrls) {
        const assets = await req<Array<{ id: string }>>(
          "crm_media_assets?select=id&public_url=eq." + encodeURIComponent(url) + "&limit=1",
        );
        if (assets[0]) {
          await req("crm_media_assets?id=eq." + encodeURIComponent(assets[0].id), {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ folder_id: folderId, image_role: url === heroImage ? "hero" : "detail" }),
          });
        }
      }
    }
  }

  const marketingBlocks = websiteBlocks.map((block, index) => ({ ...block, sort_order: index }));
  await req("rpc/crm_save_product_website_draft", {
    method: "POST",
    body: JSON.stringify({ p_product_id: id, p_marketing_blocks: marketingBlocks }),
  });
  return { marketingBlocks };
}
