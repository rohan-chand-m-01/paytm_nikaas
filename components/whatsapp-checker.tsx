"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CircleCheck, Clock3, MessageCircle, Send, ShieldCheck, XCircle } from "lucide-react";
import { inr, MERCHANT, SELF_DECLARATION, usd } from "@/lib/nikaas";
import type { SettlementDetails } from "@/lib/settlement";
import type { VoiceAccess } from "@/lib/use-voice-session";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { Overlay } from "./overlay";

export function WhatsAppChecker({ details, access, onClose }: {
  details: SettlementDetails; access: VoiceAccess | null; onClose: () => void;
}) {
  const { maker, checker, approve, whatsappStatus } = useNikaasStore();
  const [pending, setPending] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const buttonLabel = details.writeoffInr
    ? `Approve ₹${details.writeoffInr.toLocaleString("en-IN")} Fee Write-off` : "Approve closure";

  async function confirm() {
    if (!maker || !access || pending || checker || whatsappStatus === "pending") return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/settlement/checker", {
        method: "POST", headers: { "Content-Type": "application/json", "x-stage-token": access.token },
        body: JSON.stringify({ case_id: access.caseId, approved: true }), signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) approve(data.checker);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not record the approval.");
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  async function sendReview() {
    if (!maker || !access || sending || checker) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/bolna/whatsapp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ case_id: access.caseId, token: access.token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (useNikaasStore.getState().caseId === access.caseId && !useNikaasStore.getState().checker
        && useNikaasStore.getState().whatsappStatus !== "rejected") useNikaasStore.getState().setWhatsAppStatus("pending");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not send the WhatsApp review.");
    } finally {
      setSending(false);
    }
  }

  return <Overlay kind="checker" id="checker-title" title="WhatsApp approval" icon={<MessageCircle size={21} />}
    subtitle="MSME Authorized Checker Approval" onClose={onClose}>
    <div className="checker-body">
      <div className="phone-preview">
        <div className="phone-top"><div className="phone-earpiece" /><span className="phone-brand-icon"><MessageCircle size={20} /></span>
          <span><strong>Paytm Nikaas</strong><small>{access?.checkerRecipient ? `MSME checker ${access.checkerRecipient}` : "MSME checker · Sandbox preview"}</small></span><ShieldCheck size={17} className="phone-shield" />
        </div>
        <div className="phone-conversation">
          <div className="phone-message">
            <strong>Settlement review</strong>
            <p>{MERCHANT}, confirm the closure details for your {usd(details.amount)} export receipt.</p>
            <dl>
              <div><dt>Evidence</dt><dd>{maker?.shipping_bill_no === SELF_DECLARATION ? "Quarterly declaration" : `SB-${maker?.shipping_bill_no}`}</dd></div>
              {details.feeUsd > 0 && <><div><dt>SWIFT charges</dt><dd>{usd(details.feeUsd)}</dd></div><div><dt>Fee write-off</dt><dd>{inr(details.writeoffInr)}</dd></div>
                <div><dt>Bank fees recorded separately</dt><dd>{inr(details.separatelyRecordedFeeInr)}</dd></div></>}
              <div><dt>Purpose code</dt><dd>{details.expectedPurpose}</dd></div>
            </dl>
            <span className="phone-verified"><Check size={13} /> Maker read-back confirmed</span>
          </div>
          {checker && <div className="phone-reply"><Check size={14} /> {checker.source === "whatsapp" ? "Approved from WhatsApp" : checker.source === "stage" ? "Stage approval recorded" : "Checker approval recorded"}</div>}
          {!checker && whatsappStatus === "rejected" && <div className="phone-reply rejected"><XCircle size={14} /> Rejected · returned for rework</div>}
          {!checker && whatsappStatus === "pending" && <div className="phone-reply waiting" role="status"><Clock3 size={14} /> Waiting for the MSME checker’s WhatsApp response</div>}
        </div>
        <div className="phone-actions">
          {checker ? <button type="button" onClick={onClose}><CircleCheck size={18} /> Return to settlement</button>
            : <>
              {access?.whatsappAvailable && <button type="button" disabled={!access || sending || !maker || whatsappStatus === "pending"} onClick={sendReview}>
                <Send size={16} /> {sending ? "Sending WhatsApp…" : whatsappStatus === "pending" ? "WhatsApp review sent" : whatsappStatus === "rejected" ? "Send review again" : "Send WhatsApp review"}
              </button>}
              <button type="button" className="secondary-button" disabled={!access || pending || !maker || sending || whatsappStatus === "pending"} onClick={confirm}>
                <Check size={17} /> {pending ? "Recording stage approval…" : `Stage preview · ${buttonLabel}`}
              </button>
            </>}
          {error && <p className="error-text" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  </Overlay>;
}
