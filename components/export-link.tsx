"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, BadgeCheck, Banknote, CircleCheck, CircleHelp, Headphones, ShieldAlert, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { screenExport } from "@/lib/guardrails";
import { countries } from "@/lib/duty";
import type { FxReference } from "@/lib/fx-reference";
import { FX_RATE, inr, parseUsd, usd, type Country, type Pricing, type Quote } from "@/lib/nikaas";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { DpdpAuditDrawer } from "./dpdp/audit-drawer";

const ticks = ["Parsing item semantics", "Mapping HS / SAC code", "Checking ₹25L PA-CB cap"];

export function ExportLink({ onQuote }: { onQuote: (quote: Quote) => void }) {
  const { draft, classification, exception, updateDraft, setClassification, setPanel } = useNikaasStore();
  const [running, setRunning] = useState(false);
  const [tick, setTick] = useState(0);
  const [issue, setIssue] = useState("");
  const [reference, setReference] = useState<FxReference>({ rate: FX_RATE, source: "sandbox" });
  const amount = parseUsd(draft.usd);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [auditEvents, setAuditEvents] = useState<string[]>([]);
  const guard = screenExport(draft.description, (classification ? pricing?.landedUsd : null) ?? amount ?? 0, reference.rate);
  const blocked = guard.route !== "pa-cb";

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/quote", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const { reference } = await response.json();
        if (!controller.signal.aborted) setReference(reference);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const timer = window.setInterval(() => setTick(Math.min(3, Math.floor((Date.now() - started) / 500))), 80);
    return () => window.clearInterval(timer);
  }, [running]);

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running || blocked) return;
    if (!amount || draft.description.trim().length < 4) {
      setIssue("Enter an item description and a valid USD amount.");
      return;
    }
    const revision = useNikaasStore.getState().revision;
    const pathname = window.location.pathname;
    const preview = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "preview";
    setIssue("");
    setTick(0);
    setRunning(true);
    try {
      const [result] = await Promise.all([
        fetch("/api/classify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, preview }) })
          .then(async (response) => ({ ok: response.ok, data: await response.json() })),
        new Promise((resolve) => window.setTimeout(resolve, 1550)),
      ]);
      if (useNikaasStore.getState().revision !== revision || window.location.pathname !== pathname) return;
      if (result.data.reference) setReference(result.data.reference);
      if (result.data.pricing) setPricing(result.data.pricing);
      setAuditEvents(Array.isArray(result.data.dpdp_audit_events)
        ? result.data.dpdp_audit_events.filter((event: unknown): event is string => typeof event === "string") : []);
      if (result.data.classification) setClassification(result.data.classification);
      if (!result.ok) {
        setIssue(result.data.error);
      }
      else {
        if (result.data.classification.confidence < .8) setPanel("voiceOpen", true);
        if (result.data.quote) onQuote(result.data.quote);
      }
    } catch {
      if (useNikaasStore.getState().revision === revision) setIssue("The classifier is unavailable. Try generating the link again.");
    } finally {
      if (useNikaasStore.getState().revision === revision) setRunning(false);
    }
  }

  return (
    <form className="export-form" onSubmit={generate} aria-busy={running}>
      <div className="form-grid">
        <div className="fields">
          <label className="field">
            <span>Item or service description</span>
            <input aria-describedby="item-help" value={draft.description} maxLength={240} required minLength={4} disabled={running} placeholder="e.g. Organic cotton T-shirts" onChange={(event) => { setIssue(""); updateDraft("description", event.target.value); }} />
            <small id="item-help"><Sparkles size={12} /> AI maps the item to an HS or SAC code and an RBI purpose code.</small>
          </label>
          <label className="field">
            <span>Invoice amount</span>
            <span className="currency-input"><input aria-describedby="amount-help" value={draft.usd} inputMode="decimal" required maxLength={18} disabled={running} onChange={(event) => { setIssue(""); updateDraft("usd", event.target.value); }} /><b>USD</b></span>
            <small id="amount-help">{amount ? `≈ ${inr(guard.inr)} at the ${reference.source === "sandbox" ? "sandbox " : ""}reference rate` : `Reference rate · ₹${reference.rate.toFixed(2)} / USD`}</small>
          </label>
          <div className="export-field-pair">
            <label className="field"><span>Buyer country</span>
              <select value={draft.country} disabled={running} onChange={(event) => { setIssue(""); updateDraft("country", event.target.value as Country); }}>
                {Object.entries(countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
            <label className="field"><span>Shipping Bill / SOFTEX # <small className="optional-tag">Optional</small></span>
              <input value={draft.shippingReference} maxLength={32} disabled={running} placeholder="e.g. 8492014"
                onChange={(event) => { setIssue(""); updateDraft("shippingReference", event.target.value); }} />
            </label>
          </div>
        </div>
        <aside className="eligibility" aria-label="PA-CB eligibility">
          <div className="elig-heading"><span><ShieldCheck size={17} /></span><h3>PA-CB eligibility</h3></div>
          <div className="elig-limit"><strong>₹25,00,000</strong><span>Maximum per transaction</span></div>
          <div className="elig-divider" />
          <p className={blocked ? "elig-warning" : ""}>{blocked ? <TriangleAlert size={16} /> : <BadgeCheck size={16} />}{guard.restricted ? "Compliance review required" : guard.overLimit ? "Above the PA-CB ceiling" : amount ? "Within ₹25L PA-CB Limit" : "Enter an amount to check the limit"}</p>
          <p className={guard.restricted ? "elig-warning" : ""}>{guard.restricted ? <ShieldAlert size={16} /> : <BadgeCheck size={16} />}{guard.restricted ? "SCOMET or sanctions keyword matched" : "Clear in sandbox SCOMET & sanctions checks"}</p>
        </aside>
      </div>
      {classification && <div className="export-results" aria-live="polite">
        <section className="eligibility classification-summary">
          <div className="elig-heading"><span><Sparkles size={17} /></span><h3>Export classification</h3></div>
          <div className="code-pills"><span>{classification.kind} {classification.code || "unassigned"}</span><span>RBI purpose {classification.purpose || "unassigned"}</span></div>
          <span className={`status-pill ${classification.confidence >= .8 ? "green" : "amber"}`}>{Math.round(classification.confidence * 100)}% confidence · {classification.source === "live" ? "Live AI" : "Demo catalog"}</span>
        </section>
        <section className="eligibility">
          <div className="elig-heading"><span><Banknote size={17} /></span><h3>Landed duty estimate · {countries[draft.country]}</h3></div>
          {pricing?.landedUsd != null && pricing.dutyUsd != null && amount !== null
            ? <><p>{usd(amount)} invoice + {usd(pricing.dutyUsd)} estimated duty ({pricing.dutyRate}%)</p><p><strong>{usd(pricing.landedUsd)} landed total</strong></p></>
            : <p>No sample rate for this classification. Checkout excludes customs duty.</p>}
          <p>Illustrative sandbox rates. Confirm actual charges before shipping.</p>
        </section>
      </div>}
      {guard.restricted && <div className="notice warning" role="alert"><ShieldAlert size={18} /><div><strong>PA-CB blocked by screening</strong><p>The description matched a sandbox SCOMET or sanctions flag. Send the case for compliance review.</p></div></div>}
      {!guard.restricted && guard.overLimit && <details className="notice warning wire-details" open><summary><Banknote size={18} /><strong>Route to AD Cat-I Direct Wire</strong></summary><p>This invoice exceeds the ₹25 lakh PA-CB ceiling. Request foreign-wire instructions from your AD Category-I bank and include the commercial invoice and purpose code.</p></details>}
      {exception && classification && <div className="notice warning" role="status"><CircleHelp size={18} /><div><strong>Classification needs clarification</strong><p>{Math.round(classification.confidence * 100)}% confidence. Link generation requires at least 80%.</p><button type="button" className="text-button" onClick={() => setPanel("voiceOpen", true)}><Headphones size={15} /> Clarify via Voice AI</button></div></div>}
      {issue && <p className="error-text" role="alert">{issue}</p>}
      {running && <div className="classification-progress" role="status">
        <div className="classification-track"><motion.span initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 1.5, ease: "linear" }} /></div>
        <div className="classification-ticks">{ticks.map((label, index) => <span className={tick > index ? "is-done" : ""} key={label}>{tick > index ? <CircleCheck size={13} /> : <i />}{label}</span>)}</div>
      </div>}
      <div className="stage-actions">
        <button type="submit" value="preview" className="secondary-button" disabled={blocked || running}>Check classification and duty</button>
        <button type="submit" className="primary-button" disabled={blocked || running}>
          {running ? "Classifying export…" : "Generate & Open Buyer Checkout Link"} <ArrowRight size={17} />
        </button>
      </div>
      {classification && <DpdpAuditDrawer events={auditEvents} />}
    </form>
  );
}
