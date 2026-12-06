/* eslint-disable @typescript-eslint/no-explicit-any -- existing workflow payloads use dynamic Supabase JSON; validated by runtime guards */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import ProductMarketingSections from "../ProductMarketingSections";
import ProductBulkTools from "./ProductBulkTools";
import MediaSeoManager from "./MediaSeoManager";
import MediaLibrary from "./MediaLibrary";
import ProductMediaPicker from "./ProductMediaPicker";
import PublicQuotePricingManager from "./PublicQuotePricingManager";
import ProspectPool from "./ProspectPool";
import type { CmsMarketingBlock } from "../../lib/cms";
import { convertImageToWebP } from "../../lib/image-upload";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const SESSION_KEY = "youjiu-cms-session";

type Role = "admin" | "sales" | "factory";
type Profile = { user_id:string; username:string; email:string; full_name:string; role:Role; factory_id:string|null; is_active:boolean; created_at?:string };
type Customer = { id:string; company_name:string; contact_name:string; email:string|null; phone:string|null; whatsapp:string|null; website:string|null; address:string|null; country:string; city:string|null; owner_id:string; status:"prospect"|"following"|"won"|"lost"; tags:string[]; notes:string|null; last_contacted_at:string|null; next_followup_at:string|null; created_at:string; updated_at:string };
type Followup = { id:string; customer_id:string; method:string; summary:string; followed_at:string; next_followup_at:string|null };
type Product = { id:string; slug:string; name:string; model_code:string|null; category:string; factory_id:string|null; image:string|null; hero_image:string|null; published:boolean; updated_at:string; short_description?:string|null; description?:string|null; gallery?:string[]; specifications?:Record<string,string>; features?:string[]; certifications?:string[]; custom_attributes?:Record<string,unknown>; featured?:boolean; sort_order?:number; seo_title?:string|null; seo_description?:string|null };
type ProductPrice = { product_id:string; factory_id:string; skd_price_usd:number|null; skd_price_cny:number|null; ckd_price_usd:number|null; ckd_price_cny:number|null; packing_quantity_40hq:number|null };
type PublicQuotePrice = { id:string; product_id:string; price_basis:"SKD_USD"|"CKD_USD"|"SKD_CNY"|"CKD_CNY"; currency:"USD"|"CNY"; unit_price:number; min_order_quantity:number; status:"pending"|"approved"|"rejected"; is_active:boolean; approved_at:string|null };
type ProductWebsiteRecord = { product_id:string; draft_content:{schema_version?:number;marketing_blocks?:CmsMarketingBlock[]}|null; is_published:boolean; published_at:string|null; draft_updated_at:string };
type Factory = { id:string; factory_code:string; name:string; status:string };
type AttributeDefinition = { id:string; factory_id:string|null; field_key:string; label:string; data_type:"text"|"number"|"select"; options:string[]; is_required:boolean; sort_order:number };
type Quote = { id:string; quote_no:string; customer_id:string; owner_id:string; status:string; total_usd:number; total_cny:number; valid_until:string|null; incoterm:string|null; loading_port:string|null; destination_port:string|null; payment_terms:string|null; delivery_terms:string|null; packaging_terms:string|null; warranty_terms:string|null; remarks:string|null; seller_snapshot:Record<string,unknown>; buyer_snapshot:Record<string,unknown>; branding_snapshot:Record<string,unknown>; created_at:string; updated_at:string };
type QuoteItem = { id:string; quote_id:string; product_id:string|null; factory_id:string|null; line_no:number; model_code:string|null; product_name:string; description:string|null; price_basis:string; quantity:number; packing_quantity:number|null; unit_price:number; line_total:number; product_snapshot:Record<string,unknown>; image_url:string|null };
type QuoteEmailLog = { id:string; recipient:string; subject:string; method:string; sent_at:string; body:string|null; metadata:Record<string,unknown> };
type QuoteLineDraft = { id:string; product_id:string; price_basis:string; quantity:string };
type Order = { id:string; order_no:string; customer_id:string; status:string; total_usd:number; total_cny:number; order_date:string; expected_delivery_date:string|null; actual_delivery_date:string|null; delivery_progress:string|null; buyer_snapshot:{company_name?:string;contact_name?:string;country?:string} };
type OrderUpdate = { id:string; order_id:string; status:string|null; progress_description:string; expected_delivery_date:string|null; actual_delivery_date:string|null; created_at:string };
type Branding = { id:string; scope:"company"|"factory"; factory_id:string|null; logo_url:string|null; stamp_url:string|null; legal_name:string|null; address:string|null; telephone:string|null; email:string|null; website:string|null; bank_name:string|null; bank_address:string|null; beneficiary:string|null; account_number:string|null; swift_code:string|null; additional_bank_details:Record<string,unknown>; updated_at?:string };
type Doc = { id:string; document_type:string; document_no:string; status:string; document_date:string; order_id:string; header_fields:Record<string,unknown>; terms_fields:Record<string,unknown>; shipping_fields:Record<string,unknown>; declaration_fields:Record<string,unknown>; buyer_snapshot:Record<string,unknown>; seller_snapshot:Record<string,unknown>; order_snapshot:Record<string,unknown>; branding_snapshot:Record<string,unknown> };
type DocItem = { id:string; document_id:string; line_no:number; item_fields:Record<string,unknown> };
type Perf = { sales_user_id:string; username:string; full_name:string; order_total_usd:number; order_total_cny:number; order_count:number; customer_count:number; won_customer_count:number; conversion_rate:number };
type Module = "dashboard"|"customers"|"prospects"|"products"|"media-library"|"media-seo"|"quotes"|"orders"|"documents"|"accounts"|"branding"|"password";
const labels:Record<string,string> = { prospect:"潜在客户",following:"跟进中",won:"已成交",lost:"已流失",draft:"草稿",sent:"已发送",accepted:"已接受",rejected:"已拒绝",expired:"已过期",converted:"已转订单",quoted:"已报价",ordered:"已下单",production:"生产中",shipped:"已发货",completed:"已完成",cancelled:"已取消",final:"已确认" };
const roleLabels:Record<Role,string> = {admin:"管理员",sales:"销售员",factory:"工厂用户"};
const cats = [{value:"electric-motorcycles",label:"Electric Motorcycles"},{value:"electric-bicycles",label:"Electric Bicycles"},{value:"electric-motors",label:"Electric Motors"},{value:"suspension-systems",label:"Suspension Systems"}];
const websiteBlockOptions: Array<{value:CmsMarketingBlock["type"];label:string;hint:string}> = [
 {value:"story",label:"产品故事 / 技术介绍",hint:"产品定位、设计理念、技术路线；正文可分段编辑。"},
 {value:"image_text",label:"图文介绍",hint:"结构细节、工艺、材料、功能说明；支持 R2 图片上传。"},
 {value:"feature_grid",label:"核心优势卡片",hint:"每行填写：优势标题 | 具体说明；官网显示 2D 线性图标。"},
 {value:"spec_grid",label:"扩展参数图标卡片",hint:"每行填写：参数名称 | 参数值；官网显示 2D 线性图标。"},
 {value:"configuration",label:"可选配置方案",hint:"每行填写：配置项目 | 说明；必须注明需确认的选项。"},
 {value:"applications",label:"应用场景",hint:"每行填写：场景标题 | 对应使用价值。"},
 {value:"comparison_table",label:"对比参数表",hint:"表头填写：参数 | 本产品 | 对比项；仅填写可核实数据。"},
 {value:"supply_capability",label:"供应与交付能力",hint:"供应链介绍、MOQ、交期、检验、装柜量；可上传图片。"},
 {value:"faq",label:"采购 FAQ",hint:"每行填写：采购问题 | 经过核实的回答。"},
 {value:"video",label:"产品视频",hint:"支持 YouTube / Vimeo 视频链接，点击后加载。"},
 {value:"gallery",label:"产品图库",hint:"每行填写：图片说明 | Cloudflare R2 图片 URL。"},
 {value:"downloads",label:"下载资料",hint:"每行填写：文件名称 | 文件 URL。"},
 {value:"cta",label:"询盘行动区",hint:"产品专属询盘按钮，自动关联产品型号。"}
];
function ProductSpecIcon({label}:{label:string}){
 const key=label.toLowerCase();
 let shape=<><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></>;
 if(/motor|power|watt/.test(key))shape=<path d="M13 2 4 13h6l-1 9 11-13h-6l-1-7Z"/>;
 else if(/battery|voltage|capacity/.test(key))shape=<><rect x="4" y="6" width="15" height="12" rx="2"/><path d="M19 10h2v4h-2M11 8l-2 4h3l-1 4 4-6h-3l1-2"/></>;
 else if(/tire|wheel/.test(key))shape=<><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5m8 3h-5m-3 8v-5m-8-3h5"/></>;
 else if(/brake/.test(key))shape=<><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v3m8 5h-3m-5 8v-3m-8-5h3"/></>;
 else if(/speed/.test(key))shape=<><path d="M4 17a9 9 0 1 1 16 0"/><path d="m12 13 4-4M7 17h10"/></>;
 return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-lime-300/30 bg-lime-300/10"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 text-lime-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{shape}</svg></span>;
}
const cash=(n:number,c:"USD"|"CNY")=>new Intl.NumberFormat("en-US",{style:"currency",currency:c,maximumFractionDigits:2}).format(Number(n||0));
const d=(s:string|null|undefined)=>s?new Date(s).toLocaleDateString("zh-CN"):"—";
const slug=(s:string)=>s.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
const hdr=(token:string)=>({apikey:KEY,Authorization:"Bearer "+token,"Content-Type":"application/json"});

export default function CRMApp(){
 const pathname=usePathname();
 const router=useRouter();
 const [token,setToken]=useState(""),[userId,setUserId]=useState("");
 const [profile,setProfile]=useState<Profile|null>(null),[email,setEmail]=useState(""),[password,setPassword]=useState("");
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[authReady,setAuthReady]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [module,setModule]=useState<Module>("dashboard"),[drawer,setDrawer]=useState(false);
 const [customers,setCustomers]=useState<Customer[]>([]),[search,setSearch]=useState(""),[statusFilter,setStatusFilter]=useState("all");
 const [selected,setSelected]=useState<Customer|null>(null),[followups,setFollowups]=useState<Followup[]>([]);
 const [customerOpen,setCustomerOpen]=useState(false),[customerDraft,setCustomerDraft]=useState({company_name:"",contact_name:"",email:"",phone:"",whatsapp:"",website:"",address:"",country:"",city:"",notes:"",tags:""}),[customerEditOpen,setCustomerEditOpen]=useState(false),[customerEditDraft,setCustomerEditDraft]=useState({company_name:"",contact_name:"",email:"",phone:"",whatsapp:"",website:"",address:"",country:"",city:"",notes:"",tags:""}),[relatedQuotes,setRelatedQuotes]=useState<Quote[]>([]),[relatedOrders,setRelatedOrders]=useState<Order[]>([]),[relatedEmailLogs,setRelatedEmailLogs]=useState<QuoteEmailLog[]>([]);
 const [followupDraft,setFollowupDraft]=useState({method:"email",summary:"",next_followup_at:""}),[customerOwnerId,setCustomerOwnerId]=useState(""),[customerEditOwnerId,setCustomerEditOwnerId]=useState("");
 const [products,setProducts]=useState<Product[]>([]),[productPrices,setProductPrices]=useState<ProductPrice[]>([]),[publicQuotePrices,setPublicQuotePrices]=useState<PublicQuotePrice[]>([]),[factories,setFactories]=useState<Factory[]>([]),[attributeDefinitions,setAttributeDefinitions]=useState<AttributeDefinition[]>([]),[productSearch,setProductSearch]=useState(""),[productExactModel,setProductExactModel]=useState(""),[productPowerFilter,setProductPowerFilter]=useState(""),[productBatteryFilter,setProductBatteryFilter]=useState(""),[productFactoryFilter,setProductFactoryFilter]=useState(""),[productOpen,setProductOpen]=useState(false),[productMediaPicker,setProductMediaPicker]=useState<"hero"|"gallery"|null>(null);
 const [productWebsiteRecords,setProductWebsiteRecords]=useState<ProductWebsiteRecord[]>([]);
 const [productPublicationFilter,setProductPublicationFilter]=useState("all");
 const [publicationHistory,setPublicationHistory]=useState<Array<{id:string;product_id:string;action:string;status:string;created_at:string;details?:Record<string,unknown>}>>([]);
 const [schedulePanelOpen,setSchedulePanelOpen]=useState(false);
 const [productWebsiteBlocks,setProductWebsiteBlocks]=useState<CmsMarketingBlock[]>([]);
 const [newProductWebsiteBlockType,setNewProductWebsiteBlockType]=useState<CmsMarketingBlock["type"]>("story");
 const [productPreviewOpen,setProductPreviewOpen]=useState(false);
 const [aiCopyBusy,setAiCopyBusy]=useState(false),[aiCopyMessage,setAiCopyMessage]=useState("");
 const [aiKeywords,setAiKeywords]=useState("");const [aiReviewStatus,setAiReviewStatus]=useState("generated");
 const [workflow,setWorkflow]=useState<any>(null),[reviewNote,setReviewNote]=useState(""),[reviewLog,setReviewLog]=useState<any[]>([]),[workflowBusy,setWorkflowBusy]=useState(false);
 const [productDraft,setProductDraft]=useState({id:"",name:"",model_code:"",category:"electric-motorcycles",factory_id:"",short_description:"",description:"",hero_image:"",gallery_text:"",specifications_text:"",features_text:"",certifications_text:"",seo_title:"",seo_description:"",featured:false,sort_order:"0",skd_price_usd:"",skd_price_cny:"",ckd_price_usd:"",ckd_price_cny:"",packing_quantity_40hq:""});
 const [productCustomAttributes,setProductCustomAttributes]=useState<Record<string,unknown>>({});
 const [attributeOpen,setAttributeOpen]=useState(false),[attributeDraft,setAttributeDraft]=useState({factory_id:"",field_key:"",label:"",data_type:"text" as "text"|"number"|"select",options:"",is_required:false,sort_order:"0"});
 const [factoryOpen,setFactoryOpen]=useState(false),[factoryDraft,setFactoryDraft]=useState({factory_code:"",name:"",contact_name:"",email:"",phone:"",address:""});
 const [accountOpen,setAccountOpen]=useState(false),[accountDraft,setAccountDraft]=useState({username:"",email:"",full_name:"",password:"",role:"sales",factory_id:""});
 const [accountSearch,setAccountSearch]=useState(""),[accountRoleFilter,setAccountRoleFilter]=useState("all"),[editingAccount,setEditingAccount]=useState<Profile|null>(null),[editAccountDraft,setEditAccountDraft]=useState({username:"",email:"",full_name:"",role:"sales",factory_id:""});
 const [quotes,setQuotes]=useState<Quote[]>([]),[selectedQuote,setSelectedQuote]=useState<Quote|null>(null),[quoteDetailItems,setQuoteDetailItems]=useState<QuoteItem[]>([]),[quoteEmailLogs,setQuoteEmailLogs]=useState<QuoteEmailLog[]>([]),[quoteEditDraft,setQuoteEditDraft]=useState({valid_until:"",incoterm:"FOB",loading_port:"",destination_port:"",payment_terms:"",delivery_terms:"",packaging_terms:"",warranty_terms:"",remarks:""}),[quoteOpen,setQuoteOpen]=useState(false),[quoteCustomerId,setQuoteCustomerId]=useState(""),[quoteNewCustomerMode,setQuoteNewCustomerMode]=useState(false),[quoteNewCustomerDraft,setQuoteNewCustomerDraft]=useState({company_name:"",contact_name:"",email:"",country:"",city:"",phone:"",whatsapp:""}),[quoteValidUntil,setQuoteValidUntil]=useState(""),[quoteIncoterm,setQuoteIncoterm]=useState("FOB"),[quoteLoadingPort,setQuoteLoadingPort]=useState(""),[quoteDestinationPort,setQuoteDestinationPort]=useState(""),[quotePaymentTerms,setQuotePaymentTerms]=useState(""),[quoteDeliveryTerms,setQuoteDeliveryTerms]=useState(""),[quotePackagingTerms,setQuotePackagingTerms]=useState(""),[quoteWarrantyTerms,setQuoteWarrantyTerms]=useState(""),[quoteRemarks,setQuoteRemarks]=useState(""),[quoteItems,setQuoteItems]=useState<QuoteLineDraft[]>([]),[quoteLineDraft,setQuoteLineDraft]=useState({product_id:"",price_basis:"SKD_USD",quantity:"1"}),[orders,setOrders]=useState<Order[]>([]),[selectedOrder,setSelectedOrder]=useState<Order|null>(null),[orderUpdates,setOrderUpdates]=useState<OrderUpdate[]>([]),[orderDraft,setOrderDraft]=useState({status:"ordered",progress_description:"",expected_delivery_date:"",actual_delivery_date:""}),[docs,setDocs]=useState<Doc[]>([]),[selectedDoc,setSelectedDoc]=useState<Doc|null>(null),[docItems,setDocItems]=useState<DocItem[]>([]),[docOrderId,setDocOrderId]=useState(""),[docDraft,setDocDraft]=useState({document_no:"",document_date:"",contract_no:"",shipping_marks:"",incoterm:"",payment_terms:"",delivery_terms:"",packaging_terms:"",warranty_terms:"",quote_valid_until:"",expected_delivery_date:"",origin:"China",remarks:"",loading_port:"",destination_port:"",container_no:"",seal_no:"",shipping_date:"",gross_weight:"",net_weight:"",volume:"",package_count:"",declaration:""}),[accounts,setAccounts]=useState<Profile[]>([]);
 const [perf,setPerf]=useState<Perf[]>([]),[kpis,setKpis]=useState({customers:0,won:0,conversion:0,usd:0,cny:0,orders:0});
  const [branding,setBranding]=useState<Branding|null>(null),[brandingDraft,setBrandingDraft]=useState({legal_name:"",address:"",telephone:"",email:"",website:"",bank_name:"",bank_address:"",beneficiary:"",account_number:"",swift_code:"",logo_url:"",stamp_url:""}),[brandingLogo,setBrandingLogo]=useState<File|null>(null),[brandingStamp,setBrandingStamp]=useState<File|null>(null);
 const [newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState("");
 const [quoteOriginalItemIds,setQuoteOriginalItemIds]=useState<string[]>([]),[quotePreviewHtml,setQuotePreviewHtml]=useState(""),[quotePreviewOpen,setQuotePreviewOpen]=useState(false),[quotePreviewZoom,setQuotePreviewZoom]=useState(100),[quotePreviewFullScreen,setQuotePreviewFullScreen]=useState(false);
 const quotePreviewFrame=useRef<HTMLIFrameElement|null>(null);
 const [docPreviewOpen,setDocPreviewOpen]=useState(false),[docPreviewHtml,setDocPreviewHtml]=useState(""),[docPreviewZoom,setDocPreviewZoom]=useState(100),[docPreviewFullScreen,setDocPreviewFullScreen]=useState(false);
 const docPreviewFrame=useRef<HTMLIFrameElement|null>(null);

 const req=useCallback(async<T,>(path:string,init:RequestInit={}):Promise<T>=>{
  if(!token)throw new Error("登录状态已失效，请重新登录。");
  const res=await fetch(API+"/rest/v1/"+path,{...init,headers:{...hdr(token),...(init.headers||{})},cache:"no-store"});
  if(!res.ok)throw new Error((await res.text())||("HTTP "+res.status));
  if(res.status===204)return undefined as T;
  const txt=await res.text();return (txt?JSON.parse(txt):undefined) as T;
 },[token]);

 const establish=useCallback(async(access:string,ref:string)=>{
  const u=await fetch(API+"/auth/v1/user",{headers:{apikey:KEY,Authorization:"Bearer "+access},cache:"no-store"});
  if(!u.ok)throw new Error("登录会话校验失败。");
  const user=await u.json() as {id:string};
  const p=await fetch(API+"/rest/v1/crm_user_profiles?select=user_id,username,email,full_name,role,factory_id,is_active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers:{apikey:KEY,Authorization:"Bearer "+access},cache:"no-store"});
  if(!p.ok)throw new Error("读取 CRM 权限失败，请联系管理员。");
  const rows=await p.json() as Profile[],me=rows[0];
  if(!me||!me.is_active){await fetch(API+"/auth/v1/logout",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+access}});throw new Error("账号尚未获得 CRM 授权或已被禁用。");}
  setToken(access);setUserId(user.id);setProfile(me);setAuthReady(true);
  localStorage.setItem(SESSION_KEY,JSON.stringify({refresh_token:ref}));
  setModule(me.role==="factory"?"products":"dashboard");setPassword("");
 },[]);

 useEffect(()=>{
  const lockBody=drawer||quotePreviewOpen||docPreviewOpen;
  if(!lockBody)return;
  const previous=document.body.style.overflow;
  document.body.style.overflow="hidden";
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==="Escape"){setDrawer(false);setQuotePreviewOpen(false);setDocPreviewOpen(false);setQuotePreviewFullScreen(false);setDocPreviewFullScreen(false);}
  };
  window.addEventListener("keydown",onKey);
  return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",onKey);};
 },[drawer,quotePreviewOpen,docPreviewOpen]);
 useEffect(()=>{
  let active=true;
  try{
   const saved=localStorage.getItem(SESSION_KEY);
   const value=saved?JSON.parse(saved) as {refresh_token?:string}:null;
   if(value?.refresh_token){
    void(async()=>{
     try{
      const r=await fetch(API+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:value.refresh_token})});
      const j=await r.json() as {access_token?:string;refresh_token?:string};
      if(!r.ok||!j.access_token||!j.refresh_token)throw new Error("expired");
      if(active)await establish(j.access_token,j.refresh_token);
     }catch{
      localStorage.removeItem(SESSION_KEY);
      if(active){setError("登录状态已过期，请重新登录。");setAuthReady(true);}
     }
    })();
   }else setAuthReady(true);
  }catch{localStorage.removeItem(SESSION_KEY);setAuthReady(true);}
  return()=>{active=false;};
 },[establish]);

 async function generateProductWebsiteCopy(target="all"){
  if(!token||!productDraft.name.trim()){setAiCopyMessage("请先填写产品名称，并保持登录状态。");return;}
  setAiCopyBusy(true);setAiCopyMessage("");
  try{const facts={name:productDraft.name,model_code:productDraft.model_code,category:productDraft.category,short_description:productDraft.short_description,description:productDraft.description,specifications:productDraft.specifications_text.split("\n").filter(Boolean),features:productDraft.features_text.split("\n").filter(Boolean),certifications:productDraft.certifications_text.split("\n").filter(Boolean),custom_attributes:productCustomAttributes,hero_image:productDraft.hero_image,gallery:productDraft.gallery_text.split("\n").filter(Boolean)};const response=await fetch("/api/products/generate-copy",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({product:facts,target,keywords:aiKeywords.split(",").map(x=>x.trim()).filter(Boolean)})});const data=await response.json() as {generated?:{short_description?:string;description?:string;features?:string[];seo_title?:string;seo_description?:string;marketing_blocks?:CmsMarketingBlock[]};error?:string};if(!response.ok||!data.generated)throw new Error(data.error||"生成失败");const g=data.generated;if(target==="all"){setProductDraft(v=>({...v,short_description:g.short_description||v.short_description,description:g.description||v.description,features_text:Array.isArray(g.features)?g.features.join("\n"):v.features_text,seo_title:g.seo_title||v.seo_title,seo_description:g.seo_description||v.seo_description}));if(Array.isArray(g.marketing_blocks)&&g.marketing_blocks.length)setProductWebsiteBlocks(g.marketing_blocks);}else if(target==="faq"){if(Array.isArray(g.marketing_blocks)){const faq=g.marketing_blocks.find(b=>b.type==="faq");if(faq)setProductWebsiteBlocks(rows=>[...rows.filter(b=>b.type!=="faq"),faq]);}}else if(target==="seo"){setProductDraft(v=>({...v,seo_title:g.seo_title||v.seo_title,seo_description:g.seo_description||v.seo_description}));}else if(target==="description"){setProductDraft(v=>({...v,short_description:g.short_description||v.short_description,description:g.description||v.description}));}setAiReviewStatus("generated");setAiCopyMessage("生成结果已填入。请核实事实、编辑并保存草稿。");}catch(e){setAiCopyMessage(e instanceof Error?e.message:"AI内容生成失败。");}finally{setAiCopyBusy(false);}
 }
 async function login(e:React.FormEvent){e.preventDefault();setLoading(true);setError("");setNotice("");try{const r=await fetch(API+"/functions/v1/crm-login",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({username:email.trim(),password}),cache:"no-store"});const j=await r.json() as {access_token?:string;refresh_token?:string;error?:string};if(!r.ok||!j.access_token||!j.refresh_token)throw new Error(j.error||"账号或密码错误。");await establish(j.access_token,j.refresh_token);}catch(e){setError(e instanceof Error?e.message:"登录失败。");}finally{setLoading(false);}}
 async function logout(){try{if(token)await fetch(API+"/auth/v1/logout",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+token}});}finally{localStorage.removeItem(SESSION_KEY);setToken("");setUserId("");setProfile(null);setCustomers([]);setProducts([]);setSelected(null);setNotice("已安全退出。");}}

 const loadDashboard=useCallback(async()=>{try{
  const [p,metrics]=await Promise.all([
   req<Perf[]>("crm_sales_performance?select=*&order=order_total_usd.desc"),
   req<{customers:number;won:number;conversion:number;orders:number;usd:number;cny:number}>("rpc/crm_dashboard_summary",{method:"POST",body:"{}"})
  ]);
  setPerf(p);setKpis({
   customers:Number(metrics.customers||0),won:Number(metrics.won||0),conversion:Number(metrics.conversion||0),
   usd:Number(metrics.usd||0),cny:Number(metrics.cny||0),orders:Number(metrics.orders||0)
  });
 }catch(e){setError(e instanceof Error?e.message:"看板加载失败。");}},[req]);
 const loadCustomers=useCallback(async()=>{setBusy(true);try{setCustomers(await req<Customer[]>("crm_customers?select=*&order=updated_at.desc&limit=1000"));}catch(e){setError(e instanceof Error?e.message:"客户加载失败。");}finally{setBusy(false);}},[req]);
 const loadProducts=useCallback(async()=>{setBusy(true);try{const [rows,priceRows,publicPriceRows,factoryRows,attributeRows,websiteRows]=await Promise.all([req<Product[]>("products?select=*&order=created_at.desc&limit=2000"),req<ProductPrice[]>("crm_product_prices?select=product_id,factory_id,skd_price_usd,skd_price_cny,ckd_price_usd,ckd_price_cny,packing_quantity_40hq&limit=2000"),(profile?.role==="factory"?Promise.resolve([] as PublicQuotePrice[]):req<PublicQuotePrice[]>("crm_public_quote_prices?select=id,product_id,price_basis,currency,unit_price,min_order_quantity,status,is_active,approved_at&limit=4000")),req<Factory[]>("crm_factories?select=id,factory_code,name,status&order=name"),req<AttributeDefinition[]>("crm_product_attribute_definitions?select=*&order=factory_id.asc,sort_order.asc&limit=500"),req<ProductWebsiteRecord[]>("product_website_content?select=product_id,draft_content,is_published,published_at,draft_updated_at&limit=2000")]);setProducts(rows);setProductPrices(priceRows);setPublicQuotePrices(publicPriceRows);setFactories(factoryRows);setAttributeDefinitions(attributeRows);setProductWebsiteRecords(websiteRows);if(profile?.role==="admin"){try{setPublicationHistory(await req<Array<{id:string;product_id:string;action:string;status:string;created_at:string;details?:Record<string,unknown>}>>("product_publication_history?select=id,product_id,action,status,created_at,details&order=created_at.desc&limit=30"));}catch{setPublicationHistory([]);}}}catch(e){setError(e instanceof Error?e.message:"产品加载失败。");}finally{setBusy(false);}},[req,profile?.role]);
 const loadQuotes=useCallback(async()=>{try{const [quoteRows,settingRows]=await Promise.all([req<Quote[]>("crm_quotes?select=*&order=created_at.desc&limit=500"),req<Array<{default_incoterm:string;default_payment_terms:string;default_validity_days:number}>>("crm_quote_settings?select=default_incoterm,default_payment_terms,default_validity_days&singleton=eq.true&limit=1")]);setQuotes(quoteRows);if(settingRows[0]){setQuoteIncoterm(settingRows[0].default_incoterm||"FOB");setQuotePaymentTerms(settingRows[0].default_payment_terms||"");const until=new Date();until.setDate(until.getDate()+Number(settingRows[0].default_validity_days||30));setQuoteValidUntil(until.toISOString().slice(0,10));}}catch(e){setError(e instanceof Error?e.message:"报价加载失败。");}},[req]);
 const loadOrders=useCallback(async()=>{try{setOrders(await req<Order[]>("crm_orders?select=id,order_no,customer_id,status,total_usd,total_cny,order_date,expected_delivery_date,actual_delivery_date,delivery_progress,buyer_snapshot&order=order_date.desc&limit=500"));}catch(e){setError(e instanceof Error?e.message:"订单加载失败。");}},[req]);
 async function openOrder(order:Order){
   setSelectedOrder(order);
   setOrderDraft({status:order.status,progress_description:order.delivery_progress||"",expected_delivery_date:order.expected_delivery_date||"",actual_delivery_date:order.actual_delivery_date||""});
   try{setOrderUpdates(await req<OrderUpdate[]>("crm_order_updates?select=id,order_id,status,progress_description,expected_delivery_date,actual_delivery_date,created_at&order_id=eq."+encodeURIComponent(order.id)+"&order=created_at.desc&limit=200"));}
   catch(e){setError(e instanceof Error?e.message:"订单进度记录加载失败。");}
  }
  async function saveOrderProgress(e:React.FormEvent){
   e.preventDefault();if(!selectedOrder)return;
   if(!orderDraft.progress_description.trim()){setError("请填写本次订单进度说明。");return;}
   setBusy(true);setError("");setNotice("");
   const expected=orderDraft.expected_delivery_date||null;
   const actual=orderDraft.actual_delivery_date||null;
   try{
    await req("crm_orders?id=eq."+encodeURIComponent(selectedOrder.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:orderDraft.status,delivery_progress:orderDraft.progress_description.trim(),expected_delivery_date:expected,actual_delivery_date:actual})});
    await req("crm_order_updates",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({order_id:selectedOrder.id,updated_by:userId,status:orderDraft.status,progress_description:orderDraft.progress_description.trim(),expected_delivery_date:expected,actual_delivery_date:actual})});
    setNotice("订单状态与交付进度已更新。");
    await loadOrders();
    const updated={...selectedOrder,status:orderDraft.status,delivery_progress:orderDraft.progress_description.trim(),expected_delivery_date:expected,actual_delivery_date:actual};
    setSelectedOrder(updated);
    await openOrder(updated);
   }catch(e){setError(e instanceof Error?e.message:"订单进度保存失败。");}
   finally{setBusy(false);}
  }
  const loadDocs=useCallback(async()=>{try{setDocs(await req<Doc[]>("crm_trade_documents?select=*&order=document_date.desc&limit=500"));}catch(e){setError(e instanceof Error?e.message:"单据加载失败。");}},[req]);
 async function openTradeDocument(doc:Doc){
  setSelectedDoc(doc);
  const h=doc.header_fields||{},t=doc.terms_fields||{},sh=doc.shipping_fields||{},de=doc.declaration_fields||{};
  const get=(o:Record<string,unknown>,k:string)=>String(o[k]??"");
  setDocDraft({
   document_no:doc.document_no,document_date:doc.document_date,
   contract_no:get(h,"contract_no")||get(h,"order_no"),shipping_marks:get(h,"shipping_marks"),
   incoterm:get(t,"incoterm"),payment_terms:get(t,"payment_terms"),delivery_terms:get(t,"delivery_terms"),packaging_terms:get(t,"packaging_terms"),warranty_terms:get(t,"warranty_terms"),quote_valid_until:get(t,"quote_valid_until"),expected_delivery_date:get(t,"expected_delivery_date")||String(doc.order_snapshot.expected_delivery_date||""),origin:get(t,"origin")||"China",remarks:get(t,"remarks"),
   loading_port:get(sh,"loading_port"),destination_port:get(sh,"destination_port"),container_no:get(sh,"container_no"),seal_no:get(sh,"seal_no"),shipping_date:get(sh,"shipping_date"),
   gross_weight:get(sh,"gross_weight"),net_weight:get(sh,"net_weight"),volume:get(sh,"volume"),package_count:get(sh,"package_count"),declaration:get(de,"declaration")
  });
  try{setDocItems(await req<DocItem[]>("crm_trade_document_items?select=id,document_id,line_no,item_fields&document_id=eq."+encodeURIComponent(doc.id)+"&order=line_no.asc&limit=500"));}
  catch(e){setError(e instanceof Error?e.message:"单据明细加载失败。");}
 }
 async function createTradeDocument(type:"CI"|"PI"|"PL",orderIdOverride?:string){
  const targetOrderId=orderIdOverride||docOrderId;
  if(!targetOrderId){setError("请先选择一张订单。");return;}
  setDocOrderId(targetOrderId);setBusy(true);setError("");setNotice("");
  try{
   const result=await req<{id:string;document_no:string;existing:boolean}>("rpc/crm_create_trade_document",{method:"POST",body:JSON.stringify({p_order_id:targetOrderId,p_document_type:type})});
   const rows=await req<Doc[]>("crm_trade_documents?select=*&id=eq."+encodeURIComponent(result.id)+"&limit=1");
   if(rows[0])await openTradeDocument(rows[0]);
   await loadDocs();setModule("documents");
   setNotice(result.existing?"该订单已有此类单据，已打开原单据。":"已从订单生成 "+type+" 单据："+result.document_no);
  }catch(e){setError(e instanceof Error?e.message:"生成外贸单据失败。");}
  finally{setBusy(false);}
 }
 function updateDocItem(itemId:string,key:string,value:string){
  setDocItems(rows=>rows.map(row=>{
   if(row.id!==itemId)return row;
   const fields={...row.item_fields,[key]:["quantity","unit_price","line_total","packing_quantity_40hq","package_count"].includes(key)?(value===""?null:Number(value)):value};
   if(key==="quantity"||key==="unit_price")fields.line_total=Number(fields.quantity||0)*Number(fields.unit_price||0);
   return {...row,item_fields:fields};
  }));
 }
 async function saveTradeDocument(e:React.FormEvent){
  e.preventDefault();if(!selectedDoc)return;
  if(!docDraft.document_no.trim()){setError("单据编号不能为空。");return;}
  setBusy(true);setError("");setNotice("");
  try{
   const payload={
    document_no:docDraft.document_no.trim(),document_date:docDraft.document_date,
    header_fields:{contract_no:docDraft.contract_no,order_no:String(selectedDoc.order_snapshot.order_no||""),shipping_marks:docDraft.shipping_marks},
    terms_fields:{incoterm:docDraft.incoterm,payment_terms:docDraft.payment_terms,delivery_terms:docDraft.delivery_terms,packaging_terms:docDraft.packaging_terms,warranty_terms:docDraft.warranty_terms,quote_valid_until:docDraft.quote_valid_until||null,expected_delivery_date:docDraft.expected_delivery_date,origin:docDraft.origin,remarks:docDraft.remarks},
    shipping_fields:{loading_port:docDraft.loading_port,destination_port:docDraft.destination_port,container_no:docDraft.container_no,seal_no:docDraft.seal_no,shipping_date:docDraft.shipping_date,gross_weight:docDraft.gross_weight,net_weight:docDraft.net_weight,volume:docDraft.volume,package_count:docDraft.package_count},
    declaration_fields:{declaration:docDraft.declaration}
   };
   await req("crm_trade_documents?id=eq."+encodeURIComponent(selectedDoc.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(payload)});
   await Promise.all(docItems.map(item=>req("crm_trade_document_items?id=eq."+encodeURIComponent(item.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({item_fields:item.item_fields})})));
   const rows=await req<Doc[]>("crm_trade_documents?select=*&id=eq."+encodeURIComponent(selectedDoc.id)+"&limit=1");
   if(rows[0])await openTradeDocument(rows[0]);
   await loadDocs();setNotice("单据内容与产品明细已保存。");
  }catch(e){setError(e instanceof Error?e.message:"单据保存失败。请检查编号是否重复。");}
  finally{setBusy(false);}
 }
 async function resetTradeDocument(){
  if(!selectedDoc||!window.confirm("确定按订单当前数据重置？所有手工修改的单据字段和产品明细都会被覆盖。"))return;
  setBusy(true);setError("");setNotice("");
  try{
   await req("rpc/crm_reset_trade_document",{method:"POST",body:JSON.stringify({p_document_id:selectedDoc.id})});
   const rows=await req<Doc[]>("crm_trade_documents?select=*&id=eq."+encodeURIComponent(selectedDoc.id)+"&limit=1");
   if(rows[0])await openTradeDocument(rows[0]);
   await loadDocs();setNotice("已按订单数据重置单据。");
  }catch(e){setError(e instanceof Error?e.message:"单据重置失败。");}
  finally{setBusy(false);}
 }
 function previewTradeDocument(){
  if(!selectedDoc)return;
  const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));
  const isPL=selectedDoc.document_type==="PL";
  const title=selectedDoc.document_type==="CI"?"COMMERCIAL INVOICE":selectedDoc.document_type==="PI"?"PROFORMA INVOICE":"PACKING LIST";
  const buyer=selectedDoc.buyer_snapshot||{},seller=selectedDoc.seller_snapshot||{},brand=selectedDoc.branding_snapshot||{},order=selectedDoc.order_snapshot||{};
  const logo=String(brand.logo_url||"");const stamp=String(brand.stamp_url||"");
  const buyerName=esc(buyer.company_name||buyer.company||"");
  const sellerName=esc(brand.legal_name||seller.company_name||"YOUJIU");
  const rows=docItems.map(item=>{
   const x=item.item_fields||{};
   if(isPL){
    return "<tr><td>"+esc(docDraft.shipping_marks)+"</td><td>"+esc(x.model_code)+"</td><td>"+esc(x.product_name)+"<br><small>"+esc(x.description)+"</small></td><td class='right'>"+esc(x.quantity)+" "+esc(x.unit||"PCS")+"</td><td class='right'>"+esc(x.packing_quantity_40hq||"")+"</td><td class='right'>"+esc(x.package_count||"")+"</td><td class='right'>"+esc(x.gross_weight||docDraft.gross_weight)+"</td><td class='right'>"+esc(x.net_weight||docDraft.net_weight)+"</td><td class='right'>"+esc(x.volume||docDraft.volume)+"</td></tr>";
   }
   return "<tr><td>"+esc(x.model_code)+"</td><td>"+esc(x.product_name)+"<br><small>"+esc(x.description)+"</small></td><td class='right'>"+esc(x.quantity)+" "+esc(x.unit||"PCS")+"</td><td class='right'>"+esc(x.unit_price)+"</td><td class='right'>"+esc(x.line_total)+"</td></tr>";
  }).join("");
  const termFields=[["Incoterms",docDraft.incoterm],["Payment Terms",docDraft.payment_terms],...(selectedDoc.document_type==="PI"?[["Quotation Valid Until",docDraft.quote_valid_until] as [string,string]]:[]),["Delivery Terms",docDraft.delivery_terms],["Packaging",docDraft.packaging_terms],["Warranty",docDraft.warranty_terms],["Expected Delivery",docDraft.expected_delivery_date],["Country of Origin",docDraft.origin],["Loading Port",docDraft.loading_port],["Destination Port",docDraft.destination_port],["Shipping Date",docDraft.shipping_date]];
  const shipFields=[["Shipping Marks",docDraft.shipping_marks],["Container No.",docDraft.container_no],["Seal No.",docDraft.seal_no],["Packages",docDraft.package_count],["Gross Weight (KGS)",docDraft.gross_weight],["Net Weight (KGS)",docDraft.net_weight],["Volume (CBM)",docDraft.volume]];
  const header="<div class='top'><div>"+(logo?"<img src='"+esc(logo)+"' alt='Logo'>":"<strong>"+sellerName+"</strong>")+"</div><div class='right'><h1>"+title+"</h1><div><b>Document No.:</b> "+esc(docDraft.document_no)+"</div><div><b>Date:</b> "+esc(docDraft.document_date)+"</div><div><b>Order No.:</b> "+esc(order.order_no||docDraft.contract_no)+"</div></div></div>";
  const parties="<div class='meta'><div class='panel'><b>Seller / Exporter</b><strong>"+sellerName+"</strong><div>"+esc(brand.address||seller.address)+"</div><div>"+esc(brand.telephone||seller.telephone)+"</div><div>"+esc(brand.email||seller.email)+"</div></div><div class='panel'><b>Buyer / Importer</b><strong>"+buyerName+"</strong><div>"+esc(buyer.contact_name)+"</div><div>"+esc(buyer.address)+"</div><div>"+esc(buyer.country)+"</div><div>"+esc(buyer.email)+"</div></div></div>";
  const fields= (isPL?shipFields:termFields).map(([k,v])=>"<div class='field'><b>"+esc(k)+"</b>"+esc(v||"—")+"</div>").join("");
  const tableHeader=isPL
   ? "<tr><th>Shipping Marks</th><th>Model</th><th>Description of Goods</th><th class='right'>Quantity</th><th class='right'>Packing / 40HQ</th><th class='right'>Packages</th><th class='right'>G.W.</th><th class='right'>N.W.</th><th class='right'>CBM</th></tr>"
   : "<tr><th>Model</th><th>Description of Goods</th><th class='right'>Quantity</th><th class='right'>Unit Price</th><th class='right'>Amount</th></tr>";
  const bank=!isPL?"<div class='bank'><b>BANKING DETAILS</b><br>Bank Name: "+esc(brand.bank_name||seller.bank_name)+"<br>Bank Address: "+esc(brand.bank_address||seller.bank_address)+"<br>Beneficiary: "+esc(brand.beneficiary||seller.beneficiary)+"<br>Account No.: "+esc(brand.account_number||seller.account_number)+"<br>SWIFT: "+esc(brand.swift_code||seller.swift_code)+"</div>":"";
  const totals=!isPL?"<div class='totals'>Total USD: "+esc(order.total_usd||"—")+" &nbsp; | &nbsp; Total CNY: "+esc(order.total_cny||"—")+"</div>":"";
  const html="<!doctype html><html><head><meta charset='utf-8'><title>"+title+" - "+esc(docDraft.document_no)+"</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#17212b;font-size:10px;line-height:1.45}h1{font-size:22px;margin:0 0 6px;letter-spacing:.06em}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #263746;padding-bottom:12px;margin-bottom:18px}.top img{max-width:190px;max-height:65px;object-fit:contain}.right{text-align:right}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0}.panel{border:1px solid #cbd5df;padding:10px;min-height:82px}.panel b{display:block;margin-bottom:6px;text-transform:uppercase;font-size:9px;color:#536273}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}.field{border:1px solid #d5dde5;padding:7px;min-height:36px}.field b{display:block;color:#667482;font-size:8px;text-transform:uppercase;margin-bottom:3px}table{width:100%;border-collapse:collapse;margin-top:14px}th{background:#e9eef2;text-align:left;font-size:8px;text-transform:uppercase}td,th{border:1px solid #cbd5df;padding:6px;vertical-align:top}.totals{text-align:right;margin-top:12px;font-size:12px;font-weight:bold}.bank{margin-top:14px;border:1px solid #cbd5df;padding:10px;line-height:1.6}.declaration{margin-top:20px;border-top:1px solid #cbd5df;padding-top:12px;line-height:1.55}.signature{display:flex;justify-content:flex-end;margin-top:24px;min-height:95px}.signature img{max-height:85px;max-width:150px;object-fit:contain}.footer{border-top:1px solid #cbd5df;margin-top:20px;padding-top:8px;color:#657482;font-size:8px}</style></head><body>"+header+parties+"<div class='grid'>"+fields+"</div><table><thead>"+tableHeader+"</thead><tbody>"+(rows||"<tr><td colspan='"+(isPL?9:5)+"'>No items</td></tr>")+"</tbody></table>"+totals+bank+"<div class='declaration'><b>Declaration / Remarks</b><p>"+esc(docDraft.declaration)+"</p><p>"+esc(docDraft.remarks)+"</p></div><div class='signature'>"+(stamp?"<img src='"+esc(stamp)+"' alt='Company Stamp'>":"<span>Authorized Signature / Company Stamp</span>")+"</div><div class='footer'>"+sellerName+" · "+esc(brand.website||seller.website)+"</div></body></html>";
  setDocPreviewHtml(html);setDocPreviewZoom(100);setDocPreviewFullScreen(false);setDocPreviewOpen(true);
 }
 const loadBranding=useCallback(async()=>{
   if(!profile)return;
   try{
    const scope=profile.role==="admin"?"company":"factory";
    if(scope==="factory"&&!profile.factory_id)throw new Error("当前工厂账号未绑定工厂。");
    const query=scope==="company"?"crm_branding_settings?select=*&scope=eq.company&limit=1":"crm_branding_settings?select=*&scope=eq.factory&factory_id=eq."+encodeURIComponent(profile.factory_id||"")+"&limit=1";
    const rows=await req<Branding[]>(query);
    const row=rows[0]||null;setBranding(row);
    setBrandingDraft({legal_name:row?.legal_name||"",address:row?.address||"",telephone:row?.telephone||"",email:row?.email||"",website:row?.website||"",bank_name:row?.bank_name||"",bank_address:row?.bank_address||"",beneficiary:row?.beneficiary||"",account_number:row?.account_number||"",swift_code:row?.swift_code||"",logo_url:row?.logo_url||"",stamp_url:row?.stamp_url||""});
    setBrandingLogo(null);setBrandingStamp(null);
   }catch(e){setError(e instanceof Error?e.message:"报价单品牌设置加载失败。");}
  },[profile,req]);
 const loadAccounts=useCallback(async()=>{try{const [rows,fs]=await Promise.all([req<Profile[]>("crm_user_profiles?select=user_id,username,email,full_name,role,factory_id,is_active,created_at&order=created_at.desc"),req<Factory[]>("crm_factories?select=id,factory_code,name,status&order=name")]);setAccounts(rows);setFactories(fs);}catch(e){setError(e instanceof Error?e.message:"账号加载失败。");}},[req]);
 useEffect(()=>{if(!profile)return;if(module==="dashboard")void loadDashboard();if(module==="customers"||module==="prospects"){void loadCustomers();if(profile.role==="admin")void loadAccounts();}if(module==="products")void loadProducts();if(module==="quotes"){void loadQuotes();void loadCustomers();void loadProducts();}if(module==="orders")void loadOrders();if(module==="documents"){void loadDocs();void loadOrders();}if(module==="accounts"&&profile.role==="admin")void loadAccounts();if(module==="branding"){void loadBranding();void loadProducts();}},[module,profile,loadDashboard,loadCustomers,loadProducts,loadQuotes,loadOrders,loadDocs,loadAccounts,loadBranding]);

 function beginEditCustomer(c:Customer){
  setCustomerEditDraft({company_name:c.company_name,contact_name:c.contact_name,email:c.email||"",phone:c.phone||"",whatsapp:c.whatsapp||"",website:c.website||"",address:c.address||"",country:c.country,city:c.city||"",notes:c.notes||"",tags:(c.tags||[]).join(", ")});
  setCustomerEditOwnerId(c.owner_id);
  setCustomerEditOpen(true);setError("");setNotice("");
 }
 async function saveCustomerEdit(e:React.FormEvent){
  e.preventDefault();if(!selected)return;
  setBusy(true);setError("");setNotice("");
  try{
   const patch={...customerEditDraft,email:customerEditDraft.email.trim()||null,phone:customerEditDraft.phone.trim()||null,whatsapp:customerEditDraft.whatsapp.trim()||null,website:customerEditDraft.website.trim()||null,address:customerEditDraft.address.trim()||null,city:customerEditDraft.city.trim()||null,notes:customerEditDraft.notes.trim()||null,tags:customerEditDraft.tags.split(",").map(x=>x.trim()).filter(Boolean),...(profile?.role==="admin"?{owner_id:customerEditOwnerId||selected.owner_id}:{})};
   if(profile?.role==="admin"&&customerEditOwnerId!==selected.owner_id&&customerEditOwnerId!==userId&&!accounts.some(a=>a.user_id===customerEditOwnerId&&a.role==="sales"&&a.is_active))throw new Error("请选择有效的在职销售员或当前管理员作为客户负责人。");
   await req("crm_customers?id=eq."+encodeURIComponent(selected.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(patch)});
   setCustomerEditOpen(false);setNotice("客户档案已更新。");await loadCustomers();await openCustomer({...selected,...patch});
  }catch(e){setError(e instanceof Error?e.message:"客户档案更新失败。");}
  finally{setBusy(false);}
 }
 async function deleteCustomer(){
  if(!selected||!window.confirm("确认删除该客户档案？如果客户已有报价或订单，系统会阻止删除以保护业务历史。"))return;
  setBusy(true);setError("");setNotice("");
  try{
   await req("crm_customers?id=eq."+encodeURIComponent(selected.id),{method:"DELETE",headers:{Prefer:"return=minimal"}});
   setSelected(null);setFollowups([]);setRelatedQuotes([]);setRelatedOrders([]);
   setNotice("客户档案已删除。");await loadCustomers();await loadDashboard();
  }catch(e){setError("客户未删除：可能已关联报价或订单。请保留客户档案并调整状态为“已流失”。详细信息："+(e instanceof Error?e.message:"删除失败"));}
  finally{setBusy(false);}
 }
 async function saveCustomer(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const ownerId=profile?.role==="admin"?(customerOwnerId||userId):userId;if(profile?.role==="admin"&&ownerId!==userId&&!accounts.some(a=>a.user_id===ownerId&&a.role==="sales"&&a.is_active))throw new Error("请选择有效的在职销售员或当前管理员作为客户负责人。");await req("crm_customers",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({...customerDraft,owner_id:ownerId,status:"prospect",email:customerDraft.email.trim()||null,phone:customerDraft.phone.trim()||null,whatsapp:customerDraft.whatsapp.trim()||null,city:customerDraft.city.trim()||null,notes:customerDraft.notes.trim()||null,tags:customerDraft.tags.split(",").map(x=>x.trim()).filter(Boolean)})});setCustomerDraft({company_name:"",contact_name:"",email:"",phone:"",whatsapp:"",website:"",address:"",country:"",city:"",notes:"",tags:""});setCustomerOwnerId(userId);setCustomerOpen(false);setNotice("客户档案已保存。");await loadCustomers();await loadDashboard();}catch(e){setError(e instanceof Error?e.message:"保存客户失败。");}finally{setBusy(false);}}
 async function updateCustomer(patch:Partial<Customer>){if(!selected)return;setBusy(true);try{await req("crm_customers?id=eq."+encodeURIComponent(selected.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(patch)});setSelected({...selected,...patch});setNotice("客户信息已更新。");await loadCustomers();}catch(e){setError(e instanceof Error?e.message:"更新失败。");}finally{setBusy(false);}}
 async function openCustomer(row:Customer){
   setSelected(row);setCustomerEditOpen(false);setFollowups([]);setRelatedQuotes([]);setRelatedOrders([]);setRelatedEmailLogs([]);
   try{
    const [followupRows,quoteRows,orderRows,emailRows]=await Promise.all([
     req<Followup[]>("crm_customer_followups?select=*&customer_id=eq."+encodeURIComponent(row.id)+"&order=followed_at.desc&limit=200"),
     req<Quote[]>("crm_quotes?select=id,quote_no,status,total_usd,total_cny,created_at&customer_id=eq."+encodeURIComponent(row.id)+"&order=created_at.desc&limit=200"),
     req<Order[]>("crm_orders?select=id,order_no,customer_id,status,total_usd,total_cny,order_date,expected_delivery_date,actual_delivery_date,delivery_progress,buyer_snapshot&customer_id=eq."+encodeURIComponent(row.id)+"&order=order_date.desc&limit=200"),
     req<QuoteEmailLog[]>("crm_quote_email_logs?select=id,recipient,subject,method,sent_at,body,metadata&customer_id=eq."+encodeURIComponent(row.id)+"&order=sent_at.desc&limit=200")
    ]);
    setFollowups(followupRows);setRelatedQuotes(quoteRows);setRelatedOrders(orderRows);setRelatedEmailLogs(emailRows);
   }catch(e){setError(e instanceof Error?e.message:"客户关联记录加载失败。");}
  }
 async function addFollowup(e:React.FormEvent){e.preventDefault();if(!selected)return;setBusy(true);try{await req("crm_customer_followups",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({customer_id:selected.id,created_by:userId,method:followupDraft.method,summary:followupDraft.summary,followed_at:new Date().toISOString(),next_followup_at:followupDraft.next_followup_at?new Date(followupDraft.next_followup_at).toISOString():null})});await updateCustomer({last_contacted_at:new Date().toISOString(),next_followup_at:followupDraft.next_followup_at?new Date(followupDraft.next_followup_at).toISOString():null});setFollowupDraft({method:"email",summary:"",next_followup_at:""});await openCustomer(selected);setNotice("跟进记录已添加。");}catch(e){setError(e instanceof Error?e.message:"添加跟进记录失败。");}finally{setBusy(false);}}

 async function uploadCmsImage(file:File){
  if(!profile||profile.role!=="admin"&&profile.role!=="sales")throw new Error("只有管理员或销售账号可以上传 CMS 图片。");
  if(file.size>15*1024*1024)throw new Error("原图不能超过 15 MB。");
  const uploadFile=file.size<=3.5*1024*1024?file:await convertImageToWebP(file,3.5*1024*1024);
  const form=new FormData();form.append("file",uploadFile);form.append("collection","content");
  const response=await fetch("/api/crm/media/upload",{method:"POST",headers:{Authorization:"Bearer "+token},body:form});
  const result=await response.json() as {asset?:{public_url:string};error?:string};
  if(!response.ok||!result.asset?.public_url)throw new Error(result.error||"CMS 图片 WebP 转换或上传失败。");
  return result.asset.public_url;
 }
 function beginEditProduct(product:Product){
  const p=productPrices.find(x=>x.product_id===product.id);
  const websiteRecord=productWebsiteRecords.find(x=>x.product_id===product.id);
  setProductWebsiteBlocks(websiteRecord?.draft_content?.marketing_blocks||[]);
  setProductPreviewOpen(false);
  setProductDraft({
   id:product.id,name:product.name,model_code:product.model_code||"",category:product.category,factory_id:product.factory_id||"",
   short_description:product.short_description||"",description:product.description||"",hero_image:product.hero_image||product.image||"",
   gallery_text:(product.gallery||[]).join("\n"),
   specifications_text:Object.entries(product.specifications||{}).map(([k,v])=>k+": "+v).join("\n"),
   features_text:(product.features||[]).join("\n"),certifications_text:(product.certifications||[]).join("\n"),
   featured:Boolean(product.featured),sort_order:String(product.sort_order??0),seo_title:product.seo_title||"",seo_description:product.seo_description||"",
   skd_price_usd:p?.skd_price_usd==null?"":String(p.skd_price_usd),skd_price_cny:p?.skd_price_cny==null?"":String(p.skd_price_cny),
   ckd_price_usd:p?.ckd_price_usd==null?"":String(p.ckd_price_usd),ckd_price_cny:p?.ckd_price_cny==null?"":String(p.ckd_price_cny),
   packing_quantity_40hq:p?.packing_quantity_40hq==null?"":String(p.packing_quantity_40hq)
  });
  setProductCustomAttributes(product.custom_attributes||{});
  setProductMediaPicker(null);setProductOpen(true);setError("");setNotice("");void loadProductWorkflow(product.id);
 }
 function updateProductWebsiteBlock(blockId:string,key:string,value:string){
  setProductWebsiteBlocks(rows=>rows.map(block=>block.id===blockId?{...block,content:{...block.content,[key]:value}}:block));
 }
 function addProductWebsiteBlock(){
  const defaults:Record<string,string>={title:websiteBlockOptions.find(x=>x.value===newProductWebsiteBlockType)?.label||"",eyebrow:"",body:"",items:"",image_url:"",image_alt:"",image_position:"left",headers:"Parameter | This model | Alternative",video_url:"",button_label:"Request a Quote",button_url:"/inquiry"};
  setProductWebsiteBlocks(rows=>[...rows,{id:crypto.randomUUID(),type:newProductWebsiteBlockType,enabled:true,sort_order:rows.length,content:defaults}]);
 }
 function moveProductWebsiteBlock(index:number,direction:-1|1){
  setProductWebsiteBlocks(rows=>{const next=[...rows],target=index+direction;if(target<0||target>=next.length)return rows;[next[index],next[target]]=[next[target],next[index]];return next.map((block,i)=>({...block,sort_order:i}));});
 }
 function removeProductWebsiteBlock(blockId:string){
  setProductWebsiteBlocks(rows=>rows.filter(block=>block.id!==blockId).map((block,index)=>({...block,sort_order:index})));
 }
 function resetProductDraft(){
  setProductDraft({id:"",name:"",model_code:"",category:"electric-motorcycles",factory_id:profile?.role==="factory"?(profile.factory_id||""):"",short_description:"",description:"",hero_image:"",gallery_text:"",specifications_text:"",features_text:"",certifications_text:"",seo_title:"",seo_description:"",featured:false,sort_order:"0",skd_price_usd:"",skd_price_cny:"",ckd_price_usd:"",ckd_price_cny:"",packing_quantity_40hq:""});
  setProductCustomAttributes({});setProductMediaPicker(null);setProductWebsiteBlocks([]);setProductPreviewOpen(false);setProductOpen(true);setError("");setNotice("");
 }
 async function deleteProduct(product:Product){
  if(!window.confirm("确认删除产品 "+product.name+"（"+(product.model_code||product.id)+"）？历史报价和订单将保留快照，但产品关联会被解除。"))return;
  setBusy(true);setError("");setNotice("");
  try{
   await req("products?id=eq."+encodeURIComponent(product.id),{method:"DELETE",headers:{Prefer:"return=minimal"}});
   if(productDraft.id===product.id)resetProductDraft();
   setNotice("产品已删除，历史报价与订单快照保留。");await loadProducts();
  }catch(e){setError(e instanceof Error?e.message:"产品删除失败。请检查工厂权限或历史数据约束。");}
  finally{setBusy(false);}
 }
 async function saveAttributeDefinition(e:React.FormEvent){
  e.preventDefault();if(!profile)return;
  const factoryId=profile.role==="factory"?profile.factory_id:attributeDraft.factory_id||null;
  if(profile.role==="admin"&&!factoryId){setError("管理员创建自定义属性时必须指定工厂。");return;}
  const fieldKey=attributeDraft.field_key.trim().toLowerCase().replace(/[^a-z0-9_]+/g,"_");
  if(!fieldKey||!attributeDraft.label.trim()){setError("属性代码和显示名称不能为空。");return;}
  const options=attributeDraft.data_type==="select"?attributeDraft.options.split(",").map(x=>x.trim()).filter(Boolean):[];
  if(attributeDraft.data_type==="select"&&!options.length){setError("下拉单选属性至少需要一个选项。");return;}
  setBusy(true);setError("");setNotice("");
  try{
   await req("crm_product_attribute_definitions",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({
    factory_id:factoryId,field_key:fieldKey,label:attributeDraft.label.trim(),data_type:attributeDraft.data_type,
    options,is_required:attributeDraft.is_required,sort_order:Number(attributeDraft.sort_order)||0
   })});
   setAttributeDraft(v=>({...v,field_key:"",label:"",options:""}));setAttributeOpen(false);
   await loadProducts();setNotice("自定义产品属性已保存。");
  }catch(e){setError(e instanceof Error?e.message:"自定义属性保存失败。字段代码可能重复。");}
  finally{setBusy(false);}
 }
 async function deleteAttributeDefinition(def:AttributeDefinition){
  if(!window.confirm("确认删除自定义属性 "+def.label+"？历史产品值将保留在 JSON 字段中，但不再显示输入控件。"))return;
  try{await req("crm_product_attribute_definitions?id=eq."+encodeURIComponent(def.id),{method:"DELETE",headers:{Prefer:"return=minimal"}});await loadProducts();setNotice("自定义属性已删除。");}
  catch(e){setError(e instanceof Error?e.message:"删除自定义属性失败。");}
 }
async function loadProductWorkflow(id:string){if(!id||!token)return;try{const [rows,logs]=await Promise.all([req<any[]>("product_content_workflow?select=*&product_id=eq."+encodeURIComponent(id)+"&limit=1"),req<any[]>("product_content_review_log?select=*&product_id=eq."+encodeURIComponent(id)+"&order=created_at.desc&limit=30")]);setWorkflow(rows[0]||null);setReviewLog(logs);}catch(e){setError(e instanceof Error?e.message:"审核记录读取失败");}}
 async function runContentReview(action:string){if(!productDraft.id){setError("请先保存产品资料和官网草稿，再进行审核。");return;}setWorkflowBusy(true);setError("");try{const content={name:productDraft.name,model_code:productDraft.model_code,short_description:productDraft.short_description,description:productDraft.description,hero_image:productDraft.hero_image,specifications:Object.fromEntries(productDraft.specifications_text.split("\n").filter(Boolean).map(line=>{const i=line.indexOf(":");return i<0?[line,""]:[line.slice(0,i).trim(),line.slice(i+1).trim()]})),features:productDraft.features_text.split("\n").filter(Boolean),certifications:productDraft.certifications_text.split("\n").filter(Boolean),seo_title:productDraft.seo_title,seo_description:productDraft.seo_description,marketing_blocks:productWebsiteBlocks};if(action==="approve"){const response=await req<any>("rpc/crm_approve_product_content",{method:"POST",body:JSON.stringify({p_product_id:productDraft.id,p_score:workflow?.score_total||0,p_breakdown:workflow?.score_breakdown||{},p_risks:workflow?.risk_flags||[],p_keywords:aiKeywords.split(",").map(x=>x.trim()).filter(Boolean),p_note:reviewNote})});setNotice("内容已批准（数据库捕获官网草稿版本）。");}else{const response=await fetch("/api/products/review-workflow",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({product_id:productDraft.id,action,content,keywords:aiKeywords.split(",").map(x=>x.trim()).filter(Boolean),notes:reviewNote})});const data=await response.json();if(!response.ok)throw new Error(data.error||"审核操作失败");setWorkflow(data.workflow);setNotice(action==="review"?"已提交审核。":"已退回修改。");}await loadProductWorkflow(productDraft.id);}catch(e){setError(e instanceof Error?e.message:"审核操作失败");}finally{setWorkflowBusy(false);}}
 async function saveProduct(e:React.FormEvent){
  e.preventDefault();if(!profile)return;
  setBusy(true);setError("");setNotice("");
  try{
   const id=productDraft.id||crypto.randomUUID();
   const factoryId=profile.role==="factory"?profile.factory_id:productDraft.factory_id;
   if(!factoryId)throw new Error("请先选择所属工厂，工厂账号自动使用本厂。");
   const parseLines=(value:string)=>value.split("\n").map(x=>x.trim()).filter(Boolean);
   const specifications=Object.fromEntries(parseLines(productDraft.specifications_text).map(line=>{
    const i=line.indexOf(":");return i<0?[line,""]:[line.slice(0,i).trim(),line.slice(i+1).trim()];
   }).filter(([k])=>Boolean(k)));
   const imageUrl=productDraft.hero_image.trim()||null;
   const gallery=parseLines(productDraft.gallery_text);
   const prices={
    skd_price_usd:productDraft.skd_price_usd||null,skd_price_cny:productDraft.skd_price_cny||null,
    ckd_price_usd:productDraft.ckd_price_usd||null,ckd_price_cny:productDraft.ckd_price_cny||null,
    packing_quantity_40hq:productDraft.packing_quantity_40hq||null
   };
   const product={
    id,slug:slug(productDraft.model_code||productDraft.name)||id,name:productDraft.name.trim(),
    model_code:productDraft.model_code.trim()||null,category:productDraft.category,factory_id:factoryId,
    published:productDraft.id?(products.find(x=>x.id===id)?.published??false):false,hero_image:imageUrl,image:imageUrl,gallery,specs:Object.entries(specifications).map(([k,v])=>k+": "+v),
    features:parseLines(productDraft.features_text),specifications,certifications:parseLines(productDraft.certifications_text),
    short_description:productDraft.short_description.trim()||null,description:productDraft.description.trim()||null,seo_title:productDraft.seo_title.trim()||null,seo_description:productDraft.seo_description.trim()||null,
    featured:productDraft.featured,sort_order:Number(productDraft.sort_order)||0,custom_attributes:productCustomAttributes
   };
   if(!Object.values(prices).some(v=>v!==null))throw new Error("至少填写一项 SKD/CKD 价格或 40HQ 装箱量。");
   if(productDraft.id){
    const patch={...product};delete (patch as Record<string,unknown>).id;
    await req("products?id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({...patch,updated_at:new Date().toISOString()})});
    await req("crm_product_prices?on_conflict=product_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({...prices,product_id:id,factory_id:factoryId,updated_by:userId})});
    setNotice("产品资料、规格、自定义属性及价格已更新。");
   }else{
    await req<string>("rpc/crm_create_product_with_prices",{method:"POST",body:JSON.stringify({p_product:product,p_prices:prices})});
    setNotice("新产品及价格已创建为内部草稿。");
   }
   if(profile.role!=="factory"){
    const folderRows=await req<Array<{id:string}>>("crm_media_folders?select=id&product_id=eq."+encodeURIComponent(id)+"&limit=1");
    let folderId=folderRows[0]?.id;
    if(!folderId){const created=await req<Array<{id:string}>>("crm_media_folders?select=id",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({product_id:id,folder_name:(productDraft.model_code||productDraft.name).trim(),model_code:productDraft.model_code.trim()||null})});folderId=created[0]?.id;}
    if(folderId){
     const mediaUrls=Array.from(new Set([imageUrl,...gallery,...productWebsiteBlocks.map(b=>b.content.image_url||"")].filter((url):url is string=>Boolean(url&&url.startsWith("https://img.almcp.com/")))));
     for(const url of mediaUrls){const assets=await req<Array<{id:string}>>("crm_media_assets?select=id&public_url=eq."+encodeURIComponent(url)+"&limit=1");if(assets[0])await req("crm_media_assets?id=eq."+encodeURIComponent(assets[0].id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({folder_id:folderId,image_role:url===imageUrl?"hero":"detail"})});}
    }
   }
   const marketingBlocks=productWebsiteBlocks.map((block,index)=>({...block,sort_order:index}));
   await req("rpc/crm_save_product_website_draft",{method:"POST",body:JSON.stringify({p_product_id:id,p_marketing_blocks:marketingBlocks})});
   setProductWebsiteBlocks(marketingBlocks);
   setProductOpen(false);setProductPreviewOpen(false);setProductDraft({id:"",name:"",model_code:"",category:"electric-motorcycles",factory_id:profile.role==="factory"?(profile.factory_id||""):"",short_description:"",description:"",hero_image:"",gallery_text:"",specifications_text:"",features_text:"",certifications_text:"",seo_title:"",seo_description:"",featured:false,sort_order:"0",skd_price_usd:"",skd_price_cny:"",ckd_price_usd:"",ckd_price_cny:"",packing_quantity_40hq:""});
   setProductCustomAttributes({});setProductMediaPicker(null);setProductWebsiteBlocks([]);
   await loadProducts();
   if(isProductFormRoute)router.push("/crm/products");
  }catch(e){setError(e instanceof Error?e.message:"产品保存失败。");}
  finally{setBusy(false);}
 }
 async function setProductWebsitePublication(product:Product, publish:boolean){
  if(profile?.role!=="admin"){setError("只有 CRM 管理员可以发布或撤回网站产品。");return;}
  const websiteRecord=productWebsiteRecords.find(x=>x.product_id===product.id);
  if(publish){
   if(!websiteRecord?.draft_content){setError("该产品还没有官网草稿。请先编辑产品并点击“保存产品草稿”，再进行发布。");return;}
   const draft=websiteRecord.draft_content as Record<string,unknown>;
   const missing:string[]=[];
   if(!String(draft.name||"").trim())missing.push("产品名称");
   if(!String(draft.model_code||"").trim())missing.push("型号");
   if(!String(draft.slug||"").trim())missing.push("URL Slug");
   if(!String(draft.hero_image||draft.image||"").trim())missing.push("产品主图");
   if(!String(draft.short_description||"").trim())missing.push("简短介绍");
   if(!draft.specifications||!Object.keys(draft.specifications as Record<string,unknown>).length)missing.push("技术参数");
   if(missing.length){setError("暂不能发布。请先补齐："+missing.join("、")+"。");return;}
  }
  const actionText=publish?"发布当前草稿到公开网站":"从公开网站撤回";
  if(!window.confirm(`确认将产品“${product.name}”${actionText}？${publish?"发布后访客将看到已审核的官网版本。":"撤回后网站将不再显示该产品，CRM 档案和内部价格保留。"}`))return;
  setBusy(true);setError("");setNotice("");
  try{
   if(publish){const publication=await req<any>("rpc/crm_publish_product_website_content",{method:"POST",body:JSON.stringify({p_product_id:product.id})});if(publication?.published!==true)throw new Error(publication?.error||"发布失败，数据库已记录异常。");const verification=await req<any>("rpc/crm_verify_product_publication",{method:"POST",body:JSON.stringify({p_product_id:product.id})});if(!verification.consistent)throw new Error("发布后核验失败：网站版本与批准快照不一致，已记录异常，不能报告发布成功。");}
   else await req("rpc/crm_unpublish_product_website_content",{method:"POST",body:JSON.stringify({p_product_id:product.id})});
   await loadProducts();
   setNotice(publish?"官网已发布，且数据库核验确认网站版本与批准版本一致。":"产品已从网站撤回；CRM 产品档案和内部价格均予以保留。");
  }catch(e){setError(e instanceof Error?e.message:"产品网站发布操作失败。请确认草稿完整并检查管理员权限。");}
  finally{setBusy(false);}
 }
 async function createFactory(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{await req("crm_factories",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({...factoryDraft,status:"active"})});setFactoryDraft({factory_code:"",name:"",contact_name:"",email:"",phone:"",address:""});setFactoryOpen(false);setNotice("工厂档案已创建。现在可以为工厂分配账号并录入产品。");await loadProducts();}catch(e){setError(e instanceof Error?e.message:"工厂创建失败。");}finally{setBusy(false);}}
 async function adminAction(action:string,payload:Record<string,unknown>){const response=await fetch(API+"/functions/v1/crm-admin",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action,...payload})});const data=await response.json() as {success?:boolean;data?:unknown;error?:string};if(!response.ok||!data.success)throw new Error(data.error||"管理员操作失败。");return data.data;}
 function beginEditAccount(a:Profile){
  setEditingAccount(a);
  setEditAccountDraft({username:a.username,email:a.email,full_name:a.full_name,role:a.role,factory_id:a.factory_id||""});
  setError("");setNotice("");
 }
 async function saveAccountEdit(e:React.FormEvent){
  e.preventDefault();if(!editingAccount)return;
  setBusy(true);setError("");setNotice("");
  try{await adminAction("update_user",{user_id:editingAccount.user_id,...editAccountDraft});setEditingAccount(null);setNotice("账户资料与角色已更新。若修改了登录邮箱，请使用新邮箱登录。");await loadAccounts();}
  catch(e){setError(e instanceof Error?e.message:"账户资料更新失败。");}
  finally{setBusy(false);}
 }
 async function uploadBrandingImage(file:File,kind:"logo"|"stamp"){
  if(!profile)throw new Error("登录状态已失效。");
  if(!["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("Logo/签章仅支持 PNG、JPG 或 WebP 图片。");
  if(file.size>5*1024*1024)throw new Error("单张图片不能超过 5 MB。");
  const ext=file.type==="image/jpeg"?"jpg":file.type==="image/webp"?"webp":"png";
  const folder=profile.role==="admin"?"company":`factory/${profile.factory_id}`;
  const path=`${folder}/${kind}-${Date.now()}.${ext}`;
  const response=await fetch(API+"/storage/v1/object/crm-branding/"+path,{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+token,"Content-Type":file.type,"x-upsert":"false"},body:file});
  if(!response.ok)throw new Error("图片上传失败："+await response.text());
  return API+"/storage/v1/object/public/crm-branding/"+path;
 }
 async function saveBranding(e:React.FormEvent){
  e.preventDefault();if(!profile)return;
  setBusy(true);setError("");setNotice("");
  try{
   const logo_url=brandingLogo?await uploadBrandingImage(brandingLogo,"logo"):brandingDraft.logo_url||null;
   const stamp_url=brandingStamp?await uploadBrandingImage(brandingStamp,"stamp"):brandingDraft.stamp_url||null;
   const scope=profile.role==="admin"?"company":"factory";
   const payload={scope,factory_id:scope==="factory"?profile.factory_id:null,logo_url,stamp_url,legal_name:brandingDraft.legal_name.trim()||null,address:brandingDraft.address.trim()||null,telephone:brandingDraft.telephone.trim()||null,email:brandingDraft.email.trim()||null,website:brandingDraft.website.trim()||null,bank_name:brandingDraft.bank_name.trim()||null,bank_address:brandingDraft.bank_address.trim()||null,beneficiary:brandingDraft.beneficiary.trim()||null,account_number:brandingDraft.account_number.trim()||null,swift_code:brandingDraft.swift_code.trim()||null,updated_by:userId};
   if(branding?.id)await req("crm_branding_settings?id=eq."+encodeURIComponent(branding.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(payload)});
   else await req("crm_branding_settings",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(payload)});
   setNotice("Logo、签章与报价主体/银行资料已保存。");await loadBranding();
  }catch(e){setError(e instanceof Error?e.message:"报价单品牌设置保存失败。");}
  finally{setBusy(false);}
 }
 async function createAccount(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{await adminAction("create_user",accountDraft);setAccountDraft({username:"",email:"",full_name:"",password:"",role:"sales",factory_id:""});setAccountOpen(false);setNotice("CRM 用户已创建，可以将账号和初始密码交付给对应人员。");await loadAccounts();}catch(e){setError(e instanceof Error?e.message:"账号创建失败。");}finally{setBusy(false);}}
 async function saveQuote(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
    let targetCustomerId=quoteCustomerId;
    if(quoteNewCustomerMode){
      const draft=quoteNewCustomerDraft;
      if(!draft.company_name.trim()||!draft.contact_name.trim()||!draft.email.trim()||!draft.country.trim())throw new Error("新客户必须填写公司名称、联系人、邮箱和国家。");
      const created=await req<Customer[]>("crm_customers?select=id",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({...draft,company_name:draft.company_name.trim(),contact_name:draft.contact_name.trim(),email:draft.email.trim().toLowerCase(),country:draft.country.trim(),owner_id:userId,source:"manual",status:"prospect",tags:["quotation"]})});
      if(!created[0]?.id)throw new Error("新客户档案创建失败。");
      targetCustomerId=created[0].id;
      await loadCustomers();
    }else if(!customers.some(x=>x.id===targetCustomerId))throw new Error("请先选择客户。");
    if(!quoteItems.length) throw new Error("报价至少需要一条产品明细。");
    const linesForRpc=quoteItems.map(line=>({product_id:line.product_id,price_basis:line.price_basis,quantity:Number(line.quantity)}));
    const factoryIds=[...new Set(quoteItems.map(line=>products.find(p=>p.id===line.product_id)?.factory_id).filter((x):x is string=>Boolean(x)))];
    let brandRows:Branding[]=[];
    if(factoryIds.length===1)brandRows=await req<Branding[]>("crm_branding_settings?select=*&scope=eq.factory&factory_id=eq."+encodeURIComponent(factoryIds[0])+"&limit=1");
    if(!brandRows.length)brandRows=await req<Branding[]>("crm_branding_settings?select=*&scope=eq.company&limit=1");
    const quoteBrand=brandRows[0]||null;
    const sellerSnapshot={
      company_name:quoteBrand?.legal_name||"YOUJIU",address:quoteBrand?.address||"",
      telephone:quoteBrand?.telephone||"",email:quoteBrand?.email||"",
      website:quoteBrand?.website||"https://www.almcp.com",
      bank_name:quoteBrand?.bank_name||"",bank_address:quoteBrand?.bank_address||"",
      beneficiary:quoteBrand?.beneficiary||"",account_number:quoteBrand?.account_number||"",
      swift_code:quoteBrand?.swift_code||""
    };
    const result=await req<{id:string;quote_no:string}>("rpc/crm_create_quote",{
      method:"POST",
      body:JSON.stringify({p_quote:{
        customer_id:targetCustomerId,valid_until:quoteValidUntil||null,incoterm:quoteIncoterm,
        loading_port:quoteLoadingPort,destination_port:quoteDestinationPort,
        payment_terms:quotePaymentTerms,delivery_terms:quoteDeliveryTerms,packaging_terms:quotePackagingTerms,warranty_terms:quoteWarrantyTerms,remarks:quoteRemarks,
        seller_snapshot:sellerSnapshot,branding_snapshot:quoteBrand||{}
      },p_items:linesForRpc})
    });
    setQuoteOpen(false);setQuoteItems([]);setQuoteCustomerId("");setQuoteNewCustomerMode(false);setQuoteNewCustomerDraft({company_name:"",contact_name:"",email:"",country:"",city:"",phone:"",whatsapp:""});setQuoteValidUntil("");
    setQuoteLoadingPort("");setQuoteDestinationPort("");setQuotePaymentTerms("");setQuoteDeliveryTerms("");setQuotePackagingTerms("");setQuoteWarrantyTerms("");setQuoteRemarks("");
    setNotice("报价单 "+result.quote_no+" 已保存为草稿。请检查后再发送给客户。");
    await loadQuotes();
  }catch(e){setError(e instanceof Error?e.message:"报价保存失败。");}
  finally{setBusy(false);}
}
async function openQuote(quote:Quote){
   setSelectedQuote(quote);setError("");setNotice("");
   setQuoteEditDraft({valid_until:quote.valid_until||"",incoterm:quote.incoterm||"FOB",loading_port:quote.loading_port||"",destination_port:quote.destination_port||"",payment_terms:quote.payment_terms||"",delivery_terms:quote.delivery_terms||"",packaging_terms:quote.packaging_terms||"",warranty_terms:quote.warranty_terms||"",remarks:quote.remarks||""});
   try{
    const [items,logs]=await Promise.all([
     req<QuoteItem[]>("crm_quote_items?select=*&quote_id=eq."+encodeURIComponent(quote.id)+"&order=line_no.asc&limit=500"),
     req<QuoteEmailLog[]>("crm_quote_email_logs?select=id,recipient,subject,method,sent_at,body,metadata&quote_id=eq."+encodeURIComponent(quote.id)+"&order=sent_at.desc&limit=100")
    ]);
    setQuoteDetailItems(items);setQuoteOriginalItemIds(items.map(x=>x.id));setQuoteEmailLogs(logs);
   }catch(e){setError(e instanceof Error?e.message:"报价明细或邮件记录加载失败。");}
  }
  function updateQuoteDetailLine(id:string,key:"quantity"|"unit_price"|"packing_quantity",value:string){
   setQuoteDetailItems(rows=>rows.map(row=>{
    if(row.id!==id)return row;
    if(key==="packing_quantity")return {...row,packing_quantity:value===""?null:Number(value)};
    const updated={...row,[key]:value===""?0:Number(value)};
    updated.line_total=Number(updated.quantity)*Number(updated.unit_price);
    return updated;
   }));
  }
  function addQuoteDetailLine(){
   if(!selectedQuote)return;
   const product=products.find(p=>p.id===quoteLineDraft.product_id);
   const price=publicQuotePrices.find(p=>p.product_id===quoteLineDraft.product_id&&p.price_basis===quoteLineDraft.price_basis&&p.status==="approved"&&p.is_active);
   const packing=productPrices.find(p=>p.product_id===quoteLineDraft.product_id);
   if(!product||!price){setError("请选择已批准对外报价价格的产品及报价类型。");return;}
   const value=price.unit_price;
   const quantity=Number(quoteLineDraft.quantity);
   if(!Number.isFinite(quantity)||quantity<price.min_order_quantity){setError("数量不能低于 MOQ："+price.min_order_quantity);return;}
   setQuoteDetailItems(rows=>[...rows,{
    id:"new-"+crypto.randomUUID(),quote_id:selectedQuote.id,product_id:product.id,factory_id:product.factory_id,
    line_no:rows.length+1,model_code:product.model_code,product_name:product.name,
    description:product.short_description||null,price_basis:quoteLineDraft.price_basis,quantity,
    packing_quantity:packing?.packing_quantity_40hq??null,unit_price:Number(value),line_total:Number(value)*quantity,
    product_snapshot:{id:product.id,slug:product.slug,name:product.name,model_code:product.model_code,category:product.category,specifications:product.specifications||{},min_order_quantity:price.min_order_quantity,currency:price.currency},
    image_url:product.hero_image||product.image
   }]);
   setError("");
  }
  async function saveQuoteDetail(e:React.FormEvent){
   e.preventDefault();if(!selectedQuote)return;
   if(selectedQuote.status==="converted"){setError("已转订单的报价单不能再修改。");return;}
   if(!quoteDetailItems.length){setError("报价单至少保留一条产品明细。");return;}
   if(quoteDetailItems.some(x=>!Number.isFinite(Number(x.quantity))||Number(x.quantity)<=0||!Number.isFinite(Number(x.unit_price))||Number(x.unit_price)<0)){setError("报价明细数量必须大于零，单价不能小于零。");return;}
   setBusy(true);setError("");setNotice("");
   try{
    await req("crm_quotes?id=eq."+encodeURIComponent(selectedQuote.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({
      valid_until:quoteEditDraft.valid_until||null,incoterm:quoteEditDraft.incoterm||null,
      loading_port:quoteEditDraft.loading_port||null,destination_port:quoteEditDraft.destination_port||null,
      payment_terms:quoteEditDraft.payment_terms||null,delivery_terms:quoteEditDraft.delivery_terms||null,
      packaging_terms:quoteEditDraft.packaging_terms||null,warranty_terms:quoteEditDraft.warranty_terms||null,
      remarks:quoteEditDraft.remarks||null,updated_at:new Date().toISOString()
    })});
    const keptIds=quoteDetailItems.filter(x=>!x.id.startsWith("new-")).map(x=>x.id);
    for(const removedId of quoteOriginalItemIds.filter(x=>!keptIds.includes(x))){
      await req("crm_quote_items?id=eq."+encodeURIComponent(removedId),{method:"DELETE",headers:{Prefer:"return=minimal"}});
    }
    for(let i=0;i<quoteDetailItems.length;i++){
     const item=quoteDetailItems[i];
     const payload={line_no:i+1,product_name:item.product_name,description:item.description,quantity:Number(item.quantity),unit_price:Number(item.unit_price),packing_quantity:item.packing_quantity,line_total:Number(item.quantity)*Number(item.unit_price)};
     if(item.id.startsWith("new-")){
      await req("crm_quote_items",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({
       quote_id:selectedQuote.id,product_id:item.product_id,factory_id:item.factory_id,...payload,
       model_code:item.model_code,price_basis:item.price_basis,packing_quantity:item.packing_quantity,
       product_snapshot:item.product_snapshot,image_url:item.image_url
      })});
     }else{
      await req("crm_quote_items?id=eq."+encodeURIComponent(item.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(payload)});
     }
    }
    const refreshed=await req<Quote[]>("crm_quotes?select=*&id=eq."+encodeURIComponent(selectedQuote.id)+"&limit=1");
    if(refreshed[0])await openQuote(refreshed[0]);
    await loadQuotes();setNotice("报价条款及产品明细已保存，USD/CNY 总额由数据库自动重算。");
   }catch(e){setError(e instanceof Error?e.message:"报价修改失败。请检查产品、价格和数据权限。");}
   finally{setBusy(false);}
  }
  function previewQuotePdf(){
   if(!selectedQuote)return;
   const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));
   const brand=selectedQuote.branding_snapshot||{};
   const seller=selectedQuote.seller_snapshot||{};
   const buyer=selectedQuote.buyer_snapshot||{};
   const logo=String(brand.logo_url||"");const stamp=String(brand.stamp_url||"");
   const rows=quoteDetailItems.map(item=>{const snapshot=item.product_snapshot||{};const specs=snapshot.specifications&&typeof snapshot.specifications==="object"?Object.entries(snapshot.specifications as Record<string,unknown>).slice(0,8).map(([k,v])=>esc(k)+": "+esc(v)).join(" · "):"";const image=item.image_url?"<img class='product-image' src='"+esc(item.image_url)+"' alt='"+esc(item.model_code||item.product_name)+"'>":"";const currency=item.price_basis.endsWith("CNY")?"CNY":"USD";return "<tr><td>"+image+"</td><td><strong>"+esc(item.model_code||"—")+"</strong><br>"+esc(item.product_name)+"<br><small>"+esc(item.description||"")+"</small><br><small class='specs'>"+specs+"</small></td><td>"+esc(item.price_basis.replace("_"," / "))+"</td><td class='num'>"+esc(item.quantity)+"</td><td class='num'>"+esc(cash(Number(item.unit_price),currency))+"</td><td class='num'>"+esc(cash(Number(item.line_total),currency))+"</td><td class='num'>"+esc(snapshot.min_order_quantity||"—")+"</td><td class='num'>"+esc(item.packing_quantity||"—")+"</td></tr>";}).join("");
   const fields=[["Incoterms",selectedQuote.incoterm],["Validity",selectedQuote.valid_until],["Loading Port",selectedQuote.loading_port],["Destination Port",selectedQuote.destination_port],["Payment Terms",selectedQuote.payment_terms],["Delivery Terms",selectedQuote.delivery_terms],["Packaging",selectedQuote.packaging_terms],["Warranty",selectedQuote.warranty_terms]];
   let html="<!doctype html><html><head><meta charset='utf-8'><title>Quotation "+esc(selectedQuote.quote_no)+"</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#18232d;font-size:10px;line-height:1.45}h1{font-size:24px;letter-spacing:.08em;margin:0}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #263746;padding-bottom:12px}.top img{max-width:180px;max-height:60px;object-fit:contain}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0}.panel{border:1px solid #cbd5df;padding:10px;min-height:88px}.panel b{display:block;font-size:9px;color:#586779;text-transform:uppercase;margin-bottom:5px}.terms{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:12px 0}.field{border:1px solid #d7dfe7;padding:6px;min-height:28px}.field b{display:block;font-size:8px;color:#647282;text-transform:uppercase}table{width:100%;border-collapse:collapse;margin-top:12px}th{background:#e9eef2;text-align:left;font-size:8px;text-transform:uppercase}td,th{border:1px solid #cbd5df;padding:6px;vertical-align:top}.num{text-align:right;white-space:nowrap}.product-image{width:86px;height:64px;object-fit:contain;background:#f8fafc;border-radius:5px}.specs{color:#64748b;font-size:8px}.totals{text-align:right;font-size:12px;font-weight:bold;margin-top:10px;line-height:1.7}.bank{margin-top:14px;border:1px solid #cbd5df;padding:10px;line-height:1.6}.sign{display:flex;justify-content:flex-end;min-height:80px;margin-top:20px}.sign img{max-width:140px;max-height:78px;object-fit:contain}.footer{margin-top:18px;border-top:1px solid #ccd5dd;padding-top:7px;font-size:8px;color:#657382}</style></head><body>";
   html+="<div class='top'><div>"+(logo?"<img src='"+esc(logo)+"' alt='Logo'>":"<strong>"+esc(seller.company_name||"YOUJIU")+"</strong>")+"</div><div style='text-align:right'><h1>QUOTATION</h1><div><b>Quotation No.:</b> "+esc(selectedQuote.quote_no)+"</div><div><b>Date:</b> "+esc(new Date(selectedQuote.created_at).toLocaleDateString("en-GB"))+"</div><div><b>Valid Until:</b> "+esc(selectedQuote.valid_until||"—")+"</div></div></div>";
   html+="<div class='meta'><div class='panel'><b>Seller / Exporter</b><strong>"+esc(seller.company_name||"YOUJIU")+"</strong><div>"+esc(seller.address)+"</div><div>"+esc(seller.telephone)+" · "+esc(seller.email)+"</div><div>"+esc(seller.website)+"</div></div><div class='panel'><b>Buyer / Importer</b><strong>"+esc(buyer.company_name)+"</strong><div>"+esc(buyer.contact_name)+"</div><div>"+esc(buyer.address)+"</div><div>"+esc(buyer.country)+" · "+esc(buyer.city)+"</div><div>"+esc(buyer.email)+"</div></div></div>";
   html+="<div class='terms'>"+fields.map(([k,v])=>"<div class='field'><b>"+esc(k)+"</b>"+esc(v)+"</div>").join("")+"</div>";
   html+="<table><thead><tr><th>IMAGE</th><th>MODEL / SPECIFICATIONS</th><th>PRICE BASIS</th><th class='num'>QTY</th><th class='num'>UNIT PRICE</th><th class='num'>AMOUNT</th><th class='num'>MOQ</th><th class='num'>40HQ QTY</th></tr></thead><tbody>"+(rows||"<tr><td colspan='8'>No items</td></tr>")+"</tbody></table>";
   html+="<div class='totals'>TOTAL USD: "+esc(selectedQuote.total_usd)+"<br>TOTAL CNY: "+esc(selectedQuote.total_cny)+"</div>";
   html+="<div class='bank'><b>BANKING DETAILS</b><br>Bank Name: "+esc(seller.bank_name)+"<br>Bank Address: "+esc(seller.bank_address)+"<br>Beneficiary: "+esc(seller.beneficiary)+"<br>Account No.: "+esc(seller.account_number)+"<br>SWIFT: "+esc(seller.swift_code)+"</div>";
   html+="<div class='sign'>"+(stamp?"<img src='"+esc(stamp)+"' alt='Company Stamp'>":"<span>Authorized Signature / Company Stamp</span>")+"</div><div class='footer'>"+esc(seller.company_name||"YOUJIU")+" · "+esc(seller.website||"https://www.almcp.com")+" · This quotation is subject to the terms stated above.</div></body></html>";
   setQuotePreviewHtml(html);
   setQuotePreviewZoom(100);
   setQuotePreviewFullScreen(false);
   setQuotePreviewOpen(true);
  }
  async function createQuoteEmailDraft(){
   if(!selectedQuote)return;
   setBusy(true);setError("");setNotice("");
   try{
    const response=await fetch("/api/quotes/send",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({quoteId:selectedQuote.id})});
    const result=await response.json().catch(()=>({error:"Server returned an unreadable response"}));
    if(!response.ok)throw new Error(result.error||"报价邮件发送失败。");
    const logs=await req<QuoteEmailLog[]>("crm_quote_email_logs?select=id,recipient,subject,method,sent_at,body,metadata&quote_id=eq."+encodeURIComponent(selectedQuote.id)+"&order=sent_at.desc&limit=100");
    setQuoteEmailLogs(logs);
    const refreshed=await req<Quote[]>("crm_quotes?select=*&id=eq."+encodeURIComponent(selectedQuote.id)+"&limit=1");
    if(refreshed[0])setSelectedQuote(refreshed[0]);
    await loadQuotes();
    setNotice("报价单 "+String(result.quoteNo||selectedQuote.quote_no)+" 已通过 Resend 提交发送至 "+String(result.recipient||"客户邮箱")+"。请注意：邮件服务商接受不等于客户最终收件箱送达。");
   }catch(e){setError(e instanceof Error?e.message:"报价邮件发送失败。");}
   finally{setBusy(false);}
  }
  async function convertQuote(id:string){
  setBusy(true);setError("");setNotice("");
  try{
    const orderId=await req<string>("rpc/crm_convert_quote_to_order",{method:"POST",body:JSON.stringify({p_quote_id:id})});
    setNotice("报价已成功转为订单。订单 ID："+String(orderId));
    await Promise.all([loadQuotes(),loadOrders()]);
  }catch(e){setError(e instanceof Error?e.message:"报价转订单失败。");}
  finally{setBusy(false);}
}
function addQuoteLine(){
  const product=products.find(p=>p.id===quoteLineDraft.product_id);
  const price=publicQuotePrices.find(p=>p.product_id===quoteLineDraft.product_id&&p.price_basis===quoteLineDraft.price_basis&&p.status==="approved"&&p.is_active);
  if(!product||!price){setError("请选择已批准对外报价价格的产品及报价类型。");return;}
  if(Number(quoteLineDraft.quantity)<price.min_order_quantity){setError("数量不能低于 MOQ："+price.min_order_quantity);return;}
  setError("");
  setQuoteItems(v=>[...v,{id:crypto.randomUUID(),...quoteLineDraft}]);
  setQuoteLineDraft(v=>({...v,product_id:""}));
}


 async function changePassword(e:React.FormEvent){e.preventDefault();setError("");setNotice("");if(newPassword.length<8){setError("新密码至少需要 8 位。");return;}if(newPassword!==confirmPassword){setError("两次输入的新密码不一致。");return;}setBusy(true);try{const r=await fetch(API+"/auth/v1/user",{method:"PUT",headers:hdr(token),body:JSON.stringify({password:newPassword})});if(!r.ok)throw new Error(await r.text());setNewPassword("");setConfirmPassword("");setNotice("登录密码已修改。");}catch(e){setError(e instanceof Error?e.message:"密码修改失败。");}finally{setBusy(false);}}

 const filteredCustomers=useMemo(()=>customers.filter(c=>(statusFilter==="all"||c.status===statusFilter)&&(!search||[c.company_name,c.contact_name,c.email||"",c.country].join(" ").toLowerCase().includes(search.toLowerCase()))),[customers,statusFilter,search]);
 const filteredProducts=useMemo(()=>products.filter(p=>{
  const keywordMatch=!productSearch||[p.name,p.model_code||"",p.category].join(" ").toLowerCase().includes(productSearch.toLowerCase());
  const exactMatch=!productExactModel||(p.model_code||"").trim().toLowerCase()===productExactModel.trim().toLowerCase();
  const factoryMatch=!productFactoryFilter||p.factory_id===productFactoryFilter;
  const specs=Object.entries(p.specifications||{}).map(([k,v])=>k+" "+v).join(" ");
  const custom=Object.entries(p.custom_attributes||{}).map(([k,v])=>k+" "+String(v??"")).join(" ");
  const powerMatch=!productPowerFilter||/power/i.test(specs+" "+custom)&&((specs+" "+custom).toLowerCase().includes(productPowerFilter.toLowerCase()));
  const batteryValues=[...Object.entries(p.specifications||{}),...Object.entries(p.custom_attributes||{})].filter(([k])=>/battery/i.test(k)).map(([,v])=>String(v??"")).join(" ");
  const batteryMatch=!productBatteryFilter||batteryValues.toLowerCase().includes(productBatteryFilter.toLowerCase());
  const website=productWebsiteRecords.find(x=>x.product_id===p.id);const publicationMatch=productPublicationFilter==="all"||(productPublicationFilter==="published"&&p.published)||(productPublicationFilter==="draft"&&!p.published&&Boolean(website))||(productPublicationFilter==="missing"&&!p.published&&!website);return keywordMatch&&exactMatch&&factoryMatch&&powerMatch&&batteryMatch&&publicationMatch;
 }),[products,productSearch,productExactModel,productPowerFilter,productBatteryFilter,productFactoryFilter,productPublicationFilter,productWebsiteRecords]);
 const menu:Array<{id:Module;label:string;icon:string;roles:Role[]}>=[
  {id:"dashboard",label:"销售看板",icon:"▦",roles:["admin","sales"]},
  {id:"customers",label:"客户与跟进",icon:"◎",roles:["admin","sales"]},
  {id:"prospects",label:"AI 海外客户公海",icon:"⌕",roles:["admin","sales"]},
  {id:"products",label:"产品库",icon:"▣",roles:["admin","sales","factory"]},
  {id:"media-library",label:"图片资产库",icon:"▧",roles:["admin","sales"]},
  {id:"media-seo",label:"图片 SEO 管理",icon:"◈",roles:["admin","sales"]},
  {id:"quotes",label:"报价单",icon:"▤",roles:["admin","sales"]},
  {id:"orders",label:"订单管理",icon:"▧",roles:["admin","sales"]},
  {id:"documents",label:"外贸单据 CI / PI / PL",icon:"▤",roles:["admin","sales"]},
  {id:"accounts",label:"账户管理",icon:"♙",roles:["admin"]},
  {id:"branding",label:"系统设置 / Logo 与签章",icon:"◇",roles:["admin","factory"]},
  {id:"password",label:"修改密码",icon:"⌑",roles:["admin","sales","factory"]}
 ];
 const filteredAccounts=useMemo(()=>accounts.filter(a=>(accountRoleFilter==="all"||a.role===accountRoleFilter)&&(!accountSearch||[a.username,a.full_name,a.email].join(" ").toLowerCase().includes(accountSearch.toLowerCase()))),[accounts,accountRoleFilter,accountSearch]);
 const routeParts=pathname.split("/").filter(Boolean);
 const segment=routeParts[1]||"dashboard";
 const isProductNewRoute=segment==="products"&&routeParts[2]==="new";
 const isProductEditRoute=segment==="products"&&routeParts.length===4&&routeParts[3]==="edit";
 const isProductDetailRoute=segment==="products"&&routeParts.length===3&&routeParts[2]!=="new";
 const routeProduct=isProductDetailRoute?products.find(p=>p.id===routeParts[2]):undefined;
 const isProductFormRoute=isProductNewRoute||isProductEditRoute;
 const handledProductRoute=useRef("");
 const pageTitle=isProductNewRoute?"新建产品":isProductEditRoute?"编辑产品":menu.find(x=>x.id===module)?.label||"CRM";
 useEffect(()=>{
  const routeModule=(["dashboard","customers","prospects","products","media-library","media-seo","quotes","orders","documents","accounts","branding","password"] as string[]).includes(segment)?segment as Module:"dashboard";
  setModule(profile?.role==="factory"?"products":routeModule);
  if(segment==="products"&&profile?.role&&handledProductRoute.current!==pathname){
   if(isProductNewRoute){resetProductDraft();handledProductRoute.current=pathname;}
   else if(isProductEditRoute){
    const product=products.find(p=>p.id===routeParts[2]);
    if(product){beginEditProduct(product);handledProductRoute.current=pathname;}
   }else{setProductOpen(false);setProductPreviewOpen(false);setProductMediaPicker(null);handledProductRoute.current=pathname;}
  }
 },[pathname,profile?.role,products]);
 const go=(id:Module)=>{setModule(id);setDrawer(false);setError("");setNotice("");router.push(id==="dashboard"?"/crm":"/crm/"+id);};

 if(!authReady)return <main className="min-h-screen bg-[#07111F] flex items-center justify-center p-5 text-slate-200"><div className="rounded-xl border border-white/10 bg-white/5 px-6 py-5 text-sm">正在恢复 CRM 登录会话…</div></main>;
 if(!profile)return <main className="min-h-screen bg-[#f3f6f8] flex items-center justify-center p-5">
  <form onSubmit={login} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
   <div className="text-xs font-bold tracking-[.22em] text-emerald-700">YOUJIU BUSINESS SYSTEM</div>
   <h1 className="mt-3 text-2xl font-black text-slate-900">外贸 CRM 管理系统</h1>
   <p className="mt-2 text-sm text-slate-500">使用管理员分配的账号和密码登录</p>
   <label className="mt-6 block text-sm font-semibold">用户名 / 登录邮箱<input required type="text" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="请输入管理员分配的用户名或邮箱" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none focus:border-emerald-600"/></label>
   <label className="mt-4 block text-sm font-semibold">密码<input required type="password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none focus:border-emerald-600"/></label>
   {error&&<p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
   {notice&&<p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
   <button disabled={loading} className="mt-6 w-full rounded-lg bg-slate-900 px-4 py-3 font-bold text-white disabled:opacity-50">{loading?"正在登录…":"登录系统"}</button>
   <p className="mt-4 text-xs leading-5 text-slate-400">账号由系统管理员创建并分配角色；本系统不开放公开注册。</p>
  </form>
 </main>;

 const btn="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-50";
 const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-600";
 const panel="rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
 return <div className="min-h-screen bg-[#f3f6f8] text-slate-900">
  {drawer&&<button aria-label="关闭菜单遮罩" onClick={()=>setDrawer(false)} className="fixed inset-0 z-30 bg-black/40 lg:hidden"/>}
  <aside className={"fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#101923] text-white transition-transform lg:translate-x-0 "+(drawer?"translate-x-0":"-translate-x-full")}>
   <div className="flex h-16 items-center justify-between border-b border-white/10 px-5"><div><div className="font-black tracking-widest">YOUJIU</div><div className="text-[10px] tracking-[.2em] text-slate-400">TRADE CRM</div></div><button onClick={()=>setDrawer(false)} className="text-slate-400 lg:hidden">✕</button></div>
   <nav className="flex-1 space-y-1 overflow-y-auto p-3">{menu.filter(x=>profile.role&&x.roles.includes(profile.role)).map(item=><button key={item.id} onClick={()=>go(item.id)} className={"flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm "+(module===item.id?"bg-emerald-600 font-bold text-white":"text-slate-300 hover:bg-white/10")}><span className="w-5 text-center">{item.icon}</span>{item.label}</button>)}</nav>
   <div className="border-t border-white/10 p-4"><div className="text-sm font-semibold">{profile.full_name}</div><div className="mt-1 text-xs text-slate-400">{roleLabels[profile.role]}</div><button onClick={logout} className="mt-4 w-full rounded-lg border border-white/20 px-3 py-2 text-sm text-slate-200 hover:bg-white/10">退出登录</button></div>
  </aside>
  <div className="min-h-screen lg:pl-64">
   <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-7"><div className="flex items-center gap-3"><button onClick={()=>setDrawer(true)} className="rounded-lg border border-slate-200 px-3 py-2 lg:hidden">☰</button><div><div className="text-xs text-slate-400">YOUJIU / TRADE CRM</div><h1 className="font-bold">{pageTitle}</h1></div></div><div className="hidden text-right sm:block"><div className="text-sm font-semibold">{profile.full_name}</div><div className="text-xs text-slate-400">{profile.email}</div></div></header>
   <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-7">
    {error&&<div role="alert" className="whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}<button onClick={()=>setError("")} className="float-right font-bold">×</button></div>}
    {notice&&<div role="status" className="whitespace-pre-wrap rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}<button onClick={()=>setNotice("")} className="float-right font-bold">×</button></div>}

    {module==="dashboard"&&profile.role!=="factory"&&<div className="space-y-5">
     <div><h2 className="text-xl font-black">销售经营概览</h2><p className="mt-1 text-sm text-slate-500">统计范围由当前账号的数据权限自动控制；已取消订单不计入业绩。</p></div>
     <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      {[["客户总数",kpis.customers.toLocaleString()],["成交客户",kpis.won.toLocaleString()],["客户转化率",kpis.conversion.toFixed(2)+"%"],["订单数量",kpis.orders.toLocaleString()],["订单总额 USD",cash(kpis.usd,"USD")],["订单总额 CNY",cash(kpis.cny,"CNY")]].map(([l,v])=><div key={l} className={panel}><div className="text-xs text-slate-500">{l}</div><div className="mt-2 text-2xl font-black tabular-nums">{v}</div></div>)}
     </div>
     <div className={panel}><div className="mb-4 flex items-center justify-between"><h3 className="font-bold">销售人员业绩对比</h3><span className="text-xs text-slate-400">USD / CNY 分开统计</span></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["业务员","订单 USD","订单 CNY","订单数","客户数","成交客户","转化率"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{perf.map(p=><tr key={p.sales_user_id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{p.full_name} <span className="text-xs text-slate-400">({p.username})</span></td><td className="px-3 py-3">{cash(p.order_total_usd,"USD")}</td><td className="px-3 py-3">{cash(p.order_total_cny,"CNY")}</td><td className="px-3 py-3">{p.order_count}</td><td className="px-3 py-3">{p.customer_count}</td><td className="px-3 py-3">{p.won_customer_count}</td><td className="px-3 py-3 font-bold">{Number(p.conversion_rate).toFixed(2)}%</td></tr>)}{!perf.length&&<tr><td colSpan={7} className="px-3 py-10 text-center text-slate-400">暂无销售业绩数据</td></tr>}</tbody></table></div></div>
    </div>}

    {module==="media-library"&&profile.role!=="factory"&&<MediaLibrary token={token}/>}
    {module==="media-seo"&&profile.role!=="factory"&&<MediaSeoManager token={token}/>}
    {module==="prospects"&&profile.role!=="factory"&&<ProspectPool token={token} userId={userId} role={profile.role} onOpenCustomer={async(id)=>{try{const existing=customers.find(c=>c.id===id);const customer=existing||await req<Customer[]>("crm_customers?select=*&id=eq."+encodeURIComponent(id)+"&limit=1").then(rows=>rows[0]);if(!customer)throw new Error("客户档案不存在或当前账号无权查看");setModule("customers");await openCustomer(customer);}catch(e){setError(e instanceof Error?e.message:"打开客户档案失败");}}}/>}
    {module==="customers"&&profile.role!=="factory"&&<div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">客户档案与跟进</h2><p className="mt-1 text-sm text-slate-500">维护客户资料、跟进时间线，并反查该客户关联的报价与订单。</p></div><button onClick={()=>{setCustomerOwnerId(userId);setCustomerOpen(!customerOpen);}} className={btn}>＋ 新建客户</button></div>
      {customerOpen&&<form onSubmit={saveCustomer} className={panel}><h3 className="mb-4 font-bold">新建客户档案</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
       {([["company_name","公司名称",true],["contact_name","联系人",true],["email","邮箱",false],["phone","电话",false],["whatsapp","WhatsApp",false],["website","网站",false],["country","国家/地区",true],["city","城市",false],["address","详细地址",false],["tags","标签（逗号分隔）",false]] as [string,string,boolean][]).map(([k,l,reqd])=><label key={k} className="text-sm font-semibold">{l}<input required={Boolean(reqd)} className={input+" mt-1.5"} value={(customerDraft as Record<string,string>)[k]} onChange={e=>setCustomerDraft(v=>({...v,[k]:e.target.value}))}/></label>)}
       <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">备注<textarea className={input+" mt-1.5 min-h-20"} value={customerDraft.notes} onChange={e=>setCustomerDraft(v=>({...v,notes:e.target.value}))}/></label>
       {profile.role==="admin"&&<label className="text-sm font-semibold">负责人<select value={customerOwnerId||userId} onChange={e=>setCustomerOwnerId(e.target.value)} className={input+" mt-1.5"}><option value={userId}>当前管理员（本人）</option>{accounts.filter(a=>a.role==="sales"&&a.is_active).map(a=><option key={a.user_id} value={a.user_id}>{a.full_name} · {a.username}</option>)}{customerEditOwnerId!==userId&&!accounts.some(a=>a.user_id===customerEditOwnerId&&a.role==="sales"&&a.is_active)&&<option value={customerEditOwnerId}>保留原负责人（已停用或非在职销售员）</option>}</select></label>}
      </div><div className="mt-4 flex gap-2"><button disabled={busy} className={btn}>保存客户</button><button type="button" onClick={()=>setCustomerOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">取消</button></div></form>}
      <div className={panel}><div className="mb-4 flex flex-wrap gap-2"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索公司、联系人、邮箱或国家" className={input+" max-w-sm"}/><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className={input+" max-w-44"}><option value="all">全部客户状态</option>{Object.entries({prospect:"潜在客户",following:"跟进中",won:"已成交",lost:"已流失"}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><button onClick={loadCustomers} className="rounded-lg border border-slate-300 px-3 text-sm">刷新</button></div>
       <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["公司 / 联系人","国家/城市","邮箱 / 电话","状态","下次跟进","操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>
        {filteredCustomers.map(c=><tr key={c.id} className="border-t border-slate-100"><td className="px-3 py-3"><div className="font-bold">{c.company_name}</div><div className="mt-1 text-xs text-slate-500">{c.contact_name}</div></td><td className="px-3 py-3">{c.country}{c.city?", "+c.city:""}</td><td className="px-3 py-3"><div>{c.email||"—"}</div><div className="text-xs text-slate-500">{c.phone||c.whatsapp||"—"}</div></td><td className="px-3 py-3"><select value={c.status} onChange={e=>void req("crm_customers?id=eq."+encodeURIComponent(c.id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:e.target.value})}).then(()=>loadCustomers()).catch(x=>setError(String(x)))} className="rounded-md border border-slate-200 bg-white px-2 py-1">{Object.entries({prospect:"潜在客户",following:"跟进中",won:"已成交",lost:"已流失"}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></td><td className="px-3 py-3">{d(c.next_followup_at)}</td><td className="px-3 py-3"><button onClick={()=>void openCustomer(c)} className="font-bold text-emerald-700">档案 / 跟进 →</button></td></tr>)}
        {!filteredCustomers.length&&<tr><td colSpan={6} className="px-3 py-10 text-center text-slate-400">{busy?"正在加载…":"暂无符合条件的客户"}</td></tr>}
       </tbody></table></div>
      </div>
      {selected&&<div className={panel}>
       <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{selected.company_name}</h3><p className="text-sm text-slate-500">{selected.contact_name} · {selected.country}{selected.city?", "+selected.city:""}</p></div><div className="flex flex-wrap gap-2"><button onClick={()=>beginEditCustomer(selected)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">编辑客户资料</button><button onClick={()=>void deleteCustomer()} className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">删除客户</button><button onClick={()=>setSelected(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">关闭</button></div></div>
       <div className="mt-3 flex flex-wrap gap-4 text-sm"><span>{selected.email||"无邮箱"}</span><span>{selected.phone||"无电话"}</span><span>{selected.whatsapp||"无 WhatsApp"}</span>{selected.website&&<a href={selected.website} target="_blank" rel="noreferrer" className="text-emerald-700 underline">{selected.website}</a>}</div>
       {customerEditOpen&&<form onSubmit={saveCustomerEdit} className="mt-5 rounded-lg bg-slate-50 p-4"><h4 className="font-bold">编辑客户档案</h4><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {([["company_name","公司名称",true],["contact_name","联系人",true],["email","邮箱",false],["phone","电话",false],["whatsapp","WhatsApp",false],["website","网站",false],["country","国家/地区",true],["city","城市",false],["address","详细地址",false],["tags","标签（逗号分隔）",false]] as [string,string,boolean][]).map(([k,l,reqd])=><label key={k} className="text-sm font-semibold">{l}<input required={Boolean(reqd)} className={input+" mt-1.5"} value={(customerEditDraft as Record<string,string>)[k]} onChange={e=>setCustomerEditDraft(v=>({...v,[k]:e.target.value}))}/></label>)}
        <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">备注<textarea className={input+" mt-1.5 min-h-20"} value={customerEditDraft.notes} onChange={e=>setCustomerEditDraft(v=>({...v,notes:e.target.value}))}/></label>
        {profile.role==="admin"&&<label className="text-sm font-semibold">负责人<select value={customerEditOwnerId||selected.owner_id} onChange={e=>setCustomerEditOwnerId(e.target.value)} className={input+" mt-1.5"}><option value={userId}>当前管理员（本人）</option>{accounts.filter(a=>a.role==="sales"&&a.is_active).map(a=><option key={a.user_id} value={a.user_id}>{a.full_name} · {a.username}</option>)}</select></label>}
       </div><div className="mt-4 flex gap-2"><button disabled={busy} className={btn}>保存客户修改</button><button type="button" onClick={()=>setCustomerEditOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">取消</button></div></form>}
       <div className="mt-5 flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">客户状态</span><select value={selected.status} onChange={e=>void updateCustomer({status:e.target.value as Customer["status"]})} className="rounded-md border border-slate-300 px-3 py-2 text-sm">{Object.entries({prospect:"潜在客户",following:"跟进中",won:"已成交",lost:"已流失"}).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
       <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <form onSubmit={addFollowup} className="rounded-lg bg-slate-50 p-4"><h4 className="font-bold">新增跟进记录</h4><label className="mt-3 block text-sm">跟进方式<select value={followupDraft.method} onChange={e=>setFollowupDraft(v=>({...v,method:e.target.value}))} className={input+" mt-1"}>{["email","whatsapp","phone","video_call","meeting","trade_show","other"].map(x=><option key={x}>{x}</option>)}</select></label><label className="mt-3 block text-sm">跟进内容<textarea required minLength={2} value={followupDraft.summary} onChange={e=>setFollowupDraft(v=>({...v,summary:e.target.value}))} className={input+" mt-1 min-h-24"}/></label><label className="mt-3 block text-sm">下次跟进日期<input type="datetime-local" value={followupDraft.next_followup_at} onChange={e=>setFollowupDraft(v=>({...v,next_followup_at:e.target.value}))} className={input+" mt-1"}/></label><button disabled={busy} className={btn+" mt-3"}>保存跟进</button></form>
        <div><h4 className="font-bold">跟进时间线</h4><div className="mt-3 space-y-3">{followups.map(f=><div key={f.id} className="border-l-2 border-emerald-500 pl-3"><div className="flex justify-between gap-2 text-xs text-slate-400"><span>{f.method}</span><span>{new Date(f.followed_at).toLocaleString("zh-CN")}</span></div><p className="mt-1 whitespace-pre-wrap text-sm">{f.summary}</p>{f.next_followup_at&&<p className="mt-1 text-xs text-emerald-700">下次跟进：{new Date(f.next_followup_at).toLocaleString("zh-CN")}</p>}</div>)}{!followups.length&&<p className="text-sm text-slate-400">暂无跟进记录</p>}</div></div>
       </div>
       <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div><h4 className="font-bold">关联报价单</h4><div className="mt-3 space-y-2">{relatedQuotes.map(q=><div key={q.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm"><span className="font-semibold">{q.quote_no} · {labels[q.status]||q.status}</span><span>{cash(q.total_usd,"USD")} / {cash(q.total_cny,"CNY")}</span></div>)}{!relatedQuotes.length&&<p className="text-sm text-slate-400">暂无关联报价。</p>}</div></div>
        <div><h4 className="font-bold">关联订单</h4><div className="mt-3 space-y-2">{relatedOrders.map(o=><div key={o.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm"><span className="font-semibold">{o.order_no} · {labels[o.status]||o.status}</span><span>{cash(o.total_usd,"USD")} / {cash(o.total_cny,"CNY")}</span></div>)}{!relatedOrders.length&&<p className="text-sm text-slate-400">暂无关联订单。</p>}</div></div>
       </div>
       <div className="mt-6">
        <h4 className="font-bold">客户报价邮件记录</h4>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
         {relatedEmailLogs.map(log=><div key={log.id} className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="font-semibold">{log.subject||"Quotation email"}</div>
          <div className="mt-1 text-xs text-slate-500">{log.recipient} · {log.method} · {log.sent_at?new Date(log.sent_at).toLocaleString("zh-CN"):""}</div>
          <p className="mt-2 text-xs text-amber-700">CRM 记录的是邮件草稿/操作；除非邮件服务返回确认，不代表已发送或已送达。</p>
         </div>)}
         {!relatedEmailLogs.length&&<p className="text-sm text-slate-400">暂无客户邮件记录。</p>}
        </div>
       </div>
      </div>}
     </div>}

    {module==="products"&&<div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
     <section className="min-w-0 space-y-4">
     {!isProductDetailRoute&&<div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-black">产品库 / 工厂报价维护</h2><p className="mt-1 text-sm text-slate-500">工厂仅维护本厂产品和价格；销售员只读产品库；管理员管理全部工厂产品。</p></div>
      {profile.role!=="sales"&&!isProductFormRoute&&<button onClick={()=>router.push("/crm/products/new")} className={btn}>＋ 新增产品</button>}
     </div>}
     {!isProductDetailRoute&&(productOpen||isProductFormRoute)&&<form onSubmit={saveProduct} className={panel+" space-y-5"}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold">{productDraft.id?"编辑产品":"新增工厂产品"}</h3><p className="mt-1 text-xs text-slate-500">CRM 是唯一产品资料入口。官网内容独立保存为草稿，需管理员发布后才更新线上页面。</p></div><div className="flex gap-2"><button type="button" onClick={()=>setProductPreviewOpen(true)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">预览官网内容</button><button type="button" onClick={()=>{setProductOpen(false);router.push("/crm/products");}} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">返回产品列表</button></div></div>
      <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3"><h4 className="text-sm font-bold">内容质量自检</h4><div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4"><div className="rounded bg-slate-50 p-2"><p className="text-slate-500">资料完整度</p><strong>{[productDraft.name,productDraft.model_code,productDraft.short_description,productDraft.description,productDraft.hero_image,productDraft.specifications_text,productDraft.features_text].filter(x=>String(x||"").trim()).length}/7</strong></div><div className="rounded bg-slate-50 p-2"><p className="text-slate-500">SEO标题</p><strong>{productDraft.seo_title.length}/60</strong></div><div className="rounded bg-slate-50 p-2"><p className="text-slate-500">Meta描述</p><strong>{productDraft.seo_description.length}/155</strong></div><div className="rounded bg-slate-50 p-2"><p className="text-slate-500">营销模块</p><strong>{productWebsiteBlocks.length} 个</strong></div></div><p className="mt-2 text-xs text-slate-500">风险提醒：AI生成内容需人工核实参数、认证和功能声明；该自检只依据当前编辑器资料和长度，不代表事实验证或搜索排名保证。</p></div>
<div className="my-3 rounded-xl border border-emerald-200 bg-white p-3 space-y-3"><div className="flex items-center justify-between gap-2"><h4 className="font-bold">AI审核闭环</h4><button type="button" onClick={()=>void loadProductWorkflow(productDraft.id)} className="rounded border px-2 py-1 text-xs">刷新审核记录</button></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-sm">{(["seo","keywords","completeness","content_quality","risk"] as const).map(k=><div key={k} className="rounded bg-slate-50 p-2"><div className="text-xs text-slate-500">{({seo:"SEO",keywords:"关键词",completeness:"资料完整度",content_quality:"内容质量",risk:"风险"} as any)[k]}</div><strong>{workflow?.score_breakdown?.[k]??"—"}</strong></div>)}</div><div className="text-sm font-bold">总分：{workflow?.score_total??"尚未评分"} / 100 · 状态：{workflow?.status||"未提交"}</div>{workflow?.risk_flags?.length>0&&<div className="rounded bg-amber-50 p-2 text-sm text-amber-800"><b>风险提示</b><ul className="list-disc pl-5">{workflow.risk_flags.map((r:any,i:number)=><li key={i}>{typeof r==="string"?r:JSON.stringify(r)}</li>)}</ul></div>}<label className="block text-sm">审核备注<textarea value={reviewNote} onChange={e=>setReviewNote(e.target.value)} className={input+" mt-1 min-h-20"}/></label><div className="flex flex-wrap gap-2"><button type="button" disabled={workflowBusy} onClick={()=>void runContentReview("score")} className="rounded border px-3 py-2 text-sm">评分/保存审核</button><button type="button" disabled={workflowBusy} onClick={()=>void runContentReview("review")} className="rounded border px-3 py-2 text-sm">提交审核</button><button type="button" disabled={workflowBusy} onClick={()=>void runContentReview("revision")} className="rounded border px-3 py-2 text-sm">退回修改</button><button type="button" disabled={workflowBusy||profile.role!=="admin"} onClick={()=>void runContentReview("approve")} className="rounded bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">批准</button></div><div className="max-h-56 overflow-y-auto border-t pt-2"><div className="mb-2 text-sm font-bold">历史记录</div>{reviewLog.map((row:any)=><div key={row.id} className="border-b py-2 text-xs"><div className="font-semibold">{row.action} · {row.from_status||"—"} → {row.to_status||"—"}</div><div className="text-slate-500">{new Date(row.created_at).toLocaleString("zh-CN")} · {row.actor_id||"系统"}</div>{row.notes&&<div className="mt-1">{row.notes}</div>}</div>)}{!reviewLog.length&&<div className="text-xs text-slate-400">暂无记录</div>}</div></div>
<div className="mb-2 grid gap-2 sm:grid-cols-2"><label className="text-xs font-semibold">目标关键词（逗号分隔）<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={aiKeywords} onChange={e=>setAiKeywords(e.target.value)} placeholder="electric motorcycle, electric scooter, OEM"/></label><label className="text-xs font-semibold">内容审核状态<select className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={aiReviewStatus} onChange={e=>setAiReviewStatus(e.target.value)}><option value="generated">AI已生成</option><option value="reviewing">审核中</option><option value="revision">需修改</option><option value="approved">已批准</option></select></label></div><div className="mb-2 flex flex-wrap gap-2"><button type="button" disabled={aiCopyBusy} onClick={()=>void generateProductWebsiteCopy("description")} className="rounded border px-2 py-1 text-xs">重写简介</button><button type="button" disabled={aiCopyBusy} onClick={()=>void generateProductWebsiteCopy("seo")} className="rounded border px-2 py-1 text-xs">重写SEO</button><button type="button" disabled={aiCopyBusy} onClick={()=>void generateProductWebsiteCopy("faq")} className="rounded border px-2 py-1 text-xs">重写FAQ</button><button type="button" onClick={()=>setAiReviewStatus("approved")} className="rounded border border-emerald-300 px-2 py-1 text-xs text-emerald-700">标记批准</button></div><div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-bold text-indigo-900">AI 产品内容生成</h4><p className="text-xs text-slate-500">生成英文详情、SEO、卖点及官网模块草稿；不自动发布。</p></div><button type="button" disabled={aiCopyBusy||!productDraft.name.trim()} onClick={()=>void generateProductWebsiteCopy()} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{aiCopyBusy?"生成中…":"✨ 生成 / 更新内容"}</button></div>{aiCopyMessage&&<p className="mt-2 text-xs text-indigo-800">{aiCopyMessage}</p>}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
       <label className="text-sm font-semibold">产品名称<input required className={input+" mt-1.5"} value={productDraft.name} onChange={e=>setProductDraft(v=>({...v,name:e.target.value}))}/></label>
       <label className="text-sm font-semibold">ITEM 型号<input required className={input+" mt-1.5"} value={productDraft.model_code} onChange={e=>setProductDraft(v=>({...v,model_code:e.target.value}))}/></label>
       <label className="text-sm font-semibold">产品分类<select className={input+" mt-1.5"} value={productDraft.category} onChange={e=>setProductDraft(v=>({...v,category:e.target.value}))}>{cats.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
       {profile.role==="admin"&&<label className="text-sm font-semibold">所属工厂<select required className={input+" mt-1.5"} value={productDraft.factory_id} onChange={e=>{setProductDraft(v=>({...v,factory_id:e.target.value}));setProductCustomAttributes({});}}><option value="">请选择工厂</option>{factories.filter(x=>x.status==="active").map(x=><option key={x.id} value={x.id}>{x.name} ({x.factory_code})</option>)}</select></label>}
       <label className="text-sm font-semibold sm:col-span-2">简短介绍<input className={input+" mt-1.5"} value={productDraft.short_description} onChange={e=>setProductDraft(v=>({...v,short_description:e.target.value}))}/></label>
       <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">产品详细介绍<textarea rows={3} className={input+" mt-1.5"} value={productDraft.description} onChange={e=>setProductDraft(v=>({...v,description:e.target.value}))}/></label>
      </div>
      <div className="border-t border-slate-200 pt-4">
       <h4 className="font-bold">产品图片</h4>
       <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-3">
         <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">产品主图</span><button type="button" onClick={()=>setProductMediaPicker("hero")} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">从图片资产库选择</button></div>
         {productDraft.hero_image?<img src={productDraft.hero_image} alt="当前产品主图" className="mt-3 h-40 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"/>:<div className="mt-3 flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-300 text-sm text-slate-400">尚未选择主图</div>}
         <button type="button" disabled={!productDraft.hero_image} onClick={()=>setProductDraft(v=>({...v,hero_image:""}))} className="mt-2 text-xs text-red-600 disabled:opacity-40">移除主图</button>
        </div>
        <div className="rounded-xl border border-slate-200 p-3">
         <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">多角度图片</span><button type="button" onClick={()=>setProductMediaPicker("gallery")} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">从图片资产库多选</button></div>
         <p className="mt-2 text-xs text-slate-500">可一次选择多张已优化的产品图片，自动加入产品图片集。</p>
         <textarea rows={6} value={productDraft.gallery_text} onChange={e=>setProductDraft(v=>({...v,gallery_text:e.target.value}))} placeholder="已选图片 URL，每行一张；可删除不需要的 URL" className={input+" mt-2"}/>
        </div>
       </div>
      </div>
      <div className="border-t border-slate-200 pt-4">
       <h4 className="font-bold">技术参数与卖点</h4>
       <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">技术参数（每行：参数名: 参数值）<textarea rows={6} value={productDraft.specifications_text} onChange={e=>setProductDraft(v=>({...v,specifications_text:e.target.value}))} placeholder={"Motor Power: 1500W\nRated Voltage: 72V\nBattery: Lithium / Lead-acid"} className={input+" mt-1"}/></label>
        <label className="text-sm">产品卖点（每行一项）<textarea rows={6} value={productDraft.features_text} onChange={e=>setProductDraft(v=>({...v,features_text:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm sm:col-span-2">证书 / 文件（只填写已核实资料，每行一项）<textarea rows={3} value={productDraft.certifications_text} onChange={e=>setProductDraft(v=>({...v,certifications_text:e.target.value}))} className={input+" mt-1"}/></label>
       </div>
      </div>
      <div className="border-t border-slate-200 pt-4">
       <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="font-bold">官网营销内容模块</h4><p className="mt-1 text-xs text-slate-500">以下模块可自由增删、排序、停用。保存只更新官网草稿，不影响当前线上页面；管理员审核后再发布。</p></div><div className="flex gap-2"><select value={newProductWebsiteBlockType} onChange={e=>setNewProductWebsiteBlockType(e.target.value as CmsMarketingBlock["type"])} className={input+" max-w-[190px]"}>{websiteBlockOptions.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select><button type="button" onClick={addProductWebsiteBlock} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">＋ 添加模块</button></div></div>
       <div className="mt-4 space-y-3">
        {productWebsiteBlocks.map((block,index)=><section key={block.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
         <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="rounded bg-slate-200 px-2 py-1 text-xs font-bold">{index+1}</span><strong className="text-sm">{websiteBlockOptions.find(x=>x.value===block.type)?.label||block.type}</strong></div><div className="flex items-center gap-3 text-xs"><label className="flex items-center gap-1"><input type="checkbox" checked={block.enabled!==false} onChange={e=>setProductWebsiteBlocks(rows=>rows.map(x=>x.id===block.id?{...x,enabled:e.target.checked}:x))}/>在网站显示</label><button type="button" disabled={index===0} onClick={()=>moveProductWebsiteBlock(index,-1)} className="font-bold text-sky-700 disabled:text-slate-300">上移</button><button type="button" disabled={index===productWebsiteBlocks.length-1} onClick={()=>moveProductWebsiteBlock(index,1)} className="font-bold text-sky-700 disabled:text-slate-300">下移</button><button type="button" onClick={()=>removeProductWebsiteBlock(block.id)} className="font-bold text-red-700">删除</button></div></div>
         <p className="mt-2 text-xs text-slate-500">{websiteBlockOptions.find(x=>x.value===block.type)?.hint}</p>
         <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">模块标题<input value={block.content.title||""} onChange={e=>updateProductWebsiteBlock(block.id,"title",e.target.value)} className={input+" mt-1.5"}/></label>
          <label className="text-sm">眉题 / 小标题<input value={block.content.eyebrow||""} onChange={e=>updateProductWebsiteBlock(block.id,"eyebrow",e.target.value)} className={input+" mt-1.5"}/></label>
          {block.type!=="video"&&<label className="text-sm sm:col-span-2">正文 / 补充说明<textarea rows={3} value={block.content.body||""} onChange={e=>updateProductWebsiteBlock(block.id,"body",e.target.value)} className={input+" mt-1.5"}/></label>}
          {["image_text","supply_capability"].includes(block.type)&&<><label className="text-sm sm:col-span-2">上传图片（自动转 WebP，≤200 KB）<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="mt-1.5 block w-full text-xs" onChange={async e=>{const input=e.currentTarget;const file=input.files?.[0];if(!file)return;setBusy(true);try{const url=await uploadCmsImage(file);updateProductWebsiteBlock(block.id,"image_url",url);setNotice("CMS 图片已转换为 WebP 并上传。");}catch(err){setError(err instanceof Error?err.message:"图片上传失败。");}finally{setBusy(false);input.value="";}}}/><input value={block.content.image_url||""} onChange={e=>updateProductWebsiteBlock(block.id,"image_url",e.target.value)} placeholder="也可粘贴已有图片 URL" className={input+" mt-1.5"}/></label><label className="text-sm">图片说明<input value={block.content.image_alt||""} onChange={e=>updateProductWebsiteBlock(block.id,"image_alt",e.target.value)} className={input+" mt-1.5"}/></label><label className="text-sm">图片位置<select value={block.content.image_position||"left"} onChange={e=>updateProductWebsiteBlock(block.id,"image_position",e.target.value)} className={input+" mt-1.5"}><option value="left">左侧</option><option value="right">右侧</option></select></label></>}
          {block.type==="video"&&<label className="text-sm sm:col-span-2">YouTube / Vimeo 视频链接<input value={block.content.video_url||""} onChange={e=>updateProductWebsiteBlock(block.id,"video_url",e.target.value)} placeholder="https://www.youtube.com/watch?v=..." className={input+" mt-1.5"}/></label>}
          {block.type==="comparison_table"&&<label className="text-sm sm:col-span-2">表格表头（用 | 分隔）<input value={block.content.headers||""} onChange={e=>updateProductWebsiteBlock(block.id,"headers",e.target.value)} placeholder="Parameter | This model | Alternative" className={input+" mt-1.5"}/></label>}
          {["feature_grid","spec_grid","configuration","applications","comparison_table","supply_capability","faq","gallery","downloads"].includes(block.type)&&<label className="text-sm sm:col-span-2">条目内容<textarea rows={5} value={block.content.items||""} onChange={e=>updateProductWebsiteBlock(block.id,"items",e.target.value)} placeholder={block.type==="faq"?"Question | Answer\\nQuestion | Answer":block.type==="downloads"?"Specification Sheet | https://...\\nUser Manual | https://...":block.type==="comparison_table"?"Motor Power | 1200W | [confirmed alternative]\\nTire Size | 12 inch | [confirmed alternative]":block.type==="gallery"?"Front view | https://img.almcp.com/...\\nRear detail | https://img.almcp.com/...":block.type==="spec_grid"?"Rated Voltage | 72V\\nMotor Power | 1200W\\nTire Size | 12 inch":block.type==="configuration"?"Battery | Confirm chemistry and capacity with supplier\\nBranding | Subject to supplier capability and MOQ":"Front Disc Brake | Front wheel disc braking configuration\\nRear Drum Brake | Rear wheel drum braking configuration"} className={input+" mt-1.5"}/></label>}
          {block.type==="cta"&&<><label className="text-sm">按钮文字<input value={block.content.button_label||""} onChange={e=>updateProductWebsiteBlock(block.id,"button_label",e.target.value)} className={input+" mt-1.5"}/></label><label className="text-sm">按钮链接<input value={block.content.button_url||""} onChange={e=>updateProductWebsiteBlock(block.id,"button_url",e.target.value)} placeholder="/inquiry" className={input+" mt-1.5"}/></label></>}
         </div>
        </section>)}
        {!productWebsiteBlocks.length&&<div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400">尚无营销模块。可添加产品故事、核心优势、应用场景、对比表、FAQ、视频、下载资料和询盘行动区。</div>}
       </div>
      </div>
      <div className="border-t border-slate-200 pt-4">
       <h4 className="font-bold">工厂自定义规格字段</h4>
       <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {attributeDefinitions.filter(x=>x.factory_id===((profile.role==="factory"?profile.factory_id:productDraft.factory_id)||null)).map(def=><label key={def.id} className="text-sm">{def.label}{def.data_type==="select"?<select required={def.is_required} value={String(productCustomAttributes[def.field_key]??"")} onChange={e=>setProductCustomAttributes(v=>({...v,[def.field_key]:e.target.value}))} className={input+" mt-1"}><option value="">请选择</option>{def.options.map(opt=><option key={opt} value={opt}>{opt}</option>)}</select>:<input required={def.is_required} type={def.data_type==="number"?"number":"text"} value={String(productCustomAttributes[def.field_key]??"")} onChange={e=>setProductCustomAttributes(v=>({...v,[def.field_key]:e.target.value}))} className={input+" mt-1"}/>}</label>)}
        {!attributeDefinitions.some(x=>x.factory_id===((profile.role==="factory"?profile.factory_id:productDraft.factory_id)||null))&&<p className="text-xs text-slate-400">该工厂尚未建立自定义字段，可在上方“管理属性字段”中增加。</p>}
       </div>
      </div>
      <div className="border-t border-slate-200 pt-4">
       <h4 className="font-bold">网站 SEO 信息（建议填写）</h4>
       <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">SEO 标题<input maxLength={70} value={productDraft.seo_title} onChange={e=>setProductDraft(v=>({...v,seo_title:e.target.value}))} placeholder="Product name + core search keyword" className={input+" mt-1.5"}/></label>
        <label className="text-sm font-semibold">Meta Description<textarea maxLength={180} rows={2} value={productDraft.seo_description} onChange={e=>setProductDraft(v=>({...v,seo_description:e.target.value}))} placeholder="A concise, factual product summary for search results" className={input+" mt-1.5"}/></label>
       </div>
      </div>
      <div className="border-t border-slate-200 pt-4">
       <h4 className="font-bold">内部 SKD / CKD 价格</h4>
       <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {([["skd_price_usd","SKD USD"],["skd_price_cny","SKD CNY"],["ckd_price_usd","CKD USD"],["ckd_price_cny","CKD CNY"],["packing_quantity_40hq","40HQ 装箱量"]] as const).map(([key,label])=><label key={key} className="text-sm font-semibold">{label}<input type="number" min="0" step={key==="packing_quantity_40hq"?"1":"0.01"} className={input+" mt-1.5"} value={productDraft[key]} onChange={e=>setProductDraft(v=>({...v,[key]:e.target.value}))}/></label>)}
       </div>
      </div>
      <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 pt-4">
       <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={productDraft.featured} onChange={e=>setProductDraft(v=>({...v,featured:e.target.checked}))}/>首页推荐标记</label>
       <label className="flex items-center gap-2 text-sm">排序<input type="number" value={productDraft.sort_order} onChange={e=>setProductDraft(v=>({...v,sort_order:e.target.value}))} className="w-24 rounded border border-slate-300 px-2 py-1.5"/></label>
       <span className="text-xs text-slate-500">新建产品默认为草稿。保存产品资料不会自动发布；管理员在产品列表点击“发布到网站”后才会公开显示。内部 SKD/CKD 价格保存在独立权限表，不会显示在网站。</span>
       <div className="ml-auto flex flex-wrap gap-2"><button type="button" onClick={()=>setProductPreviewOpen(true)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">预览官网内容</button><button type="button" onClick={resetProductDraft} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">清空</button><button disabled={busy} className={btn}>{busy?"正在保存…":productDraft.id?"保存产品修改 / 官网草稿":"保存产品草稿"}</button></div>
      </div>
     </form>}
     {isProductDetailRoute&&<div className="space-y-5">
      {!routeProduct?<div className={panel}><p className="text-sm text-slate-500">{busy?"正在加载产品资料…":"没有找到该产品，或当前账号无权查看。"}</p><button type="button" onClick={()=>router.push("/crm/products")} className={btn+" mt-4"}>返回产品列表</button></div>:<div className="space-y-5">
       <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-xs font-bold uppercase tracking-widest text-slate-400">PRODUCT RECORD</div><h2 className="mt-1 text-2xl font-black">{routeProduct.name}</h2><p className="mt-1 text-sm text-slate-500">{routeProduct.model_code||"—"} · {routeProduct.category}</p></div><div className="flex gap-2"><button type="button" onClick={()=>router.push("/crm/products")} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">返回列表</button>{profile.role!=="sales"&&<button type="button" onClick={()=>router.push("/crm/products/"+routeProduct.id+"/edit")} className={btn}>编辑产品</button>}</div></div>
       <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="space-y-5">
        <div className={panel}><h3 className="mb-3 font-bold">产品图片</h3>{(routeProduct.hero_image||routeProduct.image)?<img src={routeProduct.hero_image||routeProduct.image||""} alt={routeProduct.name} className="max-h-[420px] w-full rounded-xl bg-slate-50 object-contain"/>:<div className="rounded-xl bg-slate-50 p-12 text-center text-sm text-slate-400">暂无主图</div>}{Boolean(routeProduct.gallery?.length)&&<div className="mt-3 grid grid-cols-3 gap-2">{routeProduct.gallery?.map((url,i)=><img key={url+i} src={url} alt={routeProduct.name+" "+(i+1)} className="aspect-square w-full rounded-lg bg-slate-50 object-contain"/>)}</div>}</div>
        <div className={panel}><h3 className="mb-3 font-bold">产品介绍</h3><p className="whitespace-pre-line text-sm leading-7 text-slate-600">{routeProduct.description||routeProduct.short_description||"暂无产品介绍"}</p></div>
        <div className={panel}><h3 className="mb-3 font-bold">技术规格</h3>{Object.entries(routeProduct.specifications||{}).length?<div className="grid gap-2 sm:grid-cols-2">{Object.entries(routeProduct.specifications||{}).map(([k,v])=><div key={k} className="flex justify-between gap-3 border-b border-slate-100 py-2 text-sm"><span className="text-slate-500">{k}</span><strong className="text-right">{String(v)}</strong></div>)}</div>:<p className="text-sm text-slate-400">暂无规格资料</p>}</div>
        <div className={panel}><h3 className="mb-3 font-bold">产品特性与认证</h3><div className="grid gap-4 sm:grid-cols-2"><div><h4 className="mb-2 text-sm font-semibold">产品特性</h4><ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{(routeProduct.features||[]).map((v,i)=><li key={i}>{v}</li>)}</ul>{!routeProduct.features?.length&&<p className="text-sm text-slate-400">暂无</p>}</div><div><h4 className="mb-2 text-sm font-semibold">认证信息</h4><ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{(routeProduct.certifications||[]).map((v,i)=><li key={i}>{v}</li>)}</ul>{!routeProduct.certifications?.length&&<p className="text-sm text-slate-400">暂无</p>}</div></div></div>
       </div><aside className="space-y-4"><div className={panel}><h3 className="mb-3 font-bold">产品状态</h3><div className="space-y-2 text-sm"><div className="flex justify-between"><span className="text-slate-500">网站状态</span><strong>{routeProduct.published?"已发布":"未发布"}</strong></div><div className="flex justify-between"><span className="text-slate-500">产品分类</span><strong>{routeProduct.category}</strong></div><div className="flex justify-between"><span className="text-slate-500">更新时间</span><strong>{d(routeProduct.updated_at)}</strong></div></div></div><div className={panel}><h3 className="mb-3 font-bold">供货价格</h3>{(()=>{const price=productPrices.find(x=>x.product_id===routeProduct.id);return price?<div className="space-y-2 text-sm">{[["SKD USD",price.skd_price_usd],["SKD CNY",price.skd_price_cny],["CKD USD",price.ckd_price_usd],["CKD CNY",price.ckd_price_cny],["40HQ 装柜量",price.packing_quantity_40hq]].map(([label,value])=><div key={String(label)} className="flex justify-between gap-2"><span className="text-slate-500">{label}</span><strong>{value==null?"—":String(value)}</strong></div>)}</div>:<p className="text-sm text-slate-400">暂无已维护价格</p>;})()}</div></aside></div>
      </div>}
     </div>}{productMediaPicker&&productOpen&&<ProductMediaPicker
      token={token}
      multiple={productMediaPicker==="gallery"}
      initialUrls={productMediaPicker==="hero"?(productDraft.hero_image?[productDraft.hero_image]:[]):productDraft.gallery_text.split("\n").map(url=>url.trim()).filter(Boolean)}
      onClose={()=>setProductMediaPicker(null)}
      onConfirm={urls=>{if(productMediaPicker==="hero"){setProductDraft(v=>({...v,hero_image:urls[0]||""}));}else{setProductDraft(v=>({...v,gallery_text:Array.from(new Set([...v.gallery_text.split("\n").map(url=>url.trim()).filter(Boolean),...urls])).join("\n")}));}}}
     />}
     {productPreviewOpen&&productOpen&&<div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/80 p-3 sm:p-8">
      <div className="mx-auto max-w-7xl overflow-hidden rounded-2xl bg-white shadow-2xl">
       <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur"><div><h3 className="font-bold">YOUJIU 产品详情页 2.0 · 实时预览</h3><p className="text-xs text-slate-500">预览当前产品资料与营销模块；保存后仍需审核批准和管理员发布。</p></div><button type="button" onClick={()=>setProductPreviewOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">关闭预览</button></div>
       <section className="bg-[#07111f] px-5 py-10 text-white md:px-10 md:py-16"><div className="mx-auto grid max-w-6xl items-center gap-8 md:grid-cols-2"><div><div className="mb-4 inline-flex rounded-full border border-lime-300/30 bg-lime-300/10 px-3 py-2 text-[10px] font-black tracking-widest text-lime-300">ELECTRIC MOTORCYCLE · B2B SUPPLY</div><div className="text-xs font-black tracking-widest text-lime-300">{productDraft.model_code||"PRODUCT MODEL"}</div><h1 className="mt-3 text-3xl font-black md:text-5xl">{productDraft.name||"Product name"}</h1><p className="mt-4 whitespace-pre-line text-sm leading-7 text-slate-300">{productDraft.short_description||"Short product introduction"}</p><p className="mt-3 text-xs leading-6 text-slate-400">Product configuration and supply options are reviewed for each target market.</p><div className="mt-6 flex flex-wrap gap-2"><a href={`/inquiry?category=${encodeURIComponent(productDraft.category)}&product=${encodeURIComponent(productDraft.name)}&model=${encodeURIComponent(productDraft.model_code)}`} target="_blank" rel="noreferrer" className="rounded bg-lime-300 px-4 py-3 text-xs font-black text-slate-950">REQUEST A QUOTE ↗</a><a href="#preview-specifications" className="rounded border border-white/20 px-4 py-3 text-xs font-bold hover:border-lime-300">VIEW SPECIFICATIONS</a></div></div><div className="rounded-xl bg-white p-3">{productDraft.hero_image?<img src={productDraft.hero_image} alt="Product hero preview" className="aspect-[4/3] w-full object-contain"/>:<div className="flex aspect-[4/3] items-center justify-center text-sm text-slate-400">Select a product hero image</div>}</div></div></section>
       <section className="border-b border-slate-200 bg-white px-5 py-5 md:px-10"><div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-3"><div className="border-l-2 border-lime-400 pl-3"><strong className="text-xl text-slate-950">5</strong><p className="text-[10px] font-bold tracking-wider text-slate-500">CLOSE SUPPLY PARTNERS</p><p className="text-xs text-slate-500">Coordinated sourcing network</p></div><div className="border-l-2 border-lime-400 pl-3"><strong className="text-sm text-slate-950">TAIZHOU + WUXI</strong><p className="text-[10px] font-bold tracking-wider text-slate-500">INDUSTRIAL SOURCING HUBS</p><p className="text-xs text-slate-500">Zhejiang and Jiangsu, China</p></div><div className="border-l-2 border-lime-400 pl-3"><strong className="text-sm text-slate-950">EV + MOTOR</strong><p className="text-[10px] font-bold tracking-wider text-slate-500">PRODUCT & COMPONENT SOURCING</p><p className="text-xs text-slate-500">Motorcycles, motors and related parts</p></div></div></section>
       <nav className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-5 py-3 backdrop-blur md:px-10"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3"><div className="flex gap-4 overflow-x-auto text-[10px] font-black tracking-wider text-slate-500"><a href="#preview-specifications" className="whitespace-nowrap">SPECIFICATIONS</a><a href="#product-content" className="whitespace-nowrap">PRODUCT DETAILS</a><a href="#buyer-inquiry" className="whitespace-nowrap">INQUIRY</a></div><a href={`/inquiry?category=${encodeURIComponent(productDraft.category)}&product=${encodeURIComponent(productDraft.name)}&model=${encodeURIComponent(productDraft.model_code)}`} target="_blank" rel="noreferrer" className="shrink-0 rounded bg-lime-300 px-3 py-2 text-[10px] font-black text-slate-950">REQUEST A QUOTE ↗</a></div></nav>
       <div id="preview-specifications" className="mx-auto max-w-6xl px-5 py-10 md:px-10"><h2 className="text-2xl font-black text-[#07111f]">Product overview & technical specifications</h2><p className="mt-3 max-w-4xl whitespace-pre-line text-sm leading-7 text-slate-600">{productDraft.description||"Product description"}</p>{productDraft.specifications_text.trim()&&<div className="mt-7 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{productDraft.specifications_text.split("\n").map(line=>{const separator=line.indexOf(":");if(separator<1)return null;const label=line.slice(0,separator).trim();const value=line.slice(separator+1).trim();if(!label||!value)return null;return <div key={label} className="flex min-h-[92px] items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-3"><ProductSpecIcon label={label}/><div className="min-w-0"><div className="text-[10px] font-semibold uppercase tracking-[.08em] text-slate-500">{label}</div><div className="mt-1 break-words text-sm font-extrabold leading-5 text-[#07111f]">{value}</div></div></div>;})}</div>}</div>
       <div id="product-content"><ProductMarketingSections blocks={productWebsiteBlocks} inquiryHref={`/inquiry?category=${encodeURIComponent(productDraft.category)}&product=${encodeURIComponent(productDraft.name)}&model=${encodeURIComponent(productDraft.model_code)}`}/></div>
       {productDraft.gallery_text.split("\n").map(x=>x.trim()).filter(Boolean).length>0&&<section className="mx-auto max-w-6xl px-5 py-12 md:px-10"><h2 className="text-2xl font-black text-[#07111f]">Product Gallery</h2><div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{productDraft.gallery_text.split("\n").map(x=>x.trim()).filter(Boolean).map((url,index)=><img key={url} src={url} alt={`Product detail ${index+1}`} className="aspect-[4/3] w-full rounded-xl bg-slate-50 object-contain"/>)}</div></section>}
       <section id="buyer-inquiry" className="bg-[#07111f] px-5 py-12 text-center text-white md:px-10"><div className="text-[10px] font-black tracking-widest text-lime-300">B2B WHOLESALE · OEM / ODM</div><h2 className="mx-auto mt-3 max-w-3xl text-3xl font-black">Discuss This Model for Your Market.</h2><p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-300">Share your target country, preferred configuration and estimated order quantity.</p><a href={`/inquiry?category=${encodeURIComponent(productDraft.category)}&product=${encodeURIComponent(productDraft.name)}&model=${encodeURIComponent(productDraft.model_code)}`} target="_blank" rel="noreferrer" className="mt-6 inline-flex rounded-md bg-lime-300 px-6 py-4 text-xs font-black text-slate-950">REQUEST A QUOTE ↗</a></section>
      </div>
     </div>}     {!isProductFormRoute&&<>
     <div className={panel}>
      <div className="mb-3 flex flex-wrap gap-1.5"><button type="button" onClick={()=>setProductPublicationFilter("all")} className={"rounded-full px-3 py-1.5 text-xs font-semibold "+(productPublicationFilter==="all"?"bg-slate-900 text-white":"border border-slate-200 text-slate-600")}>全部 {products.length}</button><button type="button" onClick={()=>setProductPublicationFilter("published")} className={"rounded-full px-3 py-1.5 text-xs font-semibold "+(productPublicationFilter==="published"?"bg-emerald-700 text-white":"border border-slate-200 text-slate-600")}>已发布 {products.filter(p=>p.published).length}</button><button type="button" onClick={()=>setProductPublicationFilter("draft")} className={"rounded-full px-3 py-1.5 text-xs font-semibold "+(productPublicationFilter==="draft"?"bg-amber-600 text-white":"border border-slate-200 text-slate-600")}>官网草稿 {products.filter(p=>!p.published&&productWebsiteRecords.some(w=>w.product_id===p.id)).length}</button><button type="button" onClick={()=>setProductPublicationFilter("missing")} className={"rounded-full px-3 py-1.5 text-xs font-semibold "+(productPublicationFilter==="missing"?"bg-slate-700 text-white":"border border-slate-200 text-slate-600")}>未建内容 {products.filter(p=>!p.published&&!productWebsiteRecords.some(w=>w.product_id===p.id)).length}</button></div><div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
       <label className="text-xs font-semibold text-slate-600">关键词<input value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="名称、型号或分类" className={input+" mt-1"}/></label>
       <label className="text-xs font-semibold text-slate-600">ITEM 精确型号<input value={productExactModel} onChange={e=>setProductExactModel(e.target.value)} placeholder="Exact model code" className={input+" mt-1"}/></label>
       <label className="text-xs font-semibold text-slate-600">功率关键词<input value={productPowerFilter} onChange={e=>setProductPowerFilter(e.target.value)} placeholder="e.g. 1500W" className={input+" mt-1"}/></label>
       <label className="text-xs font-semibold text-slate-600">电池类型<select value={productBatteryFilter} onChange={e=>setProductBatteryFilter(e.target.value)} className={input+" mt-1"}><option value="">全部电池类型</option><option value="Lithium">Lithium</option><option value="Lead-acid">Lead-acid</option></select></label>
       <label className="text-xs font-semibold text-slate-600">所属工厂<select value={productFactoryFilter} onChange={e=>setProductFactoryFilter(e.target.value)} className={input+" mt-1"}><option value="">全部工厂</option>{factories.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
       <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-5"><button onClick={loadProducts} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">刷新</button><button type="button" onClick={()=>{setProductSearch("");setProductExactModel("");setProductPowerFilter("");setProductBatteryFilter("");setProductFactoryFilter("");}} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">清空筛选</button><span className="self-center text-xs text-slate-400">筛选结果：{filteredProducts.length} 款产品</span></div>
      </div>
      {profile.role==="admin"&&<section className="mb-4 rounded-xl border border-slate-200 bg-white p-3"><button type="button" onClick={()=>setSchedulePanelOpen(v=>!v)} className="flex w-full items-center justify-between gap-2 text-left"><div><h3 className="text-sm font-bold">发布计划</h3><p className="text-[11px] text-slate-400">查看已登记的发布时间</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{products.filter(p=>Boolean((p as Product & {scheduled_publish_at?:string}).scheduled_publish_at)).length} 项计划</span></button>{schedulePanelOpen&&<div className="mt-3 space-y-2">{products.filter(p=>Boolean((p as Product & {scheduled_publish_at?:string}).scheduled_publish_at)).sort((a,b)=>String((a as Product & {scheduled_publish_at?:string}).scheduled_publish_at).localeCompare(String((b as Product & {scheduled_publish_at?:string}).scheduled_publish_at))).map(p=>{const dt=(p as Product & {scheduled_publish_at?:string}).scheduled_publish_at;return <div key={p.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2"><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{p.name}</p><p className="text-[11px] text-slate-500">{p.model_code||p.slug}</p></div><span className="shrink-0 text-xs font-medium text-sky-700">{dt?new Date(dt).toLocaleString():""}</span></div>})}{!products.some(p=>Boolean((p as Product & {scheduled_publish_at?:string}).scheduled_publish_at))&&<p className="py-3 text-center text-xs text-slate-400">目前没有登记定时发布的产品。</p>}<p className="text-[10px] text-amber-700">此面板只读取计划记录；服务器定时执行机制尚未完成。</p></div>}</section>}{profile.role==="admin"&&<section className="mb-4 rounded-xl border border-slate-200 bg-white p-3"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-bold">最近发布记录</h3><p className="text-[11px] text-slate-400">最近30条发布 / 撤回记录</p></div><button type="button" onClick={()=>void loadProducts()} className="rounded-md border border-slate-200 px-2 py-1 text-xs">刷新</button></div><div className="mt-2 space-y-1.5">{publicationHistory.slice(0,8).map(h=><div key={h.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-xs"><span className={"rounded-full px-2 py-0.5 "+(h.status==="success"||h.status==="published"?"bg-emerald-100 text-emerald-700":"bg-slate-100 text-slate-600")}>{h.action}</span><span className="font-medium">{products.find(p=>p.id===h.product_id)?.name||h.product_id}</span><span className="ml-auto text-slate-400">{d(h.created_at)}</span></div>)}{!publicationHistory.length&&<p className="py-2 text-xs text-slate-400">暂无发布记录</p>}</div></section>}      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
       {filteredProducts.map(p=>{const pr=productPrices.find(x=>x.product_id===p.id);const wc=productWebsiteRecords.find(x=>x.product_id===p.id);const pending=Boolean(p.published&&wc?.published_at&&new Date(wc.draft_updated_at).getTime()>new Date(wc.published_at).getTime());const status=p.published?(pending?"已发布 · 有修改待同步":"已发布"):(wc?"官网草稿":"未建官网内容");return <article key={p.id} className="group min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white transition-shadow hover:shadow-md">
        <div className="flex gap-3 p-3">
         <div className="h-24 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100 sm:h-28 sm:w-32">{(p.hero_image||p.image)?<img src={p.hero_image||p.image||""} alt={p.name} className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-xs text-slate-400">暂无图片</div>}</div>
         <div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-1"><h3 className="line-clamp-2 text-sm font-bold leading-5">{p.name}</h3><span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold "+(p.published?"bg-emerald-50 text-emerald-700":wc?"bg-amber-50 text-amber-700":"bg-slate-100 text-slate-500")}>{status}</span></div>
         <p className="mt-1 text-xs text-slate-500">{p.model_code||p.slug}</p><p className="mt-1 line-clamp-2 text-xs leading-4 text-slate-400">{cats.find(x=>x.value===p.category)?.label||p.category}</p>
         </div>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
         <div><span className="text-slate-400">SKD USD</span><p className="font-semibold text-slate-700">{pr?.skd_price_usd==null?"—":cash(pr.skd_price_usd,"USD")}</p></div><div><span className="text-slate-400">CKD USD</span><p className="font-semibold text-slate-700">{pr?.ckd_price_usd==null?"—":cash(pr.ckd_price_usd,"USD")}</p></div>
         <div><span className="text-slate-400">SKD CNY</span><p className="font-semibold text-slate-700">{pr?.skd_price_cny==null?"—":cash(pr.skd_price_cny,"CNY")}</p></div><div><span className="text-slate-400">CKD CNY</span><p className="font-semibold text-slate-700">{pr?.ckd_price_cny==null?"—":cash(pr.ckd_price_cny,"CNY")}</p></div>
         <div className="col-span-2 flex items-center justify-between pt-1"><span className="text-slate-400">40HQ 装箱量</span><span className="font-semibold">{pr?.packing_quantity_40hq??"—"}</span></div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-2.5">
         <button type="button" onClick={()=>router.push("/crm/products/"+p.id)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">查看</button>{profile.role!=="sales"?<><button type="button" onClick={()=>router.push("/crm/products/"+p.id+"/edit")} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50">编辑</button>{profile.role==="admin"&&<button type="button" disabled={busy} onClick={()=>void setProductWebsitePublication(p,!p.published||pending||!wc)} className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{p.published?(pending?"发布修改":!wc?"补建官网内容":"撤回网站"):"发布到网站"}</button>}<button type="button" onClick={()=>void deleteProduct(p)} className="rounded-md border border-red-100 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">删除</button></>:<span className="text-xs text-slate-400">只读</span>}
         <span className="ml-auto text-[10px] text-slate-400">更新 {d(p.updated_at)}</span>
        </div>
       </article>})}
       {!filteredProducts.length&&<div className="col-span-full rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-400">{busy?"正在加载…":"暂无产品记录。管理员可先建立工厂档案，随后录入产品。"}</div>}
      </div>
     </div>

     </>}
     </section>
{!isProductFormRoute&&!isProductDetailRoute&&<aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
      <div className="rounded-xl border border-slate-200 bg-white p-3"><h3 className="mb-3 font-bold">批量导入与产品工具</h3><ProductBulkTools token={token} role={profile.role} factories={factories} products={products} onReload={loadProducts} onMessage={(kind,message)=>{if(kind==="error")setError(message);else setNotice(message);}}/></div>
           {profile.role!=="sales"&&<div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">产品自定义属性</h3><p className="mt-1 text-xs text-slate-500">支持单行文本、数值和下拉单选。属性按工厂隔离，并写入产品自定义属性字段。</p></div><button type="button" onClick={()=>setAttributeOpen(v=>!v)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">{attributeOpen?"收起":"＋ 管理属性字段"}</button></div>
      {attributeOpen&&<form onSubmit={saveAttributeDefinition} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
       {profile.role==="admin"&&<label className="text-sm">所属工厂<select required value={attributeDraft.factory_id} onChange={e=>setAttributeDraft(v=>({...v,factory_id:e.target.value}))} className={input+" mt-1"}><option value="">请选择工厂</option>{factories.filter(x=>x.status==="active").map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
       <label className="text-sm">字段代码<input required value={attributeDraft.field_key} onChange={e=>setAttributeDraft(v=>({...v,field_key:e.target.value}))} placeholder="motor_power" className={input+" mt-1"}/></label>
       <label className="text-sm">显示名称<input required value={attributeDraft.label} onChange={e=>setAttributeDraft(v=>({...v,label:e.target.value}))} placeholder="Motor Power" className={input+" mt-1"}/></label>
       <label className="text-sm">字段类型<select value={attributeDraft.data_type} onChange={e=>setAttributeDraft(v=>({...v,data_type:e.target.value as "text"|"number"|"select"}))} className={input+" mt-1"}><option value="text">单行文本</option><option value="number">数值</option><option value="select">下拉单选</option></select></label>
       {attributeDraft.data_type==="select"&&<label className="text-sm sm:col-span-2">可选项（英文逗号分隔）<input required value={attributeDraft.options} onChange={e=>setAttributeDraft(v=>({...v,options:e.target.value}))} placeholder="Lithium, Lead-acid" className={input+" mt-1"}/></label>}
       <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={attributeDraft.is_required} onChange={e=>setAttributeDraft(v=>({...v,is_required:e.target.checked}))}/>必填字段</label>
       <div className="flex items-end"><button disabled={busy} className={btn}>保存属性定义</button></div>
      </form>}
      <div className="mt-3 flex flex-wrap gap-2">{attributeDefinitions.filter(x=>profile.role==="admin"||x.factory_id===profile.factory_id).map(x=><span key={x.id} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs">{x.label} · {x.data_type}<button type="button" onClick={()=>void deleteAttributeDefinition(x)} className="font-bold text-red-700" aria-label={"删除"+x.label}>×</button></span>)}{!attributeDefinitions.length&&<span className="text-xs text-slate-400">尚未建立自定义属性字段</span>}</div>
     </div>}

     </aside>}
    </div>}{module==="quotes"&&profile.role!=="factory"&&<div className="space-y-4">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">报价单管理</h2><p className="mt-1 text-sm text-slate-500">从客户档案和工厂产品价格创建 SKD / CKD、多币种报价。草稿保存后可检查并继续推进。</p></div><button onClick={()=>{setQuoteOpen(!quoteOpen);setQuoteItems([]);setError("");}} disabled={!products.length} className={btn}>＋ 新建报价</button></div>
     {quoteOpen&&<form onSubmit={saveQuote} className={panel+" space-y-4"}>
      <h3 className="font-bold">新建英文报价单</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
       <div className="sm:col-span-2 lg:col-span-3"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={quoteNewCustomerMode} onChange={e=>{setQuoteNewCustomerMode(e.target.checked);setQuoteCustomerId("");}}/>新客户（保存报价时自动建立客户档案）</label>{quoteNewCustomerMode?<div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{([[ "company_name","公司名称 *"],["contact_name","联系人 *"],["email","邮箱 *"],["country","国家 *"],["city","城市"],["phone","电话"],["whatsapp","WhatsApp"]] as const).map(([key,label])=><label key={key} className="text-sm font-semibold">{label}<input required={["company_name","contact_name","email","country"].includes(key)} type={key==="email"?"email":"text"} value={quoteNewCustomerDraft[key]} onChange={e=>setQuoteNewCustomerDraft(v=>({...v,[key]:e.target.value}))} className={input+" mt-1.5"}/></label>)}</div>:<label className="mt-2 block text-sm font-semibold">选择已有客户<select required={!quoteNewCustomerMode} value={quoteCustomerId} onChange={e=>setQuoteCustomerId(e.target.value)} className={input+" mt-1.5"}><option value="">请选择客户</option>{customers.map(x=><option key={x.id} value={x.id}>{x.company_name} · {x.country} · {x.contact_name}</option>)}</select></label>}</div>
       <label className="text-sm font-semibold">有效期至<input type="date" value={quoteValidUntil} onChange={e=>setQuoteValidUntil(e.target.value)} className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold">贸易术语<select value={quoteIncoterm} onChange={e=>setQuoteIncoterm(e.target.value)} className={input+" mt-1.5"}>{["EXW","FOB","CFR","CIF","DAP","DDP"].map(x=><option key={x}>{x}</option>)}</select></label>
       <label className="text-sm font-semibold">装运港<input value={quoteLoadingPort} onChange={e=>setQuoteLoadingPort(e.target.value)} placeholder="e.g. Ningbo, China" className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold">目的港<input value={quoteDestinationPort} onChange={e=>setQuoteDestinationPort(e.target.value)} placeholder="e.g. Karachi, Pakistan" className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold">付款条件<input value={quotePaymentTerms} onChange={e=>setQuotePaymentTerms(e.target.value)} placeholder="e.g. 30% T/T deposit, balance before shipment" className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold">交货条件<input value={quoteDeliveryTerms} onChange={e=>setQuoteDeliveryTerms(e.target.value)} className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold">包装条款<input value={quotePackagingTerms} onChange={e=>setQuotePackagingTerms(e.target.value)} placeholder="e.g. SKD in plywood cartons" className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold">质保条款<input value={quoteWarrantyTerms} onChange={e=>setQuoteWarrantyTerms(e.target.value)} placeholder="e.g. 12 months against manufacturing defects" className={input+" mt-1.5"}/></label>
       <label className="text-sm font-semibold sm:col-span-2">备注<textarea value={quoteRemarks} onChange={e=>setQuoteRemarks(e.target.value)} className={input+" mt-1.5 min-h-16"}/></label>
      </div>
      <div className="border-t border-slate-200 pt-4"><h4 className="font-bold">产品明细</h4><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
       <label className="text-sm">产品 / 型号<select value={quoteLineDraft.product_id} onChange={e=>setQuoteLineDraft(v=>({...v,product_id:e.target.value}))} className={input+" mt-1"}><option value="">请选择产品</option>{products.filter(p=>publicQuotePrices.some(pr=>pr.product_id===p.id&&pr.status==="approved"&&pr.is_active)).map(p=><option key={p.id} value={p.id}>{p.name} · {p.model_code||p.slug}</option>)}</select></label>
       <label className="text-sm">报价类型<select value={quoteLineDraft.price_basis} onChange={e=>setQuoteLineDraft(v=>({...v,price_basis:e.target.value}))} className={input+" mt-1"}><option value="SKD_USD">SKD · USD</option><option value="SKD_CNY">SKD · CNY</option><option value="CKD_USD">CKD · USD</option><option value="CKD_CNY">CKD · CNY</option></select></label>
       <label className="text-sm">数量<input type="number" min="0.01" step="0.01" value={quoteLineDraft.quantity} onChange={e=>setQuoteLineDraft(v=>({...v,quantity:e.target.value}))} className={input+" mt-1"}/></label>
       <div className="flex items-end"><button type="button" onClick={addQuoteLine} className="w-full rounded-lg border border-emerald-700 px-4 py-2.5 text-sm font-bold text-emerald-800">添加产品明细</button></div>
      </div>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["产品","价格类型","数量","单价","小计",""].map(x=><th key={x} className="px-3 py-2.5">{x}</th>)}</tr></thead><tbody>{quoteItems.map(line=>{const product=products.find(p=>p.id===line.product_id);const price=publicQuotePrices.find(p=>p.product_id===line.product_id&&p.price_basis===line.price_basis&&p.status==="approved"&&p.is_active);const unit=Number(price?.unit_price||0);const qty=Number(line.quantity);const currency=line.price_basis.endsWith("USD")?"USD":"CNY";return <tr key={line.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{product?.name} <span className="text-xs text-slate-400">{product?.model_code}</span></td><td className="px-3 py-3">{line.price_basis.replace("_"," · ")}</td><td className="px-3 py-3">{qty}</td><td className="px-3 py-3">{cash(unit,currency)}</td><td className="px-3 py-3 font-bold">{cash(unit*qty,currency)}</td><td className="px-3 py-3"><button type="button" onClick={()=>setQuoteItems(v=>v.filter(x=>x.id!==line.id))} className="text-xs font-bold text-red-700">移除</button></td></tr>;})}{!quoteItems.length&&<tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">请添加至少一条报价产品</td></tr>}</tbody></table></div>
      <div className="flex flex-wrap justify-end gap-4 text-sm font-bold"><span>USD 小计：{cash(quoteItems.filter(x=>x.price_basis.endsWith("USD")).reduce((sum,x)=>{const p=publicQuotePrices.find(y=>y.product_id===x.product_id&&y.price_basis===x.price_basis&&y.status==="approved"&&y.is_active);return sum+Number(p?.unit_price||0)*Number(x.quantity);},0),"USD")}</span><span>CNY 小计：{cash(quoteItems.filter(x=>x.price_basis.endsWith("CNY")).reduce((sum,x)=>{const p=publicQuotePrices.find(y=>y.product_id===x.product_id&&y.price_basis===x.price_basis&&y.status==="approved"&&y.is_active);return sum+Number(p?.unit_price||0)*Number(x.quantity);},0),"CNY")}</span></div>
      </div>
      <div className="flex flex-wrap gap-2"><button disabled={busy||!quoteItems.length||(!quoteNewCustomerMode&&!quoteCustomerId)} className={btn}>{busy?"正在保存…":"保存报价草稿"}</button><button type="button" onClick={()=>setQuoteOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">取消</button></div>
      <p className="text-xs text-slate-500">报价价格来自独立的已批准对外报价价格表；内部采购价格不会用于客户报价。</p>
     </form>}
     <div className={panel}><div className="mb-4 flex items-center justify-between"><h3 className="font-bold">报价记录</h3><button onClick={loadQuotes} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">刷新</button></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["报价编号","状态","USD 总额","CNY 总额","创建日期","操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>{quotes.map(q=><tr key={q.id} className="border-t border-slate-100"><td className="px-3 py-3 font-bold">{q.quote_no}</td><td className="px-3 py-3">{labels[q.status]||q.status}</td><td className="px-3 py-3">{cash(q.total_usd,"USD")}</td><td className="px-3 py-3">{cash(q.total_cny,"CNY")}</td><td className="px-3 py-3">{d(q.created_at)}</td><td className="px-3 py-3"><div className="flex flex-wrap gap-2"><button onClick={()=>void req<Quote[]>("crm_quotes?select=*&id=eq."+encodeURIComponent(q.id)+"&limit=1").then(rows=>rows[0]&&openQuote(rows[0])).catch(e=>setError(e instanceof Error?e.message:"报价详情加载失败。"))} className="text-xs font-bold text-sky-700">详情 / 编辑</button>{!["converted","rejected","expired"].includes(q.status)&&<button disabled={busy} onClick={()=>void convertQuote(q.id)} className="text-xs font-bold text-emerald-700">转为订单 →</button>}</div></td></tr>)}{!quotes.length&&<tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">暂无报价记录</td></tr>}</tbody></table></div></div>
     {selectedQuote&&<form onSubmit={saveQuoteDetail} className={panel+" space-y-5"}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">报价详情 / 编辑：{selectedQuote.quote_no}</h3><p className="mt-1 text-sm text-slate-500">{String(selectedQuote.buyer_snapshot?.company_name||"")} · {String(selectedQuote.buyer_snapshot?.country||"")} · {labels[selectedQuote.status]||selectedQuote.status}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={previewQuotePdf} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">英文预览 / 打印 / PDF</button><button type="button" disabled={busy} onClick={()=>void createQuoteEmailDraft()} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-bold text-emerald-800">直接发送报价邮件</button><button type="button" onClick={()=>{setSelectedQuote(null);setQuoteDetailItems([]);setQuoteEmailLogs([]);}} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">关闭</button></div></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
       <label className="text-sm">报价有效期<input type="date" value={quoteEditDraft.valid_until} onChange={e=>setQuoteEditDraft(v=>({...v,valid_until:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm">贸易术语<select value={quoteEditDraft.incoterm} onChange={e=>setQuoteEditDraft(v=>({...v,incoterm:e.target.value}))} className={input+" mt-1"}>{["EXW","FOB","CFR","CIF","DAP","DDP"].map(x=><option key={x}>{x}</option>)}</select></label>
       <label className="text-sm">装运港<input value={quoteEditDraft.loading_port} onChange={e=>setQuoteEditDraft(v=>({...v,loading_port:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm">目的港<input value={quoteEditDraft.destination_port} onChange={e=>setQuoteEditDraft(v=>({...v,destination_port:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm">付款条件<input value={quoteEditDraft.payment_terms} onChange={e=>setQuoteEditDraft(v=>({...v,payment_terms:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm">交货条件<input value={quoteEditDraft.delivery_terms} onChange={e=>setQuoteEditDraft(v=>({...v,delivery_terms:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm">包装条款<input value={quoteEditDraft.packaging_terms} onChange={e=>setQuoteEditDraft(v=>({...v,packaging_terms:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm">质保条款<input value={quoteEditDraft.warranty_terms} onChange={e=>setQuoteEditDraft(v=>({...v,warranty_terms:e.target.value}))} className={input+" mt-1"}/></label>
       <label className="text-sm sm:col-span-2 lg:col-span-3">备注<textarea value={quoteEditDraft.remarks} onChange={e=>setQuoteEditDraft(v=>({...v,remarks:e.target.value}))} className={input+" mt-1 min-h-20"}/></label>
      </div>
      <div>
       <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="font-bold">报价产品明细（可编辑数量、销售单价，可增加或移除产品）</h4><span className="text-xs text-slate-500">新增产品只读取管理员已批准的对外报价价格</span></div>
       <div className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
        <label className="text-sm">增加产品<select value={quoteLineDraft.product_id} onChange={e=>setQuoteLineDraft(v=>({...v,product_id:e.target.value}))} className={input+" mt-1"}><option value="">请选择产品</option>{products.filter(p=>publicQuotePrices.some(pr=>pr.product_id===p.id&&pr.status==="approved"&&pr.is_active)).map(p=><option key={p.id} value={p.id}>{p.name} · {p.model_code||p.slug}</option>)}</select></label>
        <label className="text-sm">报价方式<select value={quoteLineDraft.price_basis} onChange={e=>setQuoteLineDraft(v=>({...v,price_basis:e.target.value}))} className={input+" mt-1"}><option value="SKD_USD">SKD USD</option><option value="SKD_CNY">SKD CNY</option><option value="CKD_USD">CKD USD</option><option value="CKD_CNY">CKD CNY</option></select></label>
        <label className="text-sm">数量<input type="number" min="0.01" step="0.01" value={quoteLineDraft.quantity} onChange={e=>setQuoteLineDraft(v=>({...v,quantity:e.target.value}))} className={input+" mt-1"}/></label>
        <div className="flex items-end"><button type="button" onClick={addQuoteDetailLine} className="w-full rounded-lg border border-emerald-700 px-3 py-2.5 text-sm font-bold text-emerald-800">添加产品</button></div>
       </div>
       <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["型号","产品名称","报价方式","数量","单价","小计","40HQ装箱量","操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>
        {quoteDetailItems.map(item=><tr key={item.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{item.model_code||"—"}</td><td className="px-3 py-3">{item.product_name}<div className="text-xs text-slate-400">{item.description||""}</div></td><td className="px-3 py-3">{item.price_basis.replace("_"," · ")}</td><td className="px-2 py-2"><input type="number" min="0.01" step="0.01" value={item.quantity} onChange={e=>updateQuoteDetailLine(item.id,"quantity",e.target.value)} className="w-24 rounded border border-slate-200 px-2 py-2"/></td><td className="px-2 py-2"><input type="number" min="0" step="0.01" value={item.unit_price} onChange={e=>updateQuoteDetailLine(item.id,"unit_price",e.target.value)} className="w-28 rounded border border-slate-200 px-2 py-2"/></td><td className="px-3 py-3 font-bold">{cash(Number(item.quantity)*Number(item.unit_price),item.price_basis.endsWith("USD")?"USD":"CNY")}</td><td className="px-2 py-2"><input type="number" min="1" step="1" value={item.packing_quantity??""} onChange={e=>updateQuoteDetailLine(item.id,"packing_quantity",e.target.value)} className="w-24 rounded border border-slate-200 px-2 py-2"/></td><td className="px-3 py-3"><button type="button" onClick={()=>setQuoteDetailItems(rows=>rows.filter(x=>x.id!==item.id))} className="text-xs font-bold text-red-700">移除</button></td></tr>)}
        {!quoteDetailItems.length&&<tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">至少保留一条产品明细。</td></tr>}
       </tbody></table></div>
      </div>
      <div className="flex flex-wrap justify-end gap-4 text-sm font-bold"><span>USD 总额：{cash(quoteDetailItems.filter(x=>x.price_basis.endsWith("USD")).reduce((a,x)=>a+Number(x.quantity)*Number(x.unit_price),0),"USD")}</span><span>CNY 总额：{cash(quoteDetailItems.filter(x=>x.price_basis.endsWith("CNY")).reduce((a,x)=>a+Number(x.quantity)*Number(x.unit_price),0),"CNY")}</span></div>
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4"><button disabled={busy} className={btn}>{busy?"正在保存…":"保存报价修改"}</button><span className="self-center text-xs text-slate-500">金额按 USD/CNY 独立汇总；保存后报价编号不变。</span></div>
      <div className="border-t border-slate-200 pt-4"><h4 className="font-bold">邮件发送记录</h4><p className="mt-1 text-xs text-slate-500">通过服务器 Resend 发送报价邮件并记录服务商响应；服务商接受邮件不代表最终送达客户收件箱。</p>
       <div className="mt-3 space-y-2">{quoteEmailLogs.map(log=><div key={log.id} className="rounded-lg border border-slate-200 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{log.subject}</b><span className="text-xs text-slate-400">{new Date(log.sent_at).toLocaleString("zh-CN")}</span></div><div className="mt-1 text-slate-600">收件人：{log.recipient} · 方式：{log.method==="resend"?"Resend 发送":"其他记录"}</div><div className="mt-1 text-xs text-amber-700">邮件服务商接受状态以记录详情为准；最终送达需以邮件服务商事件为准。</div></div>)}{!quoteEmailLogs.length&&<p className="text-sm text-slate-400">暂无邮件草稿/发送记录。</p>}</div>
      </div>
     </form>}
     {quotePreviewOpen&&<div className="fixed inset-0 z-[70] bg-slate-950/75 p-2 sm:p-5" role="dialog" aria-modal="true" aria-label="英文报价单预览">
      <div className={"mx-auto flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-2xl "+(quotePreviewFullScreen?"w-full":"max-w-6xl")}>
       <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-3 sm:px-5">
        <div><div className="font-bold">英文报价单预览</div><div className="text-xs text-slate-500">{selectedQuote?.quote_no||""} · 缩放 {quotePreviewZoom}%</div></div>
        <div className="flex flex-wrap items-center gap-2">
         <label className="flex items-center gap-2 text-xs text-slate-600">缩放
          <input aria-label="预览缩放" type="range" min="50" max="300" step="5" value={quotePreviewZoom} onChange={e=>setQuotePreviewZoom(Number(e.target.value))} className="w-28"/>
         </label>
         <button type="button" onClick={()=>setQuotePreviewZoom(100)} className="rounded border px-2 py-1.5 text-xs">实际大小</button>
         <button type="button" onClick={()=>setQuotePreviewZoom(75)} className="rounded border px-2 py-1.5 text-xs">适合宽度</button>
         <button type="button" onClick={()=>setQuotePreviewFullScreen(v=>!v)} className="rounded border px-2 py-1.5 text-xs">{quotePreviewFullScreen?"退出全屏":"全屏"}</button>
         <button type="button" onClick={()=>quotePreviewFrame.current?.contentWindow?.print()} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">打印 / 保存 PDF</button>
         <button type="button" onClick={()=>setQuotePreviewOpen(false)} className="rounded border px-3 py-1.5 text-xs">关闭</button>
        </div>
       </div>
       <div className="min-h-0 flex-1 overflow-auto bg-slate-200 p-2 sm:p-4">
        <div className="mx-auto" style={{width:(794*quotePreviewZoom/100)+"px",height:(1123*quotePreviewZoom/100)+"px"}}><div className="bg-white shadow-lg" style={{width:"794px",height:"1123px",transform:"scale("+(quotePreviewZoom/100)+")",transformOrigin:"top left"}}>
         <iframe ref={quotePreviewFrame} title="Quotation PDF preview" srcDoc={quotePreviewHtml} className="h-full w-full border-0 bg-white"/>
        </div></div>
       </div>
      </div>
     </div>}
    </div>}{module==="orders"&&profile.role!=="factory"&&<div className="space-y-4">
     <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-black">订单管理</h2><p className="mt-2 text-sm text-slate-500">从报价转入的订单在此维护状态、预计交付日期、实际交付日期及进度历史。</p></div><button onClick={loadOrders} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">刷新订单</button></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[880px] text-left text-sm">
       <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["订单编号","客户","状态","USD 总额","CNY 总额","订单日期","预计交付","操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead>
       <tbody>{orders.map(o=><tr key={o.id} className="border-t border-slate-100">
        <td className="px-3 py-3 font-bold">{o.order_no}</td><td className="px-3 py-3">{o.buyer_snapshot?.company_name||"—"}<div className="text-xs text-slate-400">{o.buyer_snapshot?.country||""}</div></td>
        <td className="px-3 py-3">{labels[o.status]||o.status}</td><td className="px-3 py-3">{cash(o.total_usd,"USD")}</td><td className="px-3 py-3">{cash(o.total_cny,"CNY")}</td>
        <td className="px-3 py-3">{d(o.order_date)}</td><td className="px-3 py-3">{d(o.expected_delivery_date)}</td>
        <td className="px-3 py-3"><div className="flex flex-wrap gap-2"><button onClick={()=>void openOrder(o)} className="text-xs font-bold text-emerald-700">查看 / 更新进度</button><button onClick={()=>{setDocOrderId(o.id);setModule("documents");}} className="text-xs font-bold text-sky-700">外贸单据</button></div></td>
       </tr>)}
       {!orders.length&&<tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">暂无订单。可先在报价单中将有效报价转为订单。</td></tr>}
       </tbody>
      </table></div>
     </div>
     {selectedOrder&&<div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{selectedOrder.order_no}</h3><p className="mt-1 text-sm text-slate-500">{selectedOrder.buyer_snapshot?.company_name||"客户信息"} · {labels[selectedOrder.status]||selectedOrder.status}</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>void createTradeDocument("CI",selectedOrder.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">生成 CI</button><button type="button" disabled={busy} onClick={()=>void createTradeDocument("PI",selectedOrder.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">生成 PI</button><button type="button" disabled={busy} onClick={()=>void createTradeDocument("PL",selectedOrder.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">生成 PL</button><button type="button" onClick={()=>setSelectedOrder(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">关闭详情</button></div></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
       <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">USD 金额</div><div className="mt-1 font-black">{cash(selectedOrder.total_usd,"USD")}</div></div>
       <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">CNY 金额</div><div className="mt-1 font-black">{cash(selectedOrder.total_cny,"CNY")}</div></div>
       <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">订单日期</div><div className="mt-1 font-bold">{d(selectedOrder.order_date)}</div></div>
       <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">实际交付日期</div><div className="mt-1 font-bold">{d(selectedOrder.actual_delivery_date)}</div></div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
       <form onSubmit={saveOrderProgress} className="rounded-lg bg-slate-50 p-4">
        <h4 className="font-bold">更新订单状态与交付进度</h4>
        <label className="mt-3 block text-sm">订单状态<select value={orderDraft.status} onChange={e=>setOrderDraft(v=>({...v,status:e.target.value}))} className={input+" mt-1"}>{["quoted","ordered","production","shipped","completed","cancelled"].map(x=><option key={x} value={x}>{labels[x]||x}</option>)}</select></label>
        <label className="mt-3 block text-sm">本次进度说明<textarea required value={orderDraft.progress_description} onChange={e=>setOrderDraft(v=>({...v,progress_description:e.target.value}))} placeholder="例如：Production started; 30% completed." className={input+" mt-1 min-h-24"}/></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">预计交付日期<input type="date" value={orderDraft.expected_delivery_date} onChange={e=>setOrderDraft(v=>({...v,expected_delivery_date:e.target.value}))} className={input+" mt-1"}/></label><label className="text-sm">实际交付日期<input type="date" value={orderDraft.actual_delivery_date} onChange={e=>setOrderDraft(v=>({...v,actual_delivery_date:e.target.value}))} className={input+" mt-1"}/></label></div>
        <button disabled={busy} className={btn+" mt-4"}>{busy?"正在保存…":"保存订单进度"}</button>
       </form>
       <div><h4 className="font-bold">交付进度时间线</h4><div className="mt-3 space-y-3">{orderUpdates.map(u=><div key={u.id} className="border-l-2 border-emerald-500 pl-3"><div className="flex flex-wrap justify-between gap-2 text-xs text-slate-400"><span>{u.status?labels[u.status]||u.status:"进度更新"}</span><span>{new Date(u.created_at).toLocaleString("zh-CN")}</span></div><p className="mt-1 whitespace-pre-wrap text-sm">{u.progress_description}</p>{u.expected_delivery_date&&<p className="mt-1 text-xs text-slate-500">预计交付：{d(u.expected_delivery_date)}</p>}{u.actual_delivery_date&&<p className="mt-1 text-xs text-emerald-700">实际交付：{d(u.actual_delivery_date)}</p>}</div>)}{!orderUpdates.length&&<p className="text-sm text-slate-400">暂无进度记录。</p>}</div></div>
      </div>
     </div>}
    </div>}

    {module==="documents"&&profile.role!=="factory"&&<div className="space-y-4">
      <div className={panel}>
       <div><h2 className="text-xl font-black">外贸单据管理（CI / PI / PL）</h2><p className="mt-2 text-sm text-slate-500">从订单快照生成英文商业发票、形式发票与装箱单；单据与订单独立，允许编辑、重置和打印保存为 PDF。</p></div>
       <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[280px] flex-1 text-sm">选择订单<select value={docOrderId} onChange={e=>setDocOrderId(e.target.value)} className={input+" mt-1"}><option value="">请选择要生成单据的订单</option>{orders.map(o=><option key={o.id} value={o.id}>{o.order_no} · {o.buyer_snapshot?.company_name||"Customer"} · {cash(o.total_usd,"USD")}</option>)}</select></label>
        <button disabled={busy||!docOrderId} onClick={()=>void createTradeDocument("CI")} className={btn}>生成 CI</button>
        <button disabled={busy||!docOrderId} onClick={()=>void createTradeDocument("PI")} className={btn}>生成 PI</button>
        <button disabled={busy||!docOrderId} onClick={()=>void createTradeDocument("PL")} className={btn}>生成 PL</button>
       </div>
      </div>
      <div className={panel}>
       <div className="mb-4 flex items-center justify-between gap-3"><h3 className="font-bold">单据列表</h3><button onClick={loadDocs} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">刷新</button></div>
       <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["类型","单据编号","订单编号","状态","日期","操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody>
        {docs.map(x=><tr key={x.id} className="border-t border-slate-100"><td className="px-3 py-3 font-bold">{x.document_type}</td><td className="px-3 py-3">{x.document_no}</td><td className="px-3 py-3">{String(x.order_snapshot?.order_no||x.order_id)}</td><td className="px-3 py-3">{labels[x.status]||x.status}</td><td className="px-3 py-3">{d(x.document_date)}</td><td className="px-3 py-3"><button onClick={()=>void openTradeDocument(x)} className="font-bold text-emerald-700">编辑 / 预览 →</button></td></tr>)}
        {!docs.length&&<tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">暂无外贸单据。请先从上方选择订单生成。</td></tr>}
       </tbody></table></div>
      </div>
      {selectedDoc&&<form onSubmit={saveTradeDocument} className={panel+" space-y-5"}>
       <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{selectedDoc.document_type==="CI"?"商业发票 Commercial Invoice":selectedDoc.document_type==="PI"?"形式发票 Proforma Invoice":"装箱单 Packing List"}</h3><p className="mt-1 text-sm text-slate-500">来源订单：{String(selectedDoc.order_snapshot?.order_no||selectedDoc.order_id)} · {labels[selectedDoc.status]||selectedDoc.status}</p></div><button type="button" onClick={()=>setSelectedDoc(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">关闭编辑</button></div>
       <div><h4 className="font-bold">一、单据基本信息</h4><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm">单据编号<input required value={docDraft.document_no} onChange={e=>setDocDraft(v=>({...v,document_no:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">单据日期<input required type="date" value={docDraft.document_date} onChange={e=>setDocDraft(v=>({...v,document_date:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">合同/订单号<input value={docDraft.contract_no} onChange={e=>setDocDraft(v=>({...v,contract_no:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">运输唛头<input value={docDraft.shipping_marks} onChange={e=>setDocDraft(v=>({...v,shipping_marks:e.target.value}))} className={input+" mt-1"}/></label>
       </div></div>
       <div><h4 className="font-bold">二、贸易条款与银行相关条款</h4><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">贸易术语<input value={docDraft.incoterm} onChange={e=>setDocDraft(v=>({...v,incoterm:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">付款方式<input value={docDraft.payment_terms} onChange={e=>setDocDraft(v=>({...v,payment_terms:e.target.value}))} className={input+" mt-1"}/></label>
        {selectedDoc.document_type==="PI"&&<label className="text-sm">原报价有效期<input type="date" value={docDraft.quote_valid_until} onChange={e=>setDocDraft(v=>({...v,quote_valid_until:e.target.value}))} className={input+" mt-1"}/></label>}
        <label className="text-sm">交货条件<input value={docDraft.delivery_terms} onChange={e=>setDocDraft(v=>({...v,delivery_terms:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">包装条款<input value={docDraft.packaging_terms} onChange={e=>setDocDraft(v=>({...v,packaging_terms:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">质保条款<input value={docDraft.warranty_terms} onChange={e=>setDocDraft(v=>({...v,warranty_terms:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">预计交货日期<input type="date" value={docDraft.expected_delivery_date} onChange={e=>setDocDraft(v=>({...v,expected_delivery_date:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">原产国<input value={docDraft.origin} onChange={e=>setDocDraft(v=>({...v,origin:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm sm:col-span-2 lg:col-span-3">备注<textarea value={docDraft.remarks} onChange={e=>setDocDraft(v=>({...v,remarks:e.target.value}))} className={input+" mt-1 min-h-16"}/></label>
       </div></div>
       <div><h4 className="font-bold">三、运输与包装信息</h4><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([["loading_port","装运港"],["destination_port","目的港"],["container_no","集装箱号"],["seal_no","封条号"],["shipping_date","装船日期"],["package_count","总箱数/包装件数"],["gross_weight","毛重（KGS）"],["net_weight","净重（KGS）"],["volume","体积（CBM）"]] as [string,string][]).map(([k,l])=><label key={k} className="text-sm">{l}<input value={(docDraft as Record<string,string>)[k]} onChange={e=>setDocDraft(v=>({...v,[k]:e.target.value}))} className={input+" mt-1"}/></label>)}
       </div></div>
       <div><h4 className="font-bold">四、产品明细（可编辑）</h4><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[1350px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{["ITEM / Model","Product Name","Description","Qty","Unit Price","Amount","Packing / 40HQ","Packages","G.W.","N.W.","CBM"].map(x=><th key={x} className="px-2 py-2">{x}</th>)}</tr></thead><tbody>
        {docItems.map(item=><tr key={item.id} className="border-t border-slate-100">
         <td className="p-1"><input value={String(item.item_fields.model_code||"")} onChange={e=>updateDocItem(item.id,"model_code",e.target.value)} className="w-28 rounded border border-slate-200 px-2 py-2"/></td>
         <td className="p-1"><input value={String(item.item_fields.product_name||"")} onChange={e=>updateDocItem(item.id,"product_name",e.target.value)} className="w-40 rounded border border-slate-200 px-2 py-2"/></td>
         <td className="p-1"><input value={String(item.item_fields.description||"")} onChange={e=>updateDocItem(item.id,"description",e.target.value)} className="w-44 rounded border border-slate-200 px-2 py-2"/></td>
         <td className="p-1"><input type="number" min="0" step="0.01" value={String(item.item_fields.quantity??"")} onChange={e=>updateDocItem(item.id,"quantity",e.target.value)} className="w-20 rounded border border-slate-200 px-2 py-2"/></td>
         <td className="p-1"><input type="number" min="0" step="0.01" value={String(item.item_fields.unit_price??"")} onChange={e=>updateDocItem(item.id,"unit_price",e.target.value)} className="w-24 rounded border border-slate-200 px-2 py-2"/></td>
         <td className="p-1"><input value={String(item.item_fields.line_total??"")} readOnly className="w-24 rounded border border-slate-100 bg-slate-50 px-2 py-2"/></td>
         <td className="p-1"><input type="number" min="0" step="1" value={String(item.item_fields.packing_quantity_40hq??"")} onChange={e=>updateDocItem(item.id,"packing_quantity_40hq",e.target.value)} className="w-24 rounded border border-slate-200 px-2 py-2"/></td>
         <td className="p-1"><input type="number" min="0" step="1" value={String(item.item_fields.package_count??"")} onChange={e=>updateDocItem(item.id,"package_count",e.target.value)} className="w-20 rounded border border-slate-200 px-2 py-2"/></td>
         {(["gross_weight","net_weight","volume"] as string[]).map(k=><td key={k} className="p-1"><input value={String(item.item_fields[k]??"")} onChange={e=>updateDocItem(item.id,k,e.target.value)} className="w-20 rounded border border-slate-200 px-2 py-2"/></td>)}
        </tr>)}
        {!docItems.length&&<tr><td colSpan={10} className="px-3 py-6 text-center text-slate-400">该订单暂无产品明细。</td></tr>}
       </tbody></table></div></div>
       <div><h4 className="font-bold">五、声明与签署</h4><textarea value={docDraft.declaration} onChange={e=>setDocDraft(v=>({...v,declaration:e.target.value}))} className={input+" mt-3 min-h-20 w-full"}/><div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">{Boolean(selectedDoc.branding_snapshot?.logo_url)&&<span>已套用 Logo</span>}{Boolean(selectedDoc.branding_snapshot?.stamp_url)&&<span>已套用签章</span>}{!Boolean(selectedDoc.branding_snapshot?.logo_url)&&!Boolean(selectedDoc.branding_snapshot?.stamp_url)&&<span>暂无品牌图片，将使用文字抬头和签署区域</span>}</div></div>
       <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4"><button disabled={busy} className={btn}>保存单据</button><button type="button" disabled={busy} onClick={()=>void resetTradeDocument()} className="rounded-lg border border-amber-300 px-4 py-2.5 text-sm text-amber-800">按订单数据重置</button><button type="button" onClick={previewTradeDocument} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">预览 / 打印 / 保存 PDF</button></div>
      </form>}
      {docPreviewOpen&&<div className="fixed inset-0 z-[75] bg-slate-950/75 p-2 sm:p-5" role="dialog" aria-modal="true" aria-label="外贸单据预览">
       <div className={"mx-auto flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-2xl "+(docPreviewFullScreen?"w-full":"max-w-6xl")}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-3 sm:px-5">
         <div><div className="font-bold">{selectedDoc?.document_type==="CI"?"Commercial Invoice":selectedDoc?.document_type==="PI"?"Proforma Invoice":"Packing List"}</div><div className="text-xs text-slate-500">{selectedDoc?.document_no||""} · 缩放 {docPreviewZoom}%</div></div>
         <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-xs">缩放<input type="range" min="50" max="300" step="5" value={docPreviewZoom} onChange={e=>setDocPreviewZoom(Number(e.target.value))} className="w-28"/></label>
          <button type="button" onClick={()=>setDocPreviewZoom(100)} className="rounded border px-2 py-1.5 text-xs">实际大小</button>
          <button type="button" onClick={()=>setDocPreviewZoom(75)} className="rounded border px-2 py-1.5 text-xs">适合宽度</button>
          <button type="button" onClick={()=>setDocPreviewFullScreen(v=>!v)} className="rounded border px-2 py-1.5 text-xs">{docPreviewFullScreen?"退出全屏":"全屏"}</button>
          <button type="button" onClick={()=>docPreviewFrame.current?.contentWindow?.print()} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">打印 / 保存 PDF</button>
          <button type="button" onClick={()=>setDocPreviewOpen(false)} className="rounded border px-3 py-1.5 text-xs">关闭</button>
         </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-slate-200 p-2 sm:p-4">
         <div className="mx-auto" style={{width:(794*docPreviewZoom/100)+"px",height:(1123*docPreviewZoom/100)+"px"}}><div className="bg-white shadow-lg" style={{width:"794px",height:"1123px",transform:"scale("+(docPreviewZoom/100)+")",transformOrigin:"top left"}}>
          <iframe ref={docPreviewFrame} title="Trade document preview" srcDoc={docPreviewHtml} className="h-full w-full border-0 bg-white"/>
         </div></div>
        </div>
       </div>
      </div>}
     </div>}

    {module==="accounts"&&profile.role==="admin"&&<div className="space-y-4">
     <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
       <div><h2 className="text-xl font-black">账户与角色管理</h2><p className="mt-2 text-sm text-slate-500">管理用户生命周期：创建、编辑、角色与工厂分配、启用/禁用、重置密码及删除。</p></div>
       <div className="flex gap-2"><button onClick={()=>{setAccountOpen(!accountOpen);setEditingAccount(null);}} className={btn}>＋ 新建用户</button><button onClick={loadAccounts} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">刷新</button></div>
      </div>
      <div className="mt-5 border-t border-slate-200 pt-5">
       <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">工厂档案</h3><p className="mt-1 text-xs text-slate-500">先建立工厂资料，再将工厂用户绑定到对应工厂。</p></div><button onClick={()=>setFactoryOpen(!factoryOpen)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">＋ 新建工厂</button></div>
       {factoryOpen&&<form onSubmit={createFactory} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">工厂代码<input required value={factoryDraft.factory_code} onChange={e=>setFactoryDraft(v=>({...v,factory_code:e.target.value.toUpperCase()}))} className={input+" mt-1"}/></label>
        <label className="text-sm">工厂名称<input required value={factoryDraft.name} onChange={e=>setFactoryDraft(v=>({...v,name:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">联系人<input value={factoryDraft.contact_name} onChange={e=>setFactoryDraft(v=>({...v,contact_name:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">邮箱<input type="email" value={factoryDraft.email} onChange={e=>setFactoryDraft(v=>({...v,email:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">电话<input value={factoryDraft.phone} onChange={e=>setFactoryDraft(v=>({...v,phone:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">地址<input value={factoryDraft.address} onChange={e=>setFactoryDraft(v=>({...v,address:e.target.value}))} className={input+" mt-1"}/></label>
        <div className="sm:col-span-2 lg:col-span-3"><button disabled={busy} className={btn}>保存工厂</button></div>
       </form>}
       <div className="mt-3 flex flex-wrap gap-2">{factories.map(f=><span key={f.id} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs">{f.name} · {f.factory_code} · {labels[f.status]||f.status}</span>)}</div>
      </div>
      {accountOpen&&<form onSubmit={createAccount} className="mt-5 border-t border-slate-200 pt-5">
       <h3 className="font-bold">创建 CRM 用户</h3>
       <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">用户名<input required pattern="[a-z0-9][a-z0-9._-]{2,31}" title="3–32位小写英文字母、数字、点、下划线或连字符；以字母或数字开头" value={accountDraft.username} onChange={e=>setAccountDraft(v=>({...v,username:e.target.value.toLowerCase()}))} className={input+" mt-1"}/><span className="mt-1 block text-xs text-slate-500">3–32位；小写字母、数字、点、下划线、连字符。</span></label>
        <label className="text-sm">姓名<input required value={accountDraft.full_name} onChange={e=>setAccountDraft(v=>({...v,full_name:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">登录邮箱<input required type="email" value={accountDraft.email} onChange={e=>setAccountDraft(v=>({...v,email:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">初始密码（至少10位）<input required minLength={10} type="password" value={accountDraft.password} onChange={e=>setAccountDraft(v=>({...v,password:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">角色<select value={accountDraft.role} onChange={e=>setAccountDraft(v=>({...v,role:e.target.value,factory_id:e.target.value==="factory"?v.factory_id:""}))} className={input+" mt-1"}><option value="sales">销售员</option><option value="factory">工厂用户</option><option value="admin">管理员</option></select></label>
        {accountDraft.role==="factory"&&<label className="text-sm">所属工厂<select required value={accountDraft.factory_id} onChange={e=>setAccountDraft(v=>({...v,factory_id:e.target.value}))} className={input+" mt-1"}><option value="">请选择工厂</option>{factories.filter(f=>f.status==="active").map(f=><option key={f.id} value={f.id}>{f.name} · {f.factory_code}</option>)}</select></label>}
       </div>
       <div className="mt-4 flex gap-2"><button disabled={busy} className={btn}>创建用户</button><button type="button" onClick={()=>setAccountOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">取消</button></div>
       <p className="mt-2 text-xs text-slate-500">通过服务端 Supabase Auth Admin API 创建用户；服务端密钥不会发送到浏览器。</p>
      </form>}
      {editingAccount&&<form onSubmit={saveAccountEdit} className="mt-5 border-t border-slate-200 pt-5">
       <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">编辑账户：{editingAccount.username}</h3><button type="button" onClick={()=>setEditingAccount(null)} className="text-sm text-slate-500">取消编辑</button></div>
       <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">用户名<input required title="新用户名需为3–32位小写英文字母、数字、点、下划线或连字符；保留当前导入账号名也可。" value={editAccountDraft.username} onChange={e=>setEditAccountDraft(v=>({...v,username:e.target.value.toLowerCase()}))} className={input+" mt-1"}/><span className="mt-1 block text-xs text-slate-500">未更改的历史账号名可以保留；修改为新用户名时需符合3–32位规则。</span></label>
        <label className="text-sm">姓名<input required value={editAccountDraft.full_name} onChange={e=>setEditAccountDraft(v=>({...v,full_name:e.target.value}))} className={input+" mt-1"}/></label>
        <label className="text-sm">登录邮箱<input required type="email" value={editAccountDraft.email} onChange={e=>setEditAccountDraft(v=>({...v,email:e.target.value.toLowerCase()}))} className={input+" mt-1"}/></label>
        <label className="text-sm">角色<select value={editAccountDraft.role} onChange={e=>setEditAccountDraft(v=>({...v,role:e.target.value,factory_id:e.target.value==="factory"?v.factory_id:""}))} className={input+" mt-1"}><option value="sales">销售员</option><option value="factory">工厂用户</option><option value="admin">管理员</option></select></label>
        {editAccountDraft.role==="factory"&&<label className="text-sm">所属工厂<select required value={editAccountDraft.factory_id} onChange={e=>setEditAccountDraft(v=>({...v,factory_id:e.target.value}))} className={input+" mt-1"}><option value="">请选择工厂</option>{factories.filter(f=>f.status==="active").map(f=><option key={f.id} value={f.id}>{f.name} · {f.factory_code}</option>)}</select></label>}
       </div>
       <div className="mt-4 flex gap-2"><button disabled={busy} className={btn}>{busy?"正在保存…":"保存账户修改"}</button><button type="button" onClick={()=>setEditingAccount(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">取消</button></div>
       <p className="mt-2 text-xs text-slate-500">修改登录邮箱后，新邮箱立即成为登录标识；当前账号不能把自身管理员角色降级。</p>
      </form>}
     </div>
     <div className={panel}>
      <div className="mb-4 flex flex-wrap gap-2">
       <input value={accountSearch} onChange={e=>setAccountSearch(e.target.value)} placeholder="搜索用户名、姓名或邮箱" className={input+" max-w-sm"}/>
       <select value={accountRoleFilter} onChange={e=>setAccountRoleFilter(e.target.value)} className={input+" max-w-48"}><option value="all">全部角色</option><option value="admin">管理员</option><option value="sales">销售员</option><option value="factory">工厂用户</option></select>
       <span className="self-center text-xs text-slate-400">共 {filteredAccounts.length} 个账户</span>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm">
       <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["用户名","姓名","邮箱","角色","所属工厂","状态","创建时间","操作"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead>
       <tbody>{filteredAccounts.map(a=><tr key={a.user_id} className="border-t border-slate-100">
        <td className="px-3 py-3 font-semibold">{a.username}</td><td className="px-3 py-3">{a.full_name}</td><td className="px-3 py-3">{a.email}</td><td className="px-3 py-3">{roleLabels[a.role]}</td>
        <td className="px-3 py-3">{factories.find(f=>f.id===a.factory_id)?.name||"—"}</td><td className="px-3 py-3">{a.is_active?"正常":"禁用"}</td><td className="px-3 py-3">{a.created_at?new Date(a.created_at).toLocaleDateString("zh-CN"):"—"}</td>
        <td className="px-3 py-3"><div className="flex flex-wrap gap-2">
         <button onClick={()=>beginEditAccount(a)} className="text-xs font-bold text-sky-700">编辑</button>
         <button disabled={a.user_id===userId&&a.is_active} title={a.user_id===userId&&a.is_active?"不能禁用当前登录的管理员账户":""} onClick={()=>void adminAction("set_active",{user_id:a.user_id,is_active:!a.is_active}).then(()=>loadAccounts()).catch(e=>setError(e.message))} className="text-xs font-bold text-emerald-700 disabled:cursor-not-allowed disabled:opacity-35">{a.is_active?"禁用":"启用"}</button>
         <button onClick={()=>{const value=window.prompt("请输入新的初始密码（至少10位）");if(value&&value.length>=10)void adminAction("reset_password",{user_id:a.user_id,password:value}).then(()=>setNotice("密码已重置。请安全地将新密码交付给用户。")).catch(e=>setError(e.message));else if(value)setError("新密码至少需要10位。");}} className="text-xs font-bold text-slate-600">重置密码</button>
         {a.role!=="admin"&&<button onClick={()=>{if(window.confirm("确认删除该账号？若有业务历史记录，系统会阻止删除并建议禁用。"))void adminAction("delete_user",{user_id:a.user_id}).then(()=>loadAccounts()).catch(e=>setError(e.message));}} className="text-xs font-bold text-red-700">删除</button>}
        </div></td>
       </tr>)}
       {!filteredAccounts.length&&<tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">没有符合条件的账户</td></tr>}
       </tbody>
      </table></div>
     </div>
    </div>}

    {module==="branding"&&<div className="space-y-4">
      {profile.role==="admin"&&<PublicQuotePricingManager token={token} products={products} onMessage={(kind,message)=>{if(kind==="error")setError(message);else setNotice(message);}}/>}
      <div className={panel}><h2 className="text-xl font-black">报价单 Logo 与签章设置</h2><p className="mt-2 text-sm text-slate-500">{profile.role==="admin"?"维护公司级默认报价主体与银行信息。":"维护本工厂专属报价主体与 Logo/签章。" } 图片支持 PNG、JPG、WebP，单张不超过 5 MB。</p></div>
      <form onSubmit={saveBranding} className={panel+" space-y-5"}>
       <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4"><h3 className="font-bold">英文 Logo</h3>{brandingDraft.logo_url&&<img src={brandingDraft.logo_url} alt="Quotation logo" className="mt-3 max-h-24 max-w-full object-contain"/>}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setBrandingLogo(e.target.files?.[0]||null)} className="mt-3 block w-full text-sm"/>{brandingLogo&&<p className="mt-2 text-xs text-slate-500">待上传：{brandingLogo.name}</p>}<button type="button" onClick={()=>{setBrandingDraft(v=>({...v,logo_url:""}));setBrandingLogo(null);}} className="mt-3 text-xs font-semibold text-red-700">清除已保存 Logo</button></div>
        <div className="rounded-lg border border-slate-200 p-4"><h3 className="font-bold">英文签章</h3>{brandingDraft.stamp_url&&<img src={brandingDraft.stamp_url} alt="Company stamp" className="mt-3 max-h-24 max-w-full object-contain"/>}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setBrandingStamp(e.target.files?.[0]||null)} className="mt-3 block w-full text-sm"/>{brandingStamp&&<p className="mt-2 text-xs text-slate-500">待上传：{brandingStamp.name}</p>}<button type="button" onClick={()=>{setBrandingDraft(v=>({...v,stamp_url:""}));setBrandingStamp(null);}} className="mt-3 text-xs font-semibold text-red-700">清除已保存签章</button></div>
       </div>
       <div><h3 className="font-bold">报价主体资料（英文）</h3><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {([["legal_name","英文公司法定名称"],["address","公司地址"],["telephone","电话"],["email","业务邮箱"],["website","公司网站"]] as [string,string][]).map(([k,l])=><label key={k} className="text-sm font-semibold">{l}<input value={(brandingDraft as Record<string,string>)[k]} onChange={e=>setBrandingDraft(v=>({...v,[k]:e.target.value}))} className={input+" mt-1.5"}/></label>)}
       </div></div>
       <div><h3 className="font-bold">银行收款信息</h3><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {([["bank_name","银行名称"],["bank_address","银行地址"],["beneficiary","收款人/受益人"],["account_number","银行账号"],["swift_code","SWIFT Code"]] as [string,string][]).map(([k,l])=><label key={k} className="text-sm font-semibold">{l}<input value={(brandingDraft as Record<string,string>)[k]} onChange={e=>setBrandingDraft(v=>({...v,[k]:e.target.value}))} className={input+" mt-1.5"}/></label>)}
       </div></div>
       <div className="flex flex-wrap items-center gap-3"><button disabled={busy} className={btn}>{busy?"正在保存…":"保存 Logo、签章与报价资料"}</button><button type="button" onClick={loadBranding} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm">重新加载</button>{branding?.updated_at&&<span className="text-xs text-slate-400">最近更新：{new Date(branding.updated_at).toLocaleString("zh-CN")}</span>}</div>
      </form>
     </div>}

    {module==="password"&&<form onSubmit={changePassword} className={panel+" max-w-xl"}><h2 className="text-xl font-black">修改登录密码</h2><label className="mt-5 block text-sm font-semibold">新密码<input required minLength={8} type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className={input+" mt-1.5"}/></label><label className="mt-4 block text-sm font-semibold">确认新密码<input required minLength={8} type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className={input+" mt-1.5"}/></label><button disabled={busy} className={btn+" mt-5"}>更新密码</button></form>}
    <div className="text-center text-xs text-slate-400">YOUJIU Trade CRM · Supabase authenticated · Role-based access control</div>
   </main>
  </div>
 </div>;
}
