import Header from "@/components/Header";
import Footer from "@/components/Footer";
import QuoteRequestForm from "@/components/QuoteRequestForm";

type PageProps = { params: Promise<{ locale: string }>; searchParams: Promise<{ productId?: string }> };

export default async function QuoteRequestPage({ params, searchParams }: PageProps) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  return <><Header/><main className="min-h-[70vh] bg-slate-50 py-12 md:py-16"><div className="container"><div className="mb-8 max-w-3xl"><div className="text-[10px] font-black tracking-[.22em] text-[#789d22]">B2B WHOLESALE · OEM / ODM</div><h1 className="mt-3 text-3xl font-black text-[#07111f] md:text-5xl">Request a Quotation</h1><p className="mt-4 text-sm leading-7 text-slate-600">Select models, configuration and quantity. After submission, YOUJIU will generate a quotation from approved selling prices and email it to your business address.</p></div><QuoteRequestForm locale={locale} initialProductId={query.productId || ""}/></div></main><Footer/></>;
}
