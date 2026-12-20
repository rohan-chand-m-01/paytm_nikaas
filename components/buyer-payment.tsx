"use client";

import { useState } from "react";
import { CircleAlert, FlaskConical } from "lucide-react";
import type { BuyerQuote } from "@/lib/nikaas";
import { HostedCheckout, useCheckoutPayment } from "./checkout-details";
import { DpdpAuditDrawer } from "./dpdp/audit-drawer";
import { DpdpConsentFooter } from "./dpdp/consent-footer";

function LinkPayment({ token, initialQuote, initialNow }: {
  token: string; initialQuote: BuyerQuote; initialNow: number;
}) {
  const [quote, setQuote] = useState(initialQuote);
  const payment = useCheckoutPayment("/api/buyer-checkout/" + encodeURIComponent(token), quote, setQuote);
  return <HostedCheckout quote={quote} payment={payment} initialNow={initialNow} />;
}

export function BuyerPayment({ token, initialQuote, initialNow }: {
  token: string; initialQuote: BuyerQuote | null; initialNow: number;
}) {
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
    {initialQuote ? <main className="page-shell">
      <LinkPayment key={token} token={token} initialQuote={initialQuote} initialNow={initialNow} />
    </main> : <main className="buyer-page">
      <section className="workspace buyer-card" aria-labelledby="buyer-title">
        <span className="stage-icon"><CircleAlert size={24} /></span>
        <h1 id="buyer-title">Payment link unavailable</h1>
        <p className="buyer-description">Ask the exporter for a fresh payment link.</p>
      </section>
    </main>}
    {initialQuote && <footer className="workspace-footer buyer-dpdp-footer">
      <DpdpConsentFooter consentId={initialQuote.dpdp_consent_id} />
      <DpdpAuditDrawer events={initialQuote.dpdp_audit_events ?? []} />
    </footer>}
  </>;
}
