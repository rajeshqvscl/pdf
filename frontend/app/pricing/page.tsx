import type { Metadata } from "next";
import PricingPage from "@/components/pricing/PricingPage";

export const metadata: Metadata = {
  title: "Pricing — AI Document Studio",
  description:
    "Start free, upgrade when you scale. Compare Free, Premium and Enterprise plans — unlimited processing, AI tools, OCR, batch processing and more.",
};

export default function Pricing() {
  return <PricingPage />;
}
