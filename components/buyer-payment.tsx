"use client";

import { useState } from "react";
import { Building2, Check, CircleAlert, CreditCard, FlaskConical, LockKeyhole, RotateCw } from "lucide-react";
import { BUYER, MERCHANT, usd, type BuyerQuote } from "@/lib/nikaas";
import { CheckoutAmounts, FundFlow, type FundFlowStatus, QuoteLock, useQuoteTime } from "./checkout-details";

export function BuyerPayment({ token, initialQuote, initialNow }: {
  token: string; initialQuote: BuyerQuote | null; initialNow: number;
}) {
  const [quote, setQuote] = useState(initialQuote);
  const [busy, setBusy] = useState<"pay" | "refresh" | null>(null);
  const [flow, setFlow] = useState<FundFlowStatus>(initialQuote?.paidAt ? "received" : "idle");
  const [error, setError] = useState("");
  const seconds = useQuoteTime(quote?.paidAt ? undefined : quote?.expiresAt, initialNow);

  async function submit(action: "pay" | "refresh") {
    if (busy || !quote || quote.paidAt) return;
    setError("");
    setBusy(action);
    if (action === "pay") setFlow("moving");
    try {
      const [response] = await Promise.all([
        fetch(`/api/buyer-checkout/${encodeURIComponent(token)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, quotedUntil: quote.expiresAt }),
        }),
        new Promise((resolve) => window.setTimeout(resolve, action === "pay" ? 1200 : 0)),
      ]);
      const data = await response.json();
      if (data.quote) setQuote(data.quote);
      setFlow(data.quote?.paidAt ? "received" : "idle");
      if (!response.ok) setError(data.error);
    } catch {
      setError("Checkout is unavailable. Please try again.");
      setFlow("idle");
    } finally {
      setBusy(null);
    }
  }

  return <>
    <header className="topbar">
      <div className="bar-inner buyer-bar">
        <div className="brand" aria-label="Paytm Nikaas">
          <img src="/paytm-mark.png" width="67" height="21" alt="" />
          <span className="brand-rule" /><span>Nikaas</span>
        </div>
        <span className="status-pill buyer-mode"><FlaskConical size={13} /> Sandbox checkout</span>
      </div>
    </header>
    <main className="buyer-page">
      <section className="workspace buyer-card" aria-labelledby="buyer-title">
        {!quote ? <>
          <span className="stage-icon"><CircleAlert size={24} /></span>
          <h1 id="buyer-title">Payment link unavailable</h1>
          <p className="buyer-description">Ask the exporter for a fresh payment link.</p>
        </> : <>
          <div className="buyer-card-top">
            <span className={`stage-icon ${quote.paidAt ? "receipt-icon" : ""}`}>{quote.paidAt ? <Check size={24} /> : <Building2 size={24} />}</span>
            {!quote.paidAt && <QuoteLock seconds={seconds} />}
          </div>
          <h1 id="buyer-title">{quote.paidAt ? "Payment received" : `Pay ${MERCHANT}`}</h1>
          <p className="buyer-description">{quote.description}</p>
          {quote.paidAt && <p className="buyer-receipt-note" role="status">{BUYER}&apos;s sandbox receipt was recorded for {MERCHANT}.</p>}
          <CheckoutAmounts amount={quote.usd} equivalent={quote.inr} rate={quote.rate} reference={quote.reference} paid={!!quote.paidAt} />
          <FundFlow status={flow} />
          {error && <p className="error-text" role="alert">{error}</p>}
          {!quote.paidAt && <div className="buyer-pay-action">
            {seconds ? <button type="button" className="primary-button" disabled={!!busy} onClick={() => submit("pay")}><CreditCard size={17} /> {busy ? "Processing sandbox payment…" : `Pay ${usd(quote.usd)}`}</button>
              : <button type="button" className="primary-button" disabled={!!busy} onClick={() => submit("refresh")}><RotateCw size={16} /> {busy ? "Refreshing quote…" : "Refresh FX quote"}</button>}
          </div>}
        </>}
      </section>
      <p className="buyer-sandbox-note"><LockKeyhole size={14} /> Sandbox payment. No funds are moved.</p>
    </main>
  </>;
}
