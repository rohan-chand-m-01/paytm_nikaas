"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, CreditCard, Link2, RotateCw } from "lucide-react";
import { BUYER, MERCHANT, type Quote, usd } from "@/lib/nikaas";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { CheckoutAmounts, FundFlow, type FundFlowStatus, QuoteLock, useQuoteTime } from "./checkout-details";

export function BuyerCheckout({ quote }: { quote: Quote }) {
  const [busy, setBusy] = useState<"pay" | "refresh" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [flow, setFlow] = useState<FundFlowStatus>("idle");
  const { backToDraft, loadQuote } = useNikaasStore();
  const quoteId = quote.quote_id;
  const seconds = useQuoteTime(quote.expiresAt);
  const buyerPath = quote.buyer_token ? `/pay/${encodeURIComponent(quote.buyer_token)}` : null;

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    const revision = useNikaasStore.getState().revision;
    let timer: number;
    let pending = false;

    async function syncPayment() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      window.clearTimeout(timer);
      try {
        const response = await fetch(`/api/quote?quote_id=${encodeURIComponent(quoteId)}`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) return;
        const { quote: current } = await response.json() as { quote: Quote };
        const state = useNikaasStore.getState();
        if (controller.signal.aborted || state.revision !== revision || state.stage !== 2 || state.quote?.quote_id !== quoteId) return;
        if (current.paidAt || current.quote_id !== quoteId || current.buyer_token !== state.quote.buyer_token) {
          window.history.replaceState(null, "", `/?quote_id=${encodeURIComponent(current.quote_id)}`);
          loadQuote(current);
        }
      } catch {
        // A failed status check does not change the active quote.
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
  }, [busy, loadQuote, quoteId]);

  async function copyLink() {
    if (!buyerPath) return;
    try {
      await navigator.clipboard.writeText(new URL(buyerPath, window.location.origin).href);
      setCopied(true);
    } catch {
      setError("Use the Buyer link to open the checkout and copy its address.");
    }
  }

  async function submit(action: "pay" | "refresh") {
    if (busy) return;
    const revision = useNikaasStore.getState().revision;
    function isCurrent() {
      const state = useNikaasStore.getState();
      return state.revision === revision && state.stage === 2 && state.quote?.quote_id === quoteId;
    }
    setError("");
    setBusy(action);
    if (action === "pay") setFlow("moving");
    try {
      const [response] = await Promise.all([
        fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, quote_id: quoteId }) }),
        new Promise((resolve) => window.setTimeout(resolve, action === "pay" ? 1250 : 0)),
      ]);
      const data = await response.json();
      if (!isCurrent()) return;
      if (!response.ok) throw new Error(data.error);
      if (action === "pay") {
        setFlow("received");
        await new Promise((resolve) => window.setTimeout(resolve, 320));
      }
      if (!isCurrent()) return;
      window.history.replaceState(null, "", `/?quote_id=${encodeURIComponent(data.quote.quote_id)}`);
      loadQuote(data.quote);
    } catch (error) {
      if (!isCurrent()) return;
      setError(error instanceof Error ? error.message : "Checkout is unavailable. Try again.");
      setFlow("idle");
    } finally {
      if (useNikaasStore.getState().revision === revision) setBusy(null);
    }
  }

  return (
    <div className="checkout">
      <div className="form-grid">
        <div className="checkout-main">
          <div className="checkout-title"><span><strong>{BUYER}</strong><small>Paying {MERCHANT}</small></span><QuoteLock seconds={seconds} /></div>
          <CheckoutAmounts amount={quote.usd} equivalent={quote.inr} rate={quote.rate} reference={(quote.buyer_token ?? quoteId).slice(0, 8).toUpperCase()} />
          {buyerPath && <div className="buyer-link">
            <a href={buyerPath} target="_blank" rel="noreferrer"><Link2 size={15} /> Buyer link</a>
            <button type="button" className="text-button" onClick={copyLink}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy link"}</button>
          </div>}
        </div>
        <aside className="eligibility classification-summary" aria-label="Classification result">
          <div className="elig-heading"><span><Check size={17} /></span><h3>Export classification</h3></div>
          <div className="classification-item">{quote.description}</div>
          <div className="code-pills"><span>{quote.classification.kind} {quote.classification.code}</span><span>{quote.classification.purpose}</span></div>
          <p>{Math.round(quote.classification.confidence * 100)}% confidence · {quote.classification.source === "live"
            ? `Live AI${quote.classification.provider === "groq" ? " · Groq" : quote.classification.provider === "openai" ? " · OpenAI" : ""}` : "Demo catalog"}</p>
          {quote.classification.tariff && <small>{quote.classification.tariff}</small>}
        </aside>
      </div>
      <FundFlow status={flow} />
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="stage-actions">
        <button type="button" className="text-button" disabled={!!busy} onClick={() => { backToDraft(); window.history.replaceState(null, "", window.location.pathname); }}><ArrowLeft size={16} /> Edit export</button>
        {seconds ? <button type="button" className="primary-button" disabled={!!busy} onClick={() => submit("pay")}><CreditCard size={17} /> {busy === "pay" ? "Simulating payment…" : `Pay ${usd(quote.usd)}`}</button>
          : <button type="button" className="primary-button" disabled={!!busy} onClick={() => submit("refresh")}><RotateCw size={16} /> {busy ? "Refreshing…" : "Refresh FX quote"}</button>}
      </div>
    </div>
  );
}
