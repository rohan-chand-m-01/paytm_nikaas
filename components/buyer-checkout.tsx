"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, ExternalLink } from "lucide-react";
import type { Quote } from "@/lib/nikaas";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { HostedCheckout, useCheckoutPayment } from "./checkout-details";

export function BuyerCheckout({ quote, onProceed, onEdit, onQuoteUpdate }: {
  quote: Quote; onProceed: () => void; onEdit: () => void; onQuoteUpdate: (quote: Quote) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const { loadQuote, revision } = useNikaasStore();
  const { quote_id: quoteId, buyer_token: buyerToken, paidAt } = quote;
  const buyerPath = buyerToken ? "/pay/" + encodeURIComponent(buyerToken) : null;
  const payment = useCheckoutPayment("/api/quote", quote, (current) => {
    const state = useNikaasStore.getState();
    if (state.revision === revision && state.quote?.quote_id === quoteId) {
      onQuoteUpdate(current);
      loadQuote(current);
    }
  });

  useEffect(() => {
    if (payment.busy || paidAt) return;
    const controller = new AbortController();
    let timer: number;
    let pending = false;

    async function syncPayment() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      window.clearTimeout(timer);
      try {
        const response = await fetch("/api/quote?quote_id=" + encodeURIComponent(quoteId), {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) return;
        const { quote: current } = await response.json() as { quote: Quote };
        const state = useNikaasStore.getState();
        if (controller.signal.aborted || state.revision !== revision || state.quote?.quote_id !== quoteId || state.quote.paidAt) return;
        if (current.paidAt || current.quote_id !== quoteId || current.buyer_token !== buyerToken) {
          onQuoteUpdate(current);
          loadQuote(current);
        }
      } catch {
        // Keep the active quote on a transient network failure.
      } finally {
        pending = false;
        if (!controller.signal.aborted) timer = window.setTimeout(syncPayment, 1500);
      }
    }

    void syncPayment();
    window.addEventListener("focus", syncPayment);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("focus", syncPayment);
    };
  }, [payment.busy, loadQuote, quoteId, paidAt, buyerToken, revision, onQuoteUpdate]);

  async function copyLink() {
    if (!buyerPath) return;
    try {
      await navigator.clipboard.writeText(new URL(buyerPath, window.location.origin).href);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  }

  return <HostedCheckout quote={quote} payment={payment} onProceed={onProceed}
    tools={!paidAt && <>
      <button type="button" className="text-button" disabled={!!payment.busy} onClick={onEdit}><ArrowLeft size={15} /> Edit export</button>
      {buyerPath && <>
        <a className="text-button" href={buyerPath} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Buyer link</a>
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy link"}
        </button>
        {copyError && <span role="alert">Open the buyer link and copy its address.</span>}
      </>}
    </>}
  />;
}
