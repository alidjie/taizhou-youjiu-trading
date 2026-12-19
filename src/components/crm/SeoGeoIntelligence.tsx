"use client";
import { useCallback, useEffect, useState } from "react";

type Row = Record<string, unknown>;
type Props = { accessToken: string };

const providers: Record<string,string> = {
  google_search_console: "Google Search Console",
  bing_webmaster: "Bing Webmaster Tools",
  google_analytics: "Google Analytics 4",
  yandex_webmaster: "Yandex Webmaster",
};

export default function SeoGeoIntelligence({ accessToken }: Props) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [events,setEvents] = useState<Row[]>([]);
  const [integrations,setIntegrations] = useState<Row[]>([]);
  const [logs,setLogs] = useState<Row[]>([]);
  const [performance,setPerformance] = useState<Row[]>([]);
  const [indexRows,setIndexRows] = useState<Row[]>([]);
  const [geoRows,setGeoRows] = useState<Row[]>([]);
  const [tasks,setTasks] = useState<Row[]>([]);
  const [keywords,setKeywords] = useState<Row[]>([]);
  const [updated,setUpdated] = useState("");
  const [ga4Rows,setGa4Rows] = useState<Row[]>([]);

  const [googleSites,setGoogleSites] = useState<Array<{siteUrl:string;permissionLevel:string}>>([]);
  const [googleProperties,setGoogleProperties] = useState<Array<{property:string;display_name:string;property_type:string}>>([]);
  const [selectedSite,setSelectedSite] = useState("");
  const [selectedProperty,setSelectedProperty] = useState("");
  const [googleBusy,setGoogleBusy] = useState(false);
  const [googleConnected,setGoogleConnected] = useState(false);
  const [boundSite,setBoundSite] = useState("");
  const [boundProperty,setBoundProperty] = useState("");
  const [googleMessage,setGoogleMessage] = useState("");
  const googleAction = useCallback(async (action:string, extra:Record<string,string> = {}) => {
    const response = await fetch("/api/crm/seo/google", { method:"POST", headers:{ "Content-Type":"application/json", Authorization:"Bearer "+accessToken }, body:JSON.stringify({action,...extra}), cache:"no-store" });
    const result = await response.json() as Record<string,unknown>;
    if(!response.ok) throw new Error(String(result.error||"Google API request failed."));
    return result;
  },[accessToken]);
  const loadGoogleSites = useCallback(async () => {
    const result = await googleAction("sites");
    const sites = (result.sites||[]) as Array<{siteUrl:string;permissionLevel:string}>;
    setGoogleSites(sites);
    if(sites.length && !selectedSite) setSelectedSite(sites[0].siteUrl);
  },[googleAction,selectedSite]);
  const loadGoogleProperties = useCallback(async () => {
    const result = await googleAction("properties");
    const properties = (result.properties||[]) as Array<{property:string;display_name:string;property_type:string}>;
    setGoogleProperties(properties);
    if(properties.length && !selectedProperty) setSelectedProperty(properties[0].property);
  },[googleAction,selectedProperty]);
  useEffect(() => {
    let active = true;
    void googleAction("status").then(async status => {
      if (!active) return;
      const savedSite = String(status.site || "");
      const savedProperty = String(status.property || "");
      setGoogleConnected(Boolean(status.connected));
      setBoundSite(savedSite);
      setBoundProperty(savedProperty);
      if (!status.connected) {
        if (status.token_error) setGoogleMessage("Google 授权需要重新连接：" + String(status.token_error));
        return;
      }
      const [sitesResult, propertiesResult] = await Promise.all([googleAction("sites"), googleAction("properties")]);
      if (!active) return;
      const sites = (sitesResult.sites || []) as Array<{siteUrl:string;permissionLevel:string}>;
      const properties = (propertiesResult.properties || []) as Array<{property:string;display_name:string;property_type:string}>;
      setGoogleSites(sites);
      setGoogleProperties(properties);
      setSelectedSite(savedSite || (sites[0]?.siteUrl || ""));
      setSelectedProperty(savedProperty || (properties[0]?.property || ""));
    }).catch(e => { if (active) setGoogleMessage(e instanceof Error ? e.message : "Google 连接状态读取失败。"); });
    return () => { active = false; };
  }, [googleAction]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("seo_google_code");
    const stateValue = params.get("seo_google_state");
    const errorCode = params.get("seo_google_error");
    if (errorCode) { setGoogleMessage("Google 授权未完成：" + errorCode); window.history.replaceState({}, "", window.location.pathname); return; }
    if (!code || !stateValue) return;
    let active = true;
    setGoogleBusy(true);
    void googleAction("exchange", {code, state:stateValue}).then(async result => {
      if (!active) return;
      window.history.replaceState({}, "", window.location.pathname);
      const sites = (result.sites || []) as Array<{siteUrl:string;permissionLevel:string}>;
      setGoogleSites(sites);
      setGoogleConnected(true);
      if (sites.length) setSelectedSite(sites[0].siteUrl);
      const propertiesResult = await googleAction("properties");
      const properties = (propertiesResult.properties || []) as Array<{property:string;display_name:string;property_type:string}>;
      setGoogleProperties(properties);
      if (properties.length) setSelectedProperty(properties[0].property);
      setGoogleMessage("Google 账号已连接；请确认站点和 GA4 属性绑定。");
    }).catch(e => { if(active) setGoogleMessage(e instanceof Error?e.message:"Google 授权失败。"); })
      .finally(()=>{if(active)setGoogleBusy(false);});
    return ()=>{active=false;};
  }, [googleAction]);
  const connectGoogle = async () => {
    setGoogleBusy(true);setGoogleMessage("");
    try { const result=await googleAction("connect"); const url=String(result.authorization_url||""); if(!url) throw new Error("Google 授权地址未生成。"); window.location.assign(url); }
    catch(e) { setGoogleMessage(e instanceof Error?e.message:"无法启动 Google 授权。");setGoogleBusy(false); }
  };
  const chooseGoogleSite = async () => {
    setGoogleBusy(true);setGoogleMessage("");
    try { await googleAction("select-site",{siteUrl:selectedSite});setBoundSite(selectedSite);setGoogleMessage("Search Console 站点已绑定："+selectedSite);await load(); }
    catch(e) { setGoogleMessage(e instanceof Error?e.message:"站点绑定失败。"); }
    finally { setGoogleBusy(false); }
  };
  const chooseGoogleProperty = async () => {
    setGoogleBusy(true);setGoogleMessage("");
    try { const result=await googleAction("select-property",{propertyId:selectedProperty});setBoundProperty(selectedProperty);setGoogleMessage("GA4 属性已绑定："+String(result.property||selectedProperty));await load(); }
    catch(e) { setGoogleMessage(e instanceof Error?e.message:"GA4 属性绑定失败。"); }
    finally { setGoogleBusy(false); }
  };
  const syncGoogle = async (action:"sync-gsc"|"sync-ga4") => {
    setGoogleBusy(true);setGoogleMessage("");
    try { const result=await googleAction(action);setGoogleMessage("同步完成：读取 "+String(result.rows_read||0)+" 条，写入 "+String(result.rows_written||0)+" 条。");await load(); }
    catch(e) { setGoogleMessage(e instanceof Error?e.message:"Google 数据同步失败。"); }
    finally { setGoogleBusy(false); }
  };


  const load = useCallback(async () => {
    setBusy(true); setError("");
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
    const headers = { apikey: key || "", Authorization: "Bearer " + accessToken };
    async function get(path:string):Promise<Row[]> {
      const response = await fetch(base + "/rest/v1/" + path,{headers,cache:"no-store"});
      if(!response.ok) throw new Error("数据读取失败：" + path.split("?")[0] + " (" + response.status + ")");
      return await response.json() as Row[];
    }
    try {
      const since = new Date(Date.now()-90*86400000).toISOString().slice(0,10);
      const since30 = new Date(Date.now()-30*86400000).toISOString();
      const [e,i,l,p,ix,g,t,k,ga4] = await Promise.all([
        get("site_analytics_events?select=event_type,path,country,created_at&created_at=gte."+encodeURIComponent(since30)+"&order=created_at.desc&limit=5000"),
        get("crm_seo_integrations?select=provider,property_url,connection_status,last_synced_at,last_sync_status,last_error"),
        get("crm_seo_sync_logs?select=provider,sync_type,status,started_at,rows_written,error_message&order=started_at.desc&limit=20"),
        get("crm_seo_search_performance?select=provider,data_date,query,page_url,country,clicks,impressions,average_position&data_date=gte."+since+"&limit=10000"),
        get("crm_seo_url_index_status?select=provider,inspected_url,index_status,checked_at&order=checked_at.desc&limit=5000"),
        get("crm_geo_visibility_checks?select=platform,brand_mentioned,domain_cited,checked_at&order=checked_at.desc&limit=1000"),
        get("crm_seo_optimization_tasks?select=id,status,priority,title,page_url&order=created_at.desc&limit=100"),
        get("crm_seo_keyword_targets?select=id,keyword,locale,target_market,priority,target_url&is_active=eq.true&limit=500"),
        get("crm_seo_ga4_daily?select=data_date,landing_page,sessions,total_users,page_views,conversions&data_date=gte."+since+"&limit=10000")
      ]);
      setEvents(e);setIntegrations(i);setLogs(l);setPerformance(p);setIndexRows(ix);setGeoRows(g);setTasks(t);setKeywords(k);setGa4Rows(ga4);const gsc=i.find(x=>x.provider==="google_search_console");if(gsc?.property_url)setSelectedSite(String(gsc.property_url));const ga=i.find(x=>x.provider==="google_analytics");if(ga?.property_id)setSelectedProperty(String(ga.property_id));setUpdated(new Date().toLocaleString());
    } catch(e) { setError(e instanceof Error?e.message:"SEO/GEO 数据读取失败。"); }
    finally { setBusy(false); }
  },[accessToken]);

  useEffect(()=>{void load();},[load]);
  const n=(v:number)=>new Intl.NumberFormat("en-US").format(v);
  const clicks=performance.reduce((s,r)=>s+Number(r.clicks||0),0);
  const impressions=performance.reduce((s,r)=>s+Number(r.impressions||0),0);
  const mentions=geoRows.filter(r=>r.brand_mentioned===true).length;
  const citations=geoRows.filter(r=>r.domain_cited===true).length;
  const groupBy=(field:string)=>{const map=new Map<string,{clicks:number;impressions:number;weightedPositionTotal:number;positionWeight:number}>();for(const row of performance){const key=String(row[field]||"");if(!key)continue;const current=map.get(key)||{clicks:0,impressions:0,weightedPositionTotal:0,positionWeight:0};const rowClicks=Number(row.clicks||0);const rowImpressions=Number(row.impressions||0);current.clicks+=rowClicks;current.impressions+=rowImpressions;if(row.average_position!==null&&row.average_position!==undefined&&Number.isFinite(Number(row.average_position))&&rowImpressions>0){current.weightedPositionTotal+=Number(row.average_position)*rowImpressions;current.positionWeight+=rowImpressions;}map.set(key,current);}return [...map].map(([name,v])=>({name,...v,position:v.positionWeight?v.weightedPositionTotal/v.positionWeight:null})).sort((a,b)=>b.clicks-a.clicks||b.impressions-a.impressions).slice(0,10);};
  const topQueries=groupBy("query");
  const topPages=groupBy("page_url");
  const topCountries=(()=>{const map=new Map<string,number>();for(const row of events){const country=String(row.country||"Unknown");map.set(country,(map.get(country)||0)+1);}return [...map].map(([country,count])=>({country,count})).sort((a,b)=>b.count-a.count).slice(0,8);})();
  const card="rounded-xl border border-slate-200 bg-white p-4";
  const metric=(label:string,value:string,desc:string)=><div className={card}><div className="text-xs text-slate-500">{label}</div><div className="mt-2 text-2xl font-black">{value}</div><div className="mt-1 text-xs text-slate-400">{desc}</div></div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-xs font-bold tracking-widest text-emerald-700">SEARCH & AI VISIBILITY</div><h2 className="mt-1 text-xl font-black">SEO & GEO Intelligence</h2><p className="mt-1 text-sm text-slate-500">搜索引擎表现、网站访问、收录、AI 可见度和优化任务。</p></div><button onClick={()=>void load()} disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">{busy?"读取中…":"刷新数据"}</button></div>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">Google 官方数据源接入</h3><p className="mt-1 text-xs text-slate-500">仅申请 Search Console 与 Analytics 只读权限；授权令牌只保存在服务端加密字段。</p></div>
      <button onClick={()=>void connectGoogle()} disabled={googleBusy} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white">{googleBusy?"处理中…":googleConnected?"Google 已连接 · 重新授权":"连接 Google 账号"}</button></div>
      {googleMessage&&<p role="status" className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{googleMessage}</p>}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-3"><b className="text-sm">Google Search Console</b><div className="mt-2 flex flex-wrap gap-2">
          <button onClick={()=>void loadGoogleSites().catch(e=>setGoogleMessage(e.message))} disabled={googleBusy} className="rounded border px-3 py-2 text-xs">刷新站点列表</button>
          <select value={selectedSite} onChange={e=>setSelectedSite(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-2 text-xs"><option value="">选择站点</option>{googleSites.map(s=><option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl} · {s.permissionLevel}</option>)}</select>
          <button onClick={()=>void chooseGoogleSite()} disabled={googleBusy||!selectedSite} className="rounded bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">{selectedSite && selectedSite===boundSite?"已绑定":"绑定站点"}</button>
          <button onClick={()=>void syncGoogle("sync-gsc")} disabled={googleBusy||!selectedSite} className="rounded border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800">同步近90天</button>
        </div></div>
        <div className="rounded-lg border border-slate-200 p-3"><b className="text-sm">Google Analytics 4</b><div className="mt-2 flex flex-wrap gap-2">
          <button onClick={()=>void loadGoogleProperties().catch(e=>setGoogleMessage(e.message))} disabled={googleBusy} className="rounded border px-3 py-2 text-xs">刷新属性列表</button>
          <select value={selectedProperty} onChange={e=>setSelectedProperty(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-2 text-xs"><option value="">选择 GA4 属性</option>{googleProperties.map(p=><option key={p.property} value={p.property}>{p.display_name} · {p.property}</option>)}</select>
          <button onClick={()=>void chooseGoogleProperty()} disabled={googleBusy||!selectedProperty} className="rounded bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">{selectedProperty && selectedProperty===boundProperty?"已绑定":"绑定属性"}</button>
          <button onClick={()=>void syncGoogle("sync-ga4")} disabled={googleBusy||!selectedProperty} className="rounded border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800">同步近90天</button>
        </div></div>
      </div>
    </section>
    <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">数据更新时间：{updated||"尚未成功读取"}。搜索平台数据按官方接口更新周期显示；AI 数据属于抽样监测，不代表平台全部回答。</div>
    {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metric("网站访问事件 · 近 30 天",n(events.length),"现有第一方事件记录；非搜索点击")}
      {metric("自然搜索点击",n(clicks),"已同步的搜索平台数据")}
      {metric("自然搜索曝光",n(impressions),"已同步的搜索平台数据")}
      {metric("AI 品牌提及率",geoRows.length?(mentions/geoRows.length*100).toFixed(1)+"%":"—",`抽样 ${geoRows.length} 次；域名引用 ${citations} 次`)}
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <section className={card}><h3 className="font-bold">平台连接状态</h3><div className="mt-3 space-y-3">{["google_search_console","bing_webmaster","google_analytics","yandex_webmaster"].map(p=>{const row=integrations.find(x=>x.provider===p);return <div key={p} className="flex justify-between gap-3 border-b border-slate-100 pb-3"><div><b className="text-sm">{providers[p]}</b><p className="mt-1 text-xs text-slate-400">{String(row?.property_url||"尚未配置站点")}</p><p className="text-xs text-slate-400">最近同步：{row?.last_synced_at?new Date(String(row.last_synced_at)).toLocaleString():"暂无"}</p></div><span className="text-xs font-semibold">{String(row?.connection_status||"未连接")}</span></div>})}</div></section>
      <section className={card}><h3 className="font-bold">索引检查</h3><div className="mt-2 text-2xl font-black">{n(indexRows.length)} <span className="text-sm font-normal text-slate-500">条检查记录</span></div><p className="mt-2 text-xs text-amber-700">URL 检查记录不等于搜索引擎已收录总量。</p><h3 className="mt-5 font-bold">优化任务</h3><div className="mt-2 text-sm">待处理：{tasks.filter(x=>x.status==="open").length} · 处理中：{tasks.filter(x=>x.status==="in_progress").length} · 已完成：{tasks.filter(x=>x.status==="completed").length}</div></section>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <section className={card}><h3 className="font-bold">核心关键词库 <span className="text-xs font-normal text-slate-400">({keywords.length})</span></h3><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-2">关键词</th><th>市场</th><th>优先级</th></tr></thead><tbody>{keywords.slice(0,30).map(r=><tr key={String(r.id)} className="border-t border-slate-100"><td className="py-2 font-semibold">{String(r.keyword)}</td><td>{String(r.target_market)}</td><td>{String(r.priority)}</td></tr>)}</tbody></table>{!keywords.length&&<p className="py-3 text-xs text-slate-400">尚未建立关键词库。</p>}</div></section>
      <section className={card}><h3 className="font-bold">最近同步记录</h3><div className="mt-3 space-y-2">{logs.slice(0,10).map((r,i)=><div key={i} className="border-t border-slate-100 pt-2 text-xs"><b>{providers[String(r.provider)]||String(r.provider)}</b> · {String(r.status)} · 写入 {String(r.rows_written||0)} 条<div className="mt-1 text-slate-400">{String(r.started_at)}</div>{Boolean(r.error_message)&&<div className="text-red-600">{String(r.error_message)}</div>}</div>)}{!logs.length&&<p className="text-xs text-slate-400">尚无同步记录。</p>}</div></section>
    </div>
    <section className={card}><h3 className="font-bold">GA4 访问表现 · 近 90 天</h3><p className="mt-1 text-xs text-slate-400">GA4 Property 授权后手动同步；落地页维度，非 Search Console 自然搜索数据。</p><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-2">日期</th><th>落地页</th><th>Sessions</th><th>Users</th><th>Page views</th><th>Conversions</th></tr></thead><tbody>{ga4Rows.slice(0,50).map((r,i)=><tr key={i} className="border-t border-slate-100"><td className="py-2">{String(r.data_date)}</td><td className="max-w-64 truncate">{String(r.landing_page)}</td><td>{n(Number(r.sessions||0))}</td><td>{n(Number(r.total_users||0))}</td><td>{n(Number(r.page_views||0))}</td><td>{Number(r.conversions||0).toFixed(1)}</td></tr>)}</tbody></table>{!ga4Rows.length&&<p className="py-4 text-xs text-slate-400">尚无 GA4 报告数据。</p>}</div></section>
    <div className="grid gap-4 xl:grid-cols-2">
      <section className={card}><h3 className="font-bold">自然搜索关键词表现 · 近 90 天</h3><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-2">搜索词</th><th>点击</th><th>曝光</th><th>平均位置</th></tr></thead><tbody>{topQueries.map(r=><tr key={r.name} className="border-t border-slate-100"><td className="max-w-56 truncate py-2 font-semibold">{r.name}</td><td>{n(r.clicks)}</td><td>{n(r.impressions)}</td><td>{r.position===null?"—":r.position.toFixed(1)}</td></tr>)}</tbody></table>{!topQueries.length&&<p className="py-4 text-xs text-slate-400">尚未同步搜索词数据。</p>}</div></section>
      <section className={card}><h3 className="font-bold">自然搜索落地页 · 近 90 天</h3><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-2">页面</th><th>点击</th><th>曝光</th><th>平均位置</th></tr></thead><tbody>{topPages.map(r=><tr key={r.name} className="border-t border-slate-100"><td className="max-w-56 truncate py-2">{r.name}</td><td>{n(r.clicks)}</td><td>{n(r.impressions)}</td><td>{r.position===null?"—":r.position.toFixed(1)}</td></tr>)}</tbody></table>{!topPages.length&&<p className="py-4 text-xs text-slate-400">尚未同步搜索落地页数据。</p>}</div></section>
    </div>
    <div className={card}><h3 className="font-bold">网站访问国家 · 近 30 天</h3><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{topCountries.map(r=><div key={r.country} className="flex justify-between rounded-lg bg-slate-50 p-3 text-sm"><span>{r.country}</span><b>{n(r.count)}</b></div>)}{!topCountries.length&&<p className="text-xs text-slate-400">暂无访问国家数据。</p>}</div></div>
    <p className="text-xs text-slate-400">当前搜索排名与收录数据仅在完成平台授权和同步后显示。没有数据时保持空白，不生成估算或虚拟排名。</p>
  </div>;
}
