import type { Metadata } from "next";
import Header from "../../components/Header";
import Footer from "../../components/Footer";
import TrackOrderClient from "../../components/TrackOrderClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Track Your Order",
  description: "Securely track your YOUJIU order progress, payment milestones and shipping updates using your Commercial Invoice No.",
  robots: { index: false, follow: false }
};

export default async function TrackOrderPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const params = await searchParams;
  return <><Header/><TrackOrderClient resetToken={params.reset || ""}/><Footer/></>;
}
