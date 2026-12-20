"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, Check, Clock3, CreditCard } from "lucide-react";
import { inr, usd } from "@/lib/nikaas";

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
    <Clock3 size={15} /> {seconds ? `FX locked · ${minutes}:${remainder}` : "FX lock expired"}
  </span>;
}

export function CheckoutAmounts({ amount, equivalent, rate, reference, paid }: {
  amount: number; equivalent: number; rate: number; reference: string; paid?: boolean;
}) {
  return <>
    <div className="checkout-summary">
      <div><span>{paid ? "Amount paid" : "Buyer pays"}</span><strong>{usd(amount)}</strong></div>
      <div><span>INR equivalent</span><strong>{inr(equivalent)}</strong></div>
    </div>
    <div className="quote-meta"><span>1 USD = {inr(rate)}</span><span>Reference <code>{reference}</code></span></div>
  </>;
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
      AD Cat-I InCA Vault
    </span>
  </div>;
}
