"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, AudioLines, CircleCheck, Mic, Phone, Volume2 } from "lucide-react";
import { SELF_DECLARATION, SHIPPING_BILL, usd } from "@/lib/nikaas";
import type { SettlementDetails } from "@/lib/settlement";
import type { VoiceAccess } from "@/lib/use-voice-session";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { Overlay } from "./overlay";

const voices = {
  Hinglish: { lang: "hi-IN", digits: "शून्य एक दो तीन चार पाँच छह सात आठ नौ", opening: "शिपिंग बिल के अंक हैं", declaration: "तिमाही निर्यात घोषणा", fee: "स्विफ्ट शुल्क", confirm: "क्या यह सही है?" },
  English: { lang: "en-IN", digits: "zero one two three four five six seven eight nine", opening: "The shipping bill digits are", declaration: "Quarterly export self-declaration", fee: "SWIFT deduction", confirm: "Is that correct?" },
  Tamil: { lang: "ta-IN", digits: "பூஜ்ஜியம் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது", opening: "ஷிப்பிங் பில் எண்கள்", declaration: "காலாண்டு சுய அறிவிப்பு", fee: "ஸ்விஃப்ட் கட்டணம்", confirm: "இது சரியா?" },
  Kannada: { lang: "kn-IN", digits: "ಸೊನ್ನೆ ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು", opening: "ಶಿಪ್ಪಿಂಗ್ ಬಿಲ್ ಸಂಖ್ಯೆಗಳು", declaration: "ತ್ರೈಮಾಸಿಕ ಸ್ವಯಂ ಘೋಷಣೆ", fee: "ಸ್ವಿಫ್ಟ್ ಶುಲ್ಕ", confirm: "ಇದು ಸರಿಯೇ?" },
};
type Language = keyof typeof voices;
type Mode = "ready" | "speaking" | "confirm" | "sending" | "starting" | "live" | "call-ended";

const callProgress: Record<string, string> = {
  starting: "Bolna is starting the call.",
  queued: "Bolna queued the call. Keep the test phone nearby.",
  initiated: "Bolna requested the carrier connection.",
  ringing: "Bolna reports that the carrier is ringing the test phone.",
  "in-progress": "The call connected. Confirm the spoken read-back to advance.",
  "call-disconnected": "The call disconnected. Waiting for Bolna to finalize the result.",
};

function Waveform({ active }: { active: boolean }) {
  return <div className={`voice-wave ${active ? "active" : ""}`} aria-hidden="true">
    {[12, 23, 33, 23, 12].map((height, index) => <i key={index} style={{ height, animationDelay: `${index * 95}ms` }} />)}
  </div>;
}

function speak(line: string, lang: string) {
  if (!("speechSynthesis" in window)) return null;
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = lang;
  utterance.rate = .9;
  window.speechSynthesis.speak(utterance);
  return utterance;
}

export function ClarifyDrawer({ onClose }: { onClose: () => void }) {
  const draft = useNikaasStore((state) => state.draft);
  const updateDraft = useNikaasStore((state) => state.updateDraft);
  const [detail, setDetail] = useState(draft.description);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  return <Overlay kind="voice" id="clarify-title" title="Clarify via Voice AI" icon={<Mic size={22} />}
    subtitle="Browser voice assistance · Classification" onClose={onClose}>
    <form className="voice-body" onSubmit={(event) => { event.preventDefault(); updateDraft("description", detail.trim()); onClose(); }}>
      <div className="voice-readout"><Waveform active={false} /><p>What are you exporting? For goods, include the material and product type. For services, describe the work delivered.</p></div>
      <label className="field"><span>Clarified description</span><input value={detail} onChange={(event) => setDetail(event.target.value)} required minLength={4} maxLength={240} /></label>
      <div className="voice-actions"><button type="button" className="text-button" onClick={() => speak("What are you exporting? For goods, include the material and product type. For services, describe the work delivered.", "en-IN")}><Volume2 size={16} /> Hear question</button>
        <button type="submit" className="primary-button">Use description <ArrowRight size={16} /></button></div>
    </form>
  </Overlay>;
}

export function VoiceDrawer({ details, access, sessionError, startStage, onClose }: {
  details: SettlementDetails; access: VoiceAccess | null; sessionError: string; startStage: boolean; onClose: () => void;
}) {
  const { maker, setMaker } = useNikaasStore();
  const [mode, setMode] = useState<Mode>(startStage ? "speaking" : "ready");
  const [language, setLanguage] = useState<Language>("Hinglish");
  const [bill, setBill] = useState(/^\d{7}$/.test(details.shippingReference) ? details.shippingReference : startStage ? SHIPPING_BILL : "");
  const [declare, setDeclare] = useState(false);
  const [locked, setLocked] = useState(0);
  const [message, setMessage] = useState("");
  const [callStatus, setCallStatus] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [transcriptAllowed, setTranscriptAllowed] = useState(false);
  const requestKey = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const pickedBill = declare ? SELF_DECLARATION : bill;

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!access?.liveAvailable || (maker?.source !== "bolna" && !["ready", "live", "call-ended"].includes(mode))) return;
    const controller = new AbortController();
    let timer: number;
    let polls = 0;

    async function checkStatus() {
      if (!access) return;
      try {
        const response = await fetch(`/api/bolna/call?case_id=${encodeURIComponent(access.caseId)}`, {
          headers: { "x-stage-token": access.token }, signal: controller.signal, cache: "no-store",
        });
        const data = await response.json();
        if (response.ok && !controller.signal.aborted) {
          setCallStatus(data.status);
          if (typeof data.transcript === "string" && data.transcript) setTranscript(data.transcript);
          setTranscriptAllowed(data.transcriptAllowed === true);
          if (maker || mode === "call-ended") {
            if (data.transcriptAllowed && !data.transcript && ++polls < 8) timer = window.setTimeout(checkStatus, 4500);
            return;
          }
          if (data.message) {
            setMessage(data.message);
            setCanRetry(data.canRetry === true);
            setMode("call-ended");
            return;
          }
          if (mode === "ready" && (data.execution_id || data.status === "starting")) {
            setMode("live");
            return;
          }
        }
      } catch {
        // A separate settlement poll still receives the maker confirmation.
      }
      if (!controller.signal.aborted && mode === "ready") setCallStatus((status) => status ?? "waiting");
      if (!controller.signal.aborted && mode === "live") timer = window.setTimeout(checkStatus, 4500);
    }

    if (mode !== "live" || maker) void checkStatus();
    else timer = window.setTimeout(checkStatus, 4500);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [mode, access, maker]);
  useEffect(() => {
    if (mode !== "speaking") return;
    const voice = voices[language];
    const words = voice.digits.split(" ");
    const content = declare ? voice.declaration : `${voice.opening}: ${bill.split("").map((digit) => words[Number(digit)]).join(", ")}`;
    const fee = details.feeUsd ? `. ${voice.fee}: ${details.feeUsd} USD` : "";
    let disposed = false;
    let visualFinished = false;
    let audioFinished = false;
    let audioStarted = false;
    function promptConfirm() {
      if (!disposed && visualFinished && audioFinished) setMode("confirm");
    }
    function endSpeech() {
      audioFinished = true;
      promptConfirm();
    }
    const utterance = speak(`${content}${fee}. ${voice.confirm}`, voice.lang);
    if (utterance) {
      utterance.onstart = () => { audioStarted = true; };
      utterance.onend = endSpeech;
      utterance.onerror = endSpeech;
    } else audioFinished = true;
    const timers = Array.from({ length: declare ? 0 : 7 }, (_, index) => window.setTimeout(() => setLocked(index + 1), 170 + index * 240));
    timers.push(window.setTimeout(() => {
      visualFinished = true;
      if (!audioStarted) {
        if (!audioFinished) window.speechSynthesis?.cancel();
        audioFinished = true;
      }
      promptConfirm();
    }, 2150));
    timers.push(window.setTimeout(endSpeech, 12000));
    return () => {
      disposed = true;
      timers.forEach(window.clearTimeout);
      window.speechSynthesis?.cancel();
    };
  }, [mode, language, bill, declare, details.feeUsd]);

  function simulate() {
    setMessage("");
    requestKey.current = null;
    setLocked(0);
    setMode("speaking");
  }

  async function call() {
    if (!access || mode === "starting" || (mode === "call-ended" && !canRetry)) return;
    const retry = mode === "call-ended";
    setMode("starting");
    setMessage("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch("/api/bolna/call", {
        method: "POST", headers: { "Content-Type": "application/json", "x-stage-token": access.token },
        body: JSON.stringify({ case_id: access.caseId, language, retry }), signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) {
        setCallStatus(data.status);
        setCanRetry(false);
        setMode("live");
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessage(error instanceof Error ? error.message : "Could not start the live call.");
      setMode(retry ? "call-ended" : "ready");
    }
  }

  async function confirm() {
    if (mode !== "confirm" || !access) return;
    requestKey.current ??= crypto.randomUUID();
    setMode("sending");
    setMessage("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch("/api/bolna/webhook", {
        method: "POST", headers: { "Content-Type": "application/json", "x-stage-token": access.token }, signal: controller.signal,
        body: JSON.stringify({
          name: "submit_edpms_closure", case_id: access.caseId, idempotency_key: requestKey.current,
          arguments: { shipping_bill_no: pickedBill, fee_writeoff_approved: details.feeUsd > 0, verified_digits_readback: true },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) setMaker(data.maker);
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessage(error instanceof Error ? error.message : "Could not submit the confirmation.");
      setMode("confirm");
    }
  }

  const readback = mode === "speaking" || mode === "confirm" || mode === "sending";
  const corrected = details.observedPurpose !== details.expectedPurpose;
  return <Overlay kind="voice" id="voice-title" title="Bolna Voice AI" icon={<Mic size={22} />}
    subtitle="Nikaas Sahayak · Maker confirmation" onClose={onClose}>
    <div className="voice-body">
      <div className="voice-readout"><Waveform active={!maker && (mode === "live" || mode === "speaking")} />
        <div><strong>{maker ? "Maker confirmation received" : mode === "live" ? "Live outbound call" : mode === "call-ended" ? "Call ended" : readback ? "Shipping Bill read-back" : "Confirm settlement details"}</strong>
          <p>{maker ? "Open the MSME checker panel to request WhatsApp approval." : mode === "live" ? (callStatus && callProgress[callStatus]) || "Checking call status with Bolna."
            : readback ? "Check the reference and deductions before confirming." : "Choose a call language and confirm the evidence with Nikaas Sahayak."}</p></div>
        {readback && !maker && <span className="status-pill info"><AudioLines size={13} /> Stage</span>}
      </div>
      {maker?.source === "bolna" && (maker.shipping_bill_no === SELF_DECLARATION
        ? <p className="declare-readback">Quarterly declaration confirmed by Bolna</p>
        : <div className="digit-row" aria-label="Verified Shipping Bill">{maker.shipping_bill_no.split("").map((digit, index) =>
          <motion.span className="digit-locked" key={index} initial={{ scale: .8 }} animate={{ scale: 1 }}
            transition={{ type: "spring", delay: index * .06 }}>{digit}</motion.span>)}</div>)}
      {(mode === "live" || mode === "call-ended" || maker?.source === "bolna") && <section className="voice-transcript" aria-label="Bolna transcript">
        <strong>Bolna transcript</strong>
        {transcript ? <pre>{transcript}</pre> : <p>{mode === "live" || transcriptAllowed
          ? "Bolna publishes the phone transcript after the call." : "The transcript is available in the browser that started the call when Bolna returns it."}</p>}
      </section>}
      {maker ? <div className="voice-actions end"><button type="button" className="primary-button" onClick={onClose}><CircleCheck size={17} /> Back to settlement</button></div> : <>
        {!readback && mode !== "live" && <div className="voice-fields">
          <label className="field"><span>Call language</span><select value={language} onChange={(event) => setLanguage(event.target.value as Language)} disabled={mode === "starting"}>
            {Object.keys(voices).map((option) => <option key={option}>{option}</option>)}
          </select></label>
          {!declare && <label className="field"><span>Stage Shipping Bill</span><input inputMode="numeric" value={bill} maxLength={7} disabled={mode === "starting"} onChange={(event) => setBill(event.target.value.replace(/\D/g, ""))} /></label>}
          {details.declarationEligible && <label className="self-declaration"><input type="checkbox" checked={declare} disabled={mode === "starting"} onChange={(event) => setDeclare(event.target.checked)} /> Use quarterly self-declaration (≤ ₹10 lakh)</label>}
        </div>}
        {readback && (declare ? <p className="declare-readback">Quarterly declaration · eligible export bill</p> : <div className="digit-row" aria-label={bill.split("").join(" ")}>
          {bill.split("").map((digit, index) => <motion.span className={index < locked ? "digit-locked" : ""} key={index} initial={false}
            animate={index < locked ? { scale: [1, 1.13, 1] } : { scale: 1 }} transition={{ type: "spring", stiffness: 450, damping: 24 }}>{index < locked ? digit : "·"}</motion.span>)}
        </div>)}
        {readback && <div className="voice-consent">
          {details.feeUsd > 0 && <p>Confirm the {usd(details.feeUsd)} SWIFT deduction.</p>}
          {corrected && <p>Confirm the purpose code correction from {details.observedPurpose} to {details.expectedPurpose}.</p>}
        </div>}
        {(message || sessionError) && <p className="error-text" role="alert">{message || sessionError}</p>}
        <div className="voice-actions">
          {readback ? <>
            <button type="button" className="text-button" disabled={mode === "sending"} onClick={() => { setMode("ready"); setLocked(0); }}>Edit and repeat</button>
            <button type="button" className="primary-button" disabled={mode !== "confirm" || !access} onClick={confirm}><CircleCheck size={17} />{mode === "sending" ? "Submitting…" : "Yes / Haan, confirm"}</button>
          </> : <>
            <button type="button" className="secondary-button" disabled={mode === "starting" || (!declare && !/^\d{7}$/.test(bill))} onClick={simulate}><AudioLines size={17} /> Run stage simulation</button>
            {access?.liveAvailable && mode !== "live" && (mode !== "call-ended" || canRetry) && <button type="button" className="primary-button" disabled={mode === "starting" || callStatus === null} onClick={call}><Phone size={16} />{mode === "starting" ? "Connecting…" : mode === "call-ended" ? "Retry live call" : "Start live call"}</button>}
          </>}
        </div>
      </>}
    </div>
  </Overlay>;
}
