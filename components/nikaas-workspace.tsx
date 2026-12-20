"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownUp, ArrowUpRight, Building2, Check, ChevronDown, FlaskConical, Globe2, Link2, LockKeyhole, RotateCcw, ShieldCheck, Zap } from "lucide-react";
import { scenarios, type Scenario } from "@/lib/nikaas";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { useVoiceSession } from "@/lib/use-voice-session";
import { settlementDetails } from "@/lib/settlement";
import { ExportLink } from "./export-link";
import { BuyerCheckout } from "./buyer-checkout";
import { Settlement } from "./settlement";
import { EvidenceInspector } from "./evidence-inspector";
import { ClarifyDrawer, VoiceDrawer } from "./voice-drawer";
import { WhatsAppChecker } from "./whatsapp-checker";

const steps = ["Create Export Link", "Buyer PA-CB Pay", "AD Cat-I Settle & EDPMS"];

export function NikaasWorkspace() {
  const { stage, scenario, selectScenario, reset, revision, quote, loadQuote, caseId, evidenceOpen, voiceOpen, checkerOpen, exception, maker, setPanel } = useNikaasStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [stageSignal, setStageSignal] = useState(0);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const voice = useVoiceSession(stage === 3 ? caseId : null, scenario);
  const details = settlementDetails(scenario, quote);

  useEffect(() => {
    function stageFallback(event: KeyboardEvent) {
      if (!event.ctrlKey || !event.shiftKey || event.code !== "KeyV" || event.repeat) return;
      event.preventDefault();
      const state = useNikaasStore.getState();
      if (state.stage !== 3 || state.maker) {
        state.selectScenario("split");
        window.history.replaceState(null, "", window.location.pathname);
      }
      state.setPanel("evidenceOpen", false);
      state.setPanel("checkerOpen", false);
      setStageSignal((value) => value + 1);
      state.setPanel("voiceOpen", true);
    }
    window.addEventListener("keydown", stageFallback);
    return () => window.removeEventListener("keydown", stageFallback);
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("quote_id");
    if (!id) return;
    const start = useNikaasStore.getState().revision;
    const controller = new AbortController();
    fetch(`/api/quote?quote_id=${encodeURIComponent(id)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (controller.signal.aborted || useNikaasStore.getState().revision !== start) return;
        if (response.ok) loadQuote(data.quote);
        else setLinkError(data.error);
      })
      .catch(() => {
        if (!controller.signal.aborted && useNikaasStore.getState().revision === start) setLinkError("The buyer link is unavailable. Try opening it again.");
      });
    return () => controller.abort();
  }, [loadQuote]);

  useEffect(() => {
    if (!menuOpen) return;
    function dismiss(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  return (
    <>
      <header className="topbar">
        <div className="bar-inner">
          <div className="brand" aria-label="Paytm Nikaas">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/paytm-mark.png" width="67" height="21" alt="" />
            <span className="brand-rule" /><span>Nikaas</span>
          </div>
          <div className="top-actions">
            <span className="sandbox-label"><FlaskConical size={13} /> Sandbox</span>
            <div className="menu-anchor" ref={menu}>
              <button className="top-button chaos-button" ref={trigger} type="button" aria-expanded={menuOpen} aria-controls="chaos-presets" onClick={() => setMenuOpen(!menuOpen)}>
                <Zap size={15} /> Simulate Chaos <ChevronDown size={14} className={menuOpen ? "rotate-180" : ""} />
              </button>
              {menuOpen && <div className="chaos-menu" id="chaos-presets">
                <p>Exception scenarios</p>
                {(Object.keys(scenarios) as Scenario[]).map((key) => <button type="button" key={key} onClick={() => { selectScenario(key); window.history.replaceState(null, "", window.location.pathname); setStageSignal(0); setMenuOpen(false); trigger.current?.focus(); }}>
                  <span><strong>{scenarios[key].title}</strong><small>{scenarios[key].detail}</small></span>
                  {scenario === key && <Check size={17} />}
                </button>)}
              </div>}
            </div>
            <button type="button" className="top-button reset-button" aria-label="Reset Demo" onClick={() => { reset(); window.history.replaceState(null, "", window.location.pathname); setStageSignal(0); setMenuOpen(false); setLinkError(""); }}>
              <RotateCcw size={15} /> <span>Reset Demo</span>
            </button>
          </div>
        </div>
      </header>

      <main className="page-shell">
        <section className="page-intro" aria-labelledby="page-title">
          <div>
            <div className="eyebrow"><span /> CROSS-BORDER PAYMENTS</div>
            <h1 id="page-title">Export collections<span>.</span></h1>
            <p>Collect overseas payments and close export entries in one workflow.</p>
          </div>
          <div className="route-art" aria-hidden="true">
            <div className="route-art-line" />
            <span className="route-art-globe"><Globe2 size={29} strokeWidth={1.55} /></span>
            <span className="route-art-arrow"><ArrowUpRight size={15} /></span>
            <span className="route-art-bank"><Building2 size={24} strokeWidth={1.65} /></span>
          </div>
        </section>

        <section className="workspace" aria-label="Export collection workspace">
          <ol className="stepper" aria-label="Export progress">
            {steps.map((label, index) => (
              <li key={label} className={stage === index + 1 ? "current" : stage > index + 1 ? "complete" : ""} aria-current={stage === index + 1 ? "step" : undefined}>
                <span className="step-number">{stage > index + 1 ? <Check size={16} strokeWidth={2.6} /> : index + 1}</span>
                <span>{label}</span>
              </li>
            ))}
          </ol>

          <div className="workspace-body" key={revision}>
            <div className="stage-heading">
              <span className="stage-icon">{stage === 1 ? <Link2 size={22} /> : stage === 2 ? <ArrowDownUp size={22} /> : <ShieldCheck size={22} />}</span>
              <div><h2>{stage === 1 ? "Create an export link" : stage === 2 ? "Buyer checkout" : "Settlement & EDPMS"}</h2><p>{stage === 1 ? "Enter what you’re exporting and the amount your buyer will pay." : stage === 2 ? "Share the checkout link. This workspace advances when payment is received." : "Review the AD bank settlement and prepare the closure evidence."}</p></div>
            </div>
            {linkError && stage === 1 && <p className="error-text" role="alert">{linkError}</p>}
            {stage === 1 && <ExportLink />}
            {stage === 2 && quote && <BuyerCheckout quote={quote} />}
            {stage === 3 && <Settlement />}
          </div>
        </section>

        <footer className="workspace-footer">
          <span><LockKeyhole size={14} /> Simulated transactions</span>
          <span><ShieldCheck size={15} /> Paytm Payments Services <span className="footer-dot">·</span> AD Category-I bank settlement</span>
        </footer>
      </main>
      {stage === 3 && evidenceOpen && <EvidenceInspector details={details} split={scenario === "split"}
        shippingBill={maker?.shipping_bill_no} onClose={() => setPanel("evidenceOpen", false)} />}
      {stage === 1 && exception && voiceOpen && <ClarifyDrawer onClose={() => setPanel("voiceOpen", false)} />}
      {stage === 3 && voiceOpen && <VoiceDrawer key={`${caseId}-${stageSignal}`} details={details}
        access={voice.access} sessionError={voice.error} startStage={stageSignal > 0}
        onClose={() => { setPanel("voiceOpen", false); setStageSignal(0); }} />}
      {stage === 3 && maker && checkerOpen && <WhatsAppChecker details={details} access={voice.access}
        onClose={() => setPanel("checkerOpen", false)} />}
    </>
  );
}
