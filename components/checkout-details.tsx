"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Building2, Check, Clock3, CreditCard, LockKeyhole, RotateCw } from "lucide-react";
import { inr, MERCHANT, usd, type BuyerQuote, type Payment, type Quote } from "@/lib/nikaas";
import { countries, demoBuyer } from "@/lib/duty";

export type FundFlowStatus = "idle" | "moving" | "received";

export function useQuoteTime(expiresAt: number | undefined, initialNow?: number) {
  const [now, setNow] = useState(() => initialNow ?? Date.now());

  useEffect(() => {
    if (expiresAt === undefined) return;
    function tick() { setNow(Date.now()); }
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return expiresAt === undefined ? 0 : Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

export function QuoteLock({ seconds }: { seconds: number }) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return <span className={`status-pill ${seconds ? "info" : "amber"}`}>
    <Clock3 size={15} /> {seconds ? `FX Quote Locked · ${minutes}:${remainder}` : "FX lock expired"}
  </span>;
}

export function FundFlow({ status }: { status: FundFlowStatus }) {
  return <div className="fund-flow" aria-label="Sandbox fund flow">
    <span className="fund-node"><CreditCard size={17} /> PPSL PA-CB Checkout</span>
    <div className="flow-track">
      <AnimatePresence>{status === "moving" && <motion.div className="flow-pulse" initial={{ left: "0%" }}
        animate={{ left: "100%" }} exit={{ opacity: 0 }} transition={{ duration: 1.05, ease: "easeInOut" }} />}</AnimatePresence>
    </div>
    <span className={`fund-node ${status === "received" ? "fund-received" : ""}`}>
      {status === "received" ? <motion.i initial={{ scale: .55 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 420 }}><Check size={17} /></motion.i> : <Building2 size={17} />}
      PPSL Segregated InCA
    </span>
  </div>;
}

type CheckoutQuote = Quote | BuyerQuote;
const paymentMethods = [
  { id: "card", label: "US / Intl Card" },
  { id: "apple", label: "Apple Pay" },
  { id: "local", label: "ACH / Local Rail" },
] as const;

export function useCheckoutPayment<T extends CheckoutQuote>(endpoint: string, quote: T, updateQuote: (quote: T) => void) {
  const [busy, setBusy] = useState<"pay" | "refresh" | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(action: "pay" | "refresh", payment: Payment = {}) {
    if (request.current || quote.paidAt) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(action);
    setError("");
    try {
      const [response] = await Promise.all([
        fetch(endpoint, {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({
            action, quotedUntil: quote.expiresAt, ...payment,
            ...("quote_id" in quote ? { quote_id: quote.quote_id } : {}),
          }),
        }),
        new Promise((resolve) => window.setTimeout(resolve, action === "pay" ? 1150 : 0)),
      ]);
      const body = await response.json();
      if (controller.signal.aborted) return;
      if (body.quote) updateQuote(body.quote);
      if (!response.ok) setError(body.error || "The sandbox checkout could not be updated.");
    } catch {
      if (!controller.signal.aborted) setError("Checkout is unavailable. Try again.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(null);
    }
  }
  return { busy, error, submit };
}

export function HostedCheckout({ quote, payment, onProceed, tools, initialNow }: {
  quote: CheckoutQuote; payment: ReturnType<typeof useCheckoutPayment>; onProceed?: () => void; tools?: ReactNode; initialNow?: number;
}) {
  const country = quote.country ?? "US";
  const [method, setMethod] = useState<NonNullable<Payment["paymentMethod"]>>("card");
  const [payerName, setPayerName] = useState(() => demoBuyer(country));
  const seconds = useQuoteTime(quote.paidAt ? undefined : quote.expiresAt, initialNow);
  const reference = "quote_id" in quote ? quote.quote_id : quote.reference;
  const total = quote.landedUsd ?? quote.usd;
  const selected = paymentMethods.find(({ id }) => id === quote.paymentMethod)?.label;

  return <div className="hosted-checkout">
    <section className="page-intro"><div>
      <div className="eyebrow"><span /> INTERNATIONAL BUYER CHECKOUT</div>
      <h1>{quote.paidAt ? "Payment received" : "Pay export invoice"}<span>.</span></h1>
      <p>{quote.paidAt ? "Your sandbox payment was recorded." : `Paying ${MERCHANT} in USD`}</p>
    </div></section>
    <section className="workspace workspace-body">
      <div className="form-grid">
        <div className="checkout-main">
          <div className="checkout-title"><span><strong>{MERCHANT}</strong><small>{countries[country]} · USD</small></span>
            {!quote.paidAt && <QuoteLock seconds={seconds} />}</div>
          <p className="buyer-description">{quote.description}</p>
          <dl className="checkout-breakdown">
            <div><dt>Invoice amount</dt><dd>{usd(quote.usd)}</dd></div>
            <div><dt>Estimated customs duty</dt><dd>{quote.dutyUsd == null ? "Excluded" : `${usd(quote.dutyUsd)} (${quote.dutyRate}%)`}</dd></div>
            <div><dt>{quote.paidAt ? "Amount paid" : "Landed checkout total"}</dt><dd>{usd(total)}</dd></div>
          </dl>
          <p className="checkout-caption">{quote.dutyUsd == null
            ? "No customs estimate is included in this quote."
            : "Illustrative customs estimate only; excluded from the simulated export remittance."}</p>
          <p className="checkout-caption">Merchant invoice equivalent {inr(quote.inr)} · 1 USD = {inr(quote.rate)}</p>
          <p className="checkout-caption">Quote reference <code title={reference}>{reference.slice(0, 8).toUpperCase()}</code></p>
        </div>
        <div className="eligibility buyer-methods">
          {quote.paidAt ? <><h2>Sandbox receipt</h2>
            {quote.payerName && <p>Payer {quote.payerName}</p>}{selected && <p>Method {selected}</p>}
            <p><Check size={15} /> Simulated AML check passed</p>
            <p><Check size={15} /> Routed to the segregated InCA in the simulator</p></>
            : <><h2>Payment method</h2>
              <fieldset disabled={!!payment.busy} aria-label="Payment method">
                {paymentMethods.map(({ id, label }) => <label key={id}><input type="radio" name="payment-method"
                  checked={method === id} onChange={() => setMethod(id)} />{label}</label>)}
              </fieldset>
              <label className="field"><span>Demo payer name</span><input disabled={!!payment.busy}
                value={payerName} maxLength={80} onChange={(event) => setPayerName(event.target.value)} /></label>
            </>}
        </div>
      </div>
      <FundFlow status={quote.paidAt ? "received" : payment.busy === "pay" ? "moving" : "idle"} />
      {payment.error && <p className="error-text" role="alert">{payment.error}</p>}
      <div className="stage-actions buyer-stage-actions">
        <span className="action-hint"><LockKeyhole size={15} /> Sandbox checkout · No funds move</span>
        {quote.paidAt ? onProceed && <button type="button" className="primary-button" onClick={onProceed}>Proceed to AD Cat-I Settlement &amp; EDPMS <ArrowRight size={16} /></button> :
          seconds ? <button type="button" className="primary-button" disabled={!!payment.busy || !payerName.trim()}
            onClick={() => payment.submit("pay", { paymentMethod: method, payerName })}><CreditCard size={16} />
            {payment.busy === "pay" ? "Simulating payment…" : `Pay Now · ${usd(total)}`}</button> :
          <button type="button" className="primary-button" disabled={!!payment.busy}
            onClick={() => payment.submit("refresh")}><RotateCw size={16} /> {payment.busy ? "Refreshing…" : "Refresh FX quote"}</button>}
      </div>
      {tools && <div className="buyer-checkout-tools">{tools}</div>}
    </section>
  </div>;
}
