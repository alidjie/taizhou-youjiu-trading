"use client";
import { useEffect,useRef,useState } from "react";
type Alert={id:string;event_type:string;created_at:string;order_no:string;commercial_invoice_no:string};
export default function TrackOrderSecurityAlerts({accessToken}:{accessToken:string}){
 const [alert,setAlert]=useState<Alert|null>(null);
 const seen=useRef<Set<string>>(new Set());
 const initialized=useRef(false);
 useEffect(()=>{
  if(!accessToken)return;
  let active=true;
  const load=async()=>{
   try{
    const response=await fetch("/api/track-order/security-alerts",{headers:{Authorization:"Bearer "+accessToken},cache:"no-store"});
    if(!response.ok)return;
    const payload=await response.json() as {success:boolean;events:Alert[]};
    if(!active||!payload.success)return;
    const events=payload.events||[];
    if(!initialized.current){
     events.forEach(item=>seen.current.add(item.id));
     initialized.current=true;
     return;
    }
    const fresh=events.find(item=>!seen.current.has(item.id));
    events.forEach(item=>seen.current.add(item.id));
    if(fresh)setAlert(fresh);
   }catch{}
  };
  void load();
  const timer=window.setInterval(()=>void load(),15000);
  return()=>{active=false;window.clearInterval(timer);};
 },[accessToken]);
 if(!alert)return null;
 const message=alert.event_type==="login_locked"?"Customer Track Order account locked after 3 failed login attempts.":alert.event_type==="password_reset_requested"?"Customer requested a Track Order password reset.":"Customer successfully reset the Track Order password.";
 return <>
  <div className="fixed left-3 right-3 top-3 z-[120] animate-pulse rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 shadow-xl md:hidden" role="alert">
   <div className="flex items-start justify-between gap-3"><div><strong>Track Order Security Alert</strong><p className="mt-1">{message}</p><p className="mt-1 text-xs">{alert.order_no} · {alert.commercial_invoice_no}</p></div><button type="button" onClick={()=>setAlert(null)} aria-label="Dismiss alert" className="font-bold">×</button></div>
  </div>
  <div className="fixed bottom-5 right-5 z-[120] hidden w-[360px] rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-2xl md:block" role="alert">
   <div className="flex items-start justify-between gap-3"><div><strong>Track Order Security Alert</strong><p className="mt-1">{message}</p><p className="mt-2 text-xs">{alert.order_no} · {alert.commercial_invoice_no}</p></div><button type="button" onClick={()=>setAlert(null)} aria-label="Dismiss alert" className="font-bold">×</button></div>
  </div>
 </>;
}
