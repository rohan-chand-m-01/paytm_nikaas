"use client";

import { useState } from "react";
import { BadgeCheck, Building2, CalendarClock, Check, Download, FileSearch, Headphones, MessageCircle, TriangleAlert } from "lucide-react";
import { caseReferences, downloadClosurePack } from "@/lib/closure-pack";
import { inr, usd } from "@/lib/nikaas";
import { settlementDetails } from "@/lib/settlement";
import { useNikaasStore } from "@/lib/use-nikaas-store";

export function Settlement() {
  const { scenario, quote, maker, checker, caseId, setPanel } = useNikaasStore();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const details = settlementDetails(scenario, quote);
  const urgent = details.level === "urgent" && !maker;
  const exceptionTitle = scenario === "split" ? "Split invoices and SWIFT deduction"
    : scenario === "caution" ? `Day ${details.caseAge} · ${details.daysRemaining} days to RBI Caution List`
    : scenario === "purpose" ? "Purpose code mismatch" : "Shipping Bill confirmation required";
  const exceptionBody = scenario === "split" ? "One remittance covers invoices INV-2041 and INV-2042. Confirm the Shipping Bill and the $35 SWIFT deduction."
    : scenario === "caution" ? "Sandbox watchdog escalated this entry. Confirm the Shipping Bill and SWIFT deduction to advance it."
    : scenario === "purpose" ? `The MT103 shows ${details.observedPurpose}. The invoice maps to ${details.expectedPurpose}.`
    : details.declarationEligible ? "Use a verified Shipping Bill or quarterly self-declaration for an eligible bill up to ₹10 lakh."
      : "A verified seven-digit Shipping Bill is required for this invoice.";

  async function download() {
    if (!maker || !checker || !caseId || downloading) return;
    setError("");
    setDownloading(true);
    try {
      await downloadClosurePack({ caseId, scenario, details, maker, checker });
    } catch {
      setError("Could not generate the Closure Pack. Try downloading it again.");
    } finally {
      setDownloading(false);
    }
  }

  return <div className="settlement">
    <div className="settlement-top">
      <span className="status-pill navy"><Building2 size={14} /> AD Cat-I Sandbox Simulator</span>
      <span className={`status-pill ${maker ? "green" : urgent ? "red" : "amber"}`}>
        {maker ? <BadgeCheck size={14} /> : <CalendarClock size={14} />}{checker ? "EDPMS Closed" : maker ? "Maker verified" : urgent ? "Urgent review" : "EDPMS open"}</span>
    </div>
    <div className="settlement-metrics">
      <div><span>Gross receipt</span><strong>{usd(details.amount)}</strong></div>
      <div><span>SWIFT deduction</span><strong>{details.feeUsd ? "−" : ""}{usd(details.feeUsd)}</strong></div>
      <div><span>Net settlement</span><strong>{inr(details.netInr)}</strong></div>
    </div>
    {!maker ? <div className={`notice exception-banner ${urgent ? "danger" : "warning"}`} role={urgent ? "alert" : "status"}>
      <TriangleAlert size={18} /><div><strong>{exceptionTitle}</strong><p>{exceptionBody}</p></div>
    </div> : <div className="notice verified" role="status"><Check size={18} /><div>
      <strong>{checker ? "e-FIRA Ready · Closure Pack available" : "Voice confirmation recorded"}</strong>
      <p>{checker && caseId ? `Simulated AD bank reference ${caseReferences(caseId).fira} · Checker approval recorded` : "Maker review complete. Open WhatsApp approval to complete checker review."}</p>
    </div></div>}
    {error && <p className="error-text" role="alert">{error}</p>}
    <div className="stage-actions settlement-actions">
      <button type="button" className="secondary-button" onClick={() => setPanel("evidenceOpen", true)}><FileSearch size={17} /> Inspect PDF Evidence</button>
      {!maker ? <button type="button" className="primary-button" onClick={() => setPanel("voiceOpen", true)}><Headphones size={17} /> Resolve via Voice AI</button>
        : checker ? <button type="button" className="primary-button" disabled={downloading} onClick={download}><Download size={17} /> {downloading ? "Preparing PDF…" : "Download Closure Pack"}</button>
          : <button type="button" className="primary-button" onClick={() => setPanel("checkerOpen", true)}><MessageCircle size={17} /> Open WhatsApp approval</button>}
    </div>
  </div>;
}
