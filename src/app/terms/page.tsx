import type { Metadata } from "next";
import Header from "../../components/Header";
import Footer from "../../components/Footer";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms governing access to and use of the YOUJIU website and its business information and enquiry services.",
  alternates: { canonical: "https://www.almcp.com/terms" },
  robots: { index: true, follow: true }
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-b border-slate-200 py-7 last:border-0">
    <h2 className="text-xl font-bold text-[#101923]">{title}</h2>
    <div className="mt-3 space-y-3 text-sm leading-7 text-slate-600">{children}</div>
  </section>
);

export default function TermsPage() {
  return <><Header /><main className="min-h-screen bg-white">
    <header className="bg-[#101923] py-16 text-white md:py-20"><div className="container">
      <div className="eyebrow !text-[#b8ed36]">LEGAL INFORMATION</div>
      <h1 className="mt-4 text-4xl font-black md:text-5xl">Terms of Service</h1>
      <p className="mt-5 max-w-3xl text-sm leading-7 text-slate-300">These terms govern access to and use of the YOUJIU website and its public business information and enquiry functions.</p>
      <p className="mt-4 text-xs text-slate-400">Effective date: 19 December 2026 · Last updated: 19 December 2026</p>
    </div></header>
    <article className="container max-w-4xl py-10 md:py-14">
      <Section title="1. About these terms"><p>This website is operated under the YOUJIU business name by Taizhou Youjiu Trading Co., Ltd. (“YOUJIU”, “we”, “us” or “our”), based in Taizhou, Zhejiang Province, China. By accessing or using <a className="text-[#668d13] underline" href="https://www.almcp.com">www.almcp.com</a>, you agree to these terms. If you do not agree, please do not use the website.</p></Section>
      <Section title="2. Website purpose and business enquiries"><p>The website provides general information about electric motorcycles, electric bicycles, electric motors, suspension systems, OEM/ODM capabilities and related export services. You may use the website to contact us or submit business enquiries.</p><p>Submitting an enquiry, requesting a quotation, viewing a product page or communicating with our team does not by itself create a binding sales contract, agency, distribution, partnership or other commercial relationship.</p></Section>
      <Section title="3. Product information and quotations"><p>Product descriptions, photographs, specifications, configurations, availability, lead times, indicative prices and other website information are provided for general reference and may change without notice. Product appearance and specifications may vary by production batch, customization, destination-market requirements and final agreement.</p><p>Any quotation is subject to its stated validity period, scope, currency, Incoterms, payment terms, delivery terms, specifications and other conditions. A binding order exists only when accepted and confirmed through the parties’ authorized written commercial documents. In case of inconsistency, the signed or otherwise mutually confirmed transaction documents prevail over general website content.</p><p>Importers and buyers are responsible for independently confirming applicable local laws, certification, registration, import duties, taxes, safety requirements and product suitability in the destination market, unless the parties expressly agree otherwise in writing.</p></Section>
      <Section title="4. Permitted use"><p>You agree not to misuse the website, interfere with its operation or security, attempt unauthorized access, introduce malicious code, submit false or misleading enquiries, scrape or harvest information by automated means in a manner that harms the website, or use website content in violation of applicable law or third-party rights.</p></Section>
      <Section title="5. Intellectual property"><p>Unless otherwise stated, website text, graphics, page layouts, logos, branding and other materials are owned by or licensed to YOUJIU and are protected by applicable intellectual-property laws. You may view and print reasonable portions for your own internal business evaluation. You may not reproduce, modify, distribute, commercially exploit or create derivative works from website materials without prior written permission, except where applicable law permits.</p><p>Product names, marks, photographs or materials belonging to manufacturers or other third parties remain the property of their respective owners.</p></Section>
      <Section title="6. Third-party services and links"><p>The website may link to third-party websites or use third-party services for hosting, analytics, communications and business operations. We do not control third-party websites and are not responsible for their content, availability, terms or privacy practices. Your use of those services may be subject to their own terms and policies.</p></Section>
      <Section title="7. Disclaimer"><p>The website and its content are provided on an “as is” and “as available” basis to the extent permitted by law. We make reasonable efforts to keep information useful and current, but do not warrant that all content is complete, accurate, uninterrupted, error-free or suitable for every purpose. Website content is not a substitute for a written product specification, inspection, legal advice or destination-market compliance assessment.</p></Section>
      <Section title="8. Limitation of liability"><p>To the maximum extent permitted by applicable law, YOUJIU will not be liable for indirect, incidental, special, consequential or punitive loss, loss of profits, loss of business opportunity, loss of data, or business interruption arising from or related to use of the website. Nothing in these terms excludes or limits liability that cannot lawfully be excluded or limited. These terms do not replace or override liabilities and remedies expressly agreed in a separate signed commercial contract.</p></Section>
      <Section title="9. Indemnity"><p>To the extent permitted by applicable law, you are responsible for losses and reasonable costs arising from your unlawful use of the website, your infringement of third-party rights, or your material breach of these terms.</p></Section>
      <Section title="10. Privacy"><p>Our handling of personal information is described in our <a className="text-[#668d13] underline" href="/privacy-policy">Privacy Policy</a>, which forms part of the information governing your use of the website.</p></Section>
      <Section title="11. Changes, suspension and availability"><p>We may update website content or these terms, suspend features, or restrict access where reasonably necessary for maintenance, security, legal compliance or business operations. Updated terms will be posted on this page with a revised effective date. Your continued use after an update constitutes acceptance of the updated terms to the extent permitted by law.</p></Section>
      <Section title="12. Governing law and disputes"><p>These terms are governed by the laws of the People’s Republic of China, excluding its conflict-of-law rules, to the extent permitted by applicable law. Any dispute concerning website use shall first be addressed through good-faith discussions. If it cannot be resolved, it shall be submitted to a court of competent jurisdiction in accordance with applicable law. A separate written sales contract may specify different governing-law and dispute-resolution provisions for that transaction.</p></Section>
      <Section title="13. Contact"><p>Questions about these terms may be sent to:</p><p><strong>Taizhou Youjiu Trading Co., Ltd. (YOUJIU)</strong><br/>Taizhou, Zhejiang Province, China<br/>Email: <a className="text-[#668d13] underline" href="mailto:alidjie@gmail.com">alidjie@gmail.com</a></p></Section>
    </article>
  </main><Footer /></>;
}
