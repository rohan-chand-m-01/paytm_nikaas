"use client";

import { useState } from "react";
import { BadgeCheck, Building2, CalendarClock, Check, Download, FileSearch, Headphones, MessageCircle, TriangleAlert } from "lucide-react";
import { caseReferences, downloadClosurePack, downloadEfira } from "@/lib/closure-pack";
import { inr, usd } from "@/lib/nikaas";
import { settlementDetails } from "@/lib/settlement";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import type { VoiceAccess } from "@/lib/use-voice-session";

export function Settlement({ access, sessionError }: { access: VoiceAccess | null; sessionError: string }) {
  const { scenario, quote, maker, checker, caseId, setPanel, settledAt, setSettledAt, whatsappStatus } = useNikaasStore();
  const [busy, setBusy] = useState<"settle" | "efira" | "pack" | null>(null);
  const [error, setError] = useState("");
  const details = settlementDetails(scenario, quote);
  const urgent = details.level === "urgent" && !maker;
  const exceptionTitle = scenario === "split" ? "Split invoices and SWIFT deduction"
    : scenario === "caution" ? `Day ${details.caseAge} · ${details.daysRemaining} days to RBI Caution List`
    : scenario === "purpose" ? "Purpose code mismatch" : details.shippingReference ? "Confirm the export reference" : "Shipping Bill / SOFTEX reference missing";
  const exceptionBody = scenario === "split" ? "One remittance covers INV-2041, INV-2042 and INV-2043. Confirm the Shipping Bill and the $35 SWIFT deduction."
    : scenario === "caution" ? "Sandbox watchdog escalated this entry. Confirm the Shipping Bill and SWIFT deduction to advance it."
    : scenario === "purpose" ? `The MT103 shows ${details.observedPurpose}. The invoice maps to ${details.expectedPurpose}.`
    : details.declarationEligible ? "Use a verified Shipping Bill or quarterly self-declaration for an eligible bill up to ₹10 lakh."
      : "A verified seven-digit Shipping Bill is required for this invoice.";

  async function submit(action: "settle" | "efira" | "pack") {
    if (!caseId || busy) return;
    setError("");
    setBusy(action);
    try {
      let payoutAt = settledAt;
      if ((action === "settle" || action === "pack") && !payoutAt && access) {
        const response = await fetch("/api/settlement/payout", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-stage-token": access.token },
          body: JSON.stringify({ case_id: caseId }),
        });
        const data = await response.json();
        if (!response.ok || typeof data.settledAt !== "string") throw new Error(data.error || "The sandbox payout could not be recorded.");
        payoutAt = data.settledAt;
        if (useNikaasStore.getState().caseId === caseId) setSettledAt(data.settledAt);
      }
      if (action === "efira" && payoutAt) await downloadEfira({ caseId, details, settledAt: payoutAt });
      if (action === "pack" && maker && checker && payoutAt) {
        await downloadClosurePack({ caseId, scenario, details, maker, checker, settledAt: payoutAt });
      }
    } catch {
      setError(action === "settle" || (action === "pack" && !settledAt)
        ? "The simulated AD bank payout or report could not be completed. Try again."
        : "Could not generate the PDF. Try again.");
    } finally {
      setBusy(null);
    }
  }
  const closed = Boolean(checker && maker && settledAt);

  return <div className="settlement">
    <div className="settlement-top">
      <span className="status-pill navy"><Building2 size={14} /> AD Cat-I Sandbox Simulator</span>
      <span className={`status-pill ${closed ? "green" : urgent ? "red" : "amber"}`}>
        {closed ? <BadgeCheck size={14} /> : <CalendarClock size={14} />}{closed ? "Closed in sandbox" : urgent ? "Urgent review" : "EDPMS open"}</span>
    </div>
    <ol className="settlement-tracker" aria-label="Settlement progress">
      <li className="complete"><Check size={16} /><div><strong>PPSL PA-CB InCA Captured</strong><p>Sandbox collection recorded</p></div></li>
      <li className={settledAt ? "complete" : ""}>{settledAt ? <Check size={16} /> : <Building2 size={16} />}<div>
        <strong>AD Cat-I INR settlement &amp; e-FIRA</strong>
        <p>{settledAt && caseId ? caseReferences(caseId).fira : "Simulate INR payout to issue the e-FIRA."}</p>
        <button type="button" className="text-button" disabled={!!busy || !access}
          onClick={() => submit(settledAt ? "efira" : "settle")}>{settledAt ? "Download e-FIRA PDF" : busy === "settle" ? "Recording payout…" : "Simulate AD bank payout"}</button>
      </div></li>
      <li className={closed ? "complete" : ""}>{closed ? <Check size={16} /> : <CalendarClock size={16} />}<div>
        <strong>RBI EDPMS status</strong><p>{closed ? "EDPMS CLOSED (COMPLIANT) · Sandbox" : "Open / Action Required"}</p>
      </div></li>
    </ol>
    <div className="settlement-metrics">
      <div><span>Gross receipt</span><strong>{usd(details.amount)}</strong></div>
      <div><span>SWIFT deduction</span><strong>{details.feeUsd ? "−" : ""}{usd(details.feeUsd)}</strong></div>
      <div><span>Net settlement</span><strong>{inr(details.netInr)}</strong></div>
    </div>
    {!maker ? <div className={`notice exception-banner ${urgent ? "danger" : "warning"}`} role={urgent ? "alert" : "status"}>
      <TriangleAlert size={18} /><div><strong>{exceptionTitle}</strong><p>{exceptionBody}</p></div>
    </div> : <div className="notice verified" role="status"><Check size={18} /><div>
      <strong>{closed ? "Closure Pack available" : checker ? "Checker approval recorded" : "Maker confirmation recorded"}</strong>
      <p>{checker ? `${checker.source === "whatsapp" ? `MSME checker ${checker.recipient ?? ""} approved on WhatsApp.` : checker.source === "stage" ? "Stage checker approval recorded." : "Checker approval recorded."}${settledAt ? " The closure report is ready." : " Finalize the simulated payout to download the report."}` : "Open MSME Authorized Checker Approval to review this case."}</p>
    </div></div>}
    {(error || sessionError) && <p className="error-text" role="alert">{error || sessionError}</p>}
    <div className="stage-actions settlement-actions">
      <button type="button" className="secondary-button" onClick={() => setPanel("evidenceOpen", true)}><FileSearch size={17} /> Inspect PDF Evidence</button>
      {!maker ? <button type="button" className="primary-button" onClick={() => setPanel("voiceOpen", true)}><Headphones size={17} /> Resolve via Voice AI</button>
        : checker ? <button type="button" className="primary-button" disabled={!!busy || !access} onClick={() => submit("pack")}><Download size={17} /> {busy === "pack" ? "Preparing PDF…" : settledAt ? "Download AD Bank Closure Pack (PDF)" : "Finalize & Download Closure Pack"}</button>
          : <button type="button" className="primary-button" onClick={() => setPanel("checkerOpen", true)}><MessageCircle size={17} /> {whatsappStatus === "pending" ? "Check WhatsApp status" : "MSME Authorized Checker Approval"}</button>}
    </div>
    {maker?.source === "bolna" && <button type="button" className="text-button settlement-call-link" onClick={() => setPanel("voiceOpen", true)}><Headphones size={15} /> View Bolna read-back</button>}
  </div>;
}
