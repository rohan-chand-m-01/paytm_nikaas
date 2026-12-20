import type { Metadata } from "next";
import { BuyerPayment } from "@/components/buyer-payment";
import { buyerQuoteDetails, findBuyerQuote } from "@/lib/quote-store";
import { findSandboxBuyerQuote, sandboxPersistenceEnabled } from "@/lib/sandbox-state";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Paytm Nikaas | Buyer checkout",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function BuyerPaymentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const quote = sandboxPersistenceEnabled() ? await findSandboxBuyerQuote(token) : findBuyerQuote(token);
  return <BuyerPayment token={token} initialQuote={quote ? buyerQuoteDetails(quote, token) : null} initialNow={Date.now()} />;
}
