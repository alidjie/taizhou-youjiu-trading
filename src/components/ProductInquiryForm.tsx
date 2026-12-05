"use client";

import { useState, type FormEvent } from "react";

type Props = { productName: string; category: string; preview?: boolean };

export default function ProductInquiryForm({ productName, category, preview = false }: Props) {
  const [form, setForm] = useState({ name: "", email: "", company: "", country: "", whatsapp: "", quantity: "", supplyType: "CBU", message: "", website: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [error, setError] = useState("");
  function change(key: keyof typeof form, value: string) { setForm(current => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    setStatus("sending"); setError("");
    try {
      const message = [
        `Supply preference: ${form.supplyType}`,
        form.message.trim()
      ].filter(Boolean).join("\n\n");
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name, email: form.email, company: form.company, country: form.country,
          whatsapp: form.whatsapp, quantity: form.quantity, product_category: category,
          product_name: productName, message, website: form.website
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to submit your enquiry. Please try again.");
      setStatus("success");
      setForm({ name: "", email: "", company: "", country: "", whatsapp: "", quantity: "", supplyType: "CBU", message: "", website: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed. Please try again.");
      setStatus("error");
    }
  }
  const field = "mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B1728] px-3.5 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#A3E635]";
  return (
    <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-[#0D1B2D] p-5 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-300">Full name *<input className={field} required maxLength={120} value={form.name} onChange={e => change("name", e.target.value)} placeholder="Your name"/></label>
        <label className="text-xs font-semibold text-slate-300">Business email *<input className={field} required type="email" maxLength={254} value={form.email} onChange={e => change("email", e.target.value)} placeholder="name@company.com"/></label>
        <label className="text-xs font-semibold text-slate-300">Company name<input className={field} maxLength={200} value={form.company} onChange={e => change("company", e.target.value)} placeholder="Your company"/></label>
        <label className="text-xs font-semibold text-slate-300">Destination country *<input className={field} required maxLength={100} value={form.country} onChange={e => change("country", e.target.value)} placeholder="Country / market"/></label>
        <label className="text-xs font-semibold text-slate-300">WhatsApp / Phone<input className={field} maxLength={100} value={form.whatsapp} onChange={e => change("whatsapp", e.target.value)} placeholder="+ country code"/></label>
        <label className="text-xs font-semibold text-slate-300">Estimated order quantity<input className={field} maxLength={100} value={form.quantity} onChange={e => change("quantity", e.target.value)} placeholder="e.g. 100 / 300 / 500 units"/></label>
        <label className="text-xs font-semibold text-slate-300 sm:col-span-2">Preferred supply format
          <select className={field} value={form.supplyType} onChange={e => change("supplyType", e.target.value)}>
            <option>CBU</option><option>SKD</option><option>CKD</option><option>OEM / ODM discussion</option><option>Not decided yet</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-300 sm:col-span-2">Your requirements *
          <textarea className={field} required minLength={5} maxLength={5000} rows={4} value={form.message} onChange={e => change("message", e.target.value)} placeholder="Tell us your target speed, battery preference, target price, branding requirements or other purchasing needs."/>
        </label>
        <label className="hidden" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={e => change("website", e.target.value)}/></label>
      </div>
      <button type="submit" disabled={preview || status === "sending"} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-[#A3E635] px-5 py-3 text-sm font-black tracking-wide text-[#07111F] transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-60">
        {preview ? "PREVIEW MODE — SUBMISSION DISABLED" : status === "sending" ? "SUBMITTING..." : "REQUEST A WHOLESALE QUOTE →"}
      </button>
      {status === "success" && <p role="status" className="mt-4 text-sm text-lime-300">Your enquiry has been saved. Our export team will follow up with you.</p>}
      {status === "error" && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
      <p className="mt-4 text-[11px] leading-5 text-slate-500">Your enquiry is linked to this product and will be recorded in the YOUJIU enquiry system. Product specifications and commercial terms will be confirmed before quotation.</p>
    </form>
  );
}
