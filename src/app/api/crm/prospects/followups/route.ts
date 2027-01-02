import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";
export const runtime="nodejs";
export async function GET(request:NextRequest){
 try{
  const actor=await verifyCrmActor(request);
  const days=Math.min(30,Math.max(0,Number(request.nextUrl.searchParams.get("days")||7)));
  const until=new Date(Date.now()+days*86400000).toISOString();
  const ownerFilter=actor.role==="admin"?"":"&owner_id=eq."+encodeURIComponent(actor.user_id);
  const workflows=await serviceFetch<Array<Record<string,unknown>>>("crm_prospect_workflows?select=*&next_followup_at=not.is.null&next_followup_at=lte."+encodeURIComponent(until)+ownerFilter+"&stage=not.in.(paused,converted,closed)&order=next_followup_at.asc&limit=500");
  const allWorkflows=await serviceFetch<Array<{stage:string}>>("crm_prospect_workflows?select=stage"+ownerFilter+"&limit=5000");
  const stageCounts=allWorkflows.reduce<Record<string,number>>((acc,item)=>{acc[item.stage]=(acc[item.stage]||0)+1;return acc;},{});
  const converted=stageCounts.converted||0;
  const closed=stageCounts.closed||0;
  const ids=workflows.map(x=>String(x.prospect_lead_id));
  const leads=ids.length?await serviceFetch<Array<{id:string;company_name:string;country:string;contacts:Array<Record<string,unknown>>}>>("ai_prospect_leads?select=id,company_name,country,contacts&id=in.("+ids.map(encodeURIComponent).join(",")+")"):[];
  const byId=Object.fromEntries(leads.map(x=>[x.id,x]));
  const now=Date.now();
  return NextResponse.json({ok:true,items:workflows.map(w=>({...w,lead:byId[String(w.prospect_lead_id)]||null,overdue:new Date(String(w.next_followup_at)).getTime()<now})),summary:{
   overdue:workflows.filter(w=>new Date(String(w.next_followup_at)).getTime()<now).length,
   upcoming:workflows.filter(w=>new Date(String(w.next_followup_at)).getTime()>=now).length,
   total:allWorkflows.length,converted,closed,conversion_rate:allWorkflows.length?Math.round(converted/allWorkflows.length*1000)/10:0,stage_counts:stageCounts
  }});
 }catch(error){
  const message=error instanceof Error?error.message:"Unauthorized";
  return NextResponse.json({ok:false,error:message==="Forbidden"?"无权查看跟进任务。":"登录状态无效。"},{status:message==="Forbidden"?403:401});
 }
}
