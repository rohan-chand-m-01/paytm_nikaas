"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Building2, Check, ChevronDown, FlaskConical, Globe2, Link2, LockKeyhole, RotateCcw, ShieldCheck, Zap } from "lucide-react";
import { scenarios, type Quote, type Scenario } from "@/lib/nikaas";
import { useNikaasStore } from "@/lib/use-nikaas-store";
import { useVoiceSession } from "@/lib/use-voice-session";
import { settlementDetails } from "@/lib/settlement";
import { ExportLink } from "./export-link";
import { BuyerCheckout } from "./buyer-checkout";
import { Settlement } from "./settlement";
import { EvidenceInspector } from "./evidence-inspector";
import { ClarifyDrawer, VoiceDrawer } from "./voice-drawer";
import { WhatsAppChecker } from "./whatsapp-checker";
import { DpdpAuditDrawer } from "./dpdp/audit-drawer";
import { DpdpConsentFooter } from "./dpdp/consent-footer";

const roles = [
  { path: "/exporter", label: "Exporter Studio" },
  { path: "/buyer-pay", label: "Buyer PA-CB Pay" },
  { path: "/settlement-edpms", label: "AD Cat-I & EDPMS" },
] as const;
type Role = typeof roles[number]["path"];
type Params = { quote_id?: string | string[]; demo?: string | string[]; case_id?: string | string[] };

export function NikaasWorkspace({ role, params = {} }: { role: Role; params?: Params }) {
  const router = useRouter();
  const { scenario, selectScenario, reset, backToDraft, revision, quote, loadQuote, caseId, evidenceOpen, voiceOpen, checkerOpen, exception, maker, setPanel } = useNikaasStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [resolved, setResolved] = useState<{ requested: string; current: string } | null>(null);
  const [stageFallback, setStageFallback] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const quoteId = typeof params.quote_id === "string" ? params.quote_id : null;
  const demoId = typeof params.case_id === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(params.case_id) ? params.case_id : null;
  const demo = typeof params.demo === "string" && Object.hasOwn(scenarios, params.demo) ? params.demo as Scenario : null;
  const matchingQuote = quote && (!quoteId || quote.quote_id === quoteId ||
    (resolved?.requested === quoteId && resolved.current === quote.quote_id)) ? quote : null;
  const canSettle = !!caseId && (demo ? demo === scenario && demoId === caseId : scenario !== null || !!matchingQuote?.paidAt);
  const atSettlement = role === "/settlement-edpms" && canSettle;
  const voice = useVoiceSession(atSettlement ? caseId : null, scenario);
  const details = settlementDetails(scenario, quote);

  function roleLink(path: Role) {
    if (path === "/exporter") return path;
    if (path === "/settlement-edpms" && scenario && caseId) return `${path}?demo=${scenario}&case_id=${caseId}`;
    return quote ? `${path}?quote_id=${quote.quote_id}` : path;
  }

  useEffect(() => {
    if (role === "/exporter") return;
    const state = useNikaasStore.getState();
    if (role === "/settlement-edpms" && demo && demoId) {
      if (state.caseId !== demoId || state.scenario !== demo) selectScenario(demo, demoId);
      if (new URLSearchParams(window.location.search).get("stage") === "1") {
        setStageFallback(true);
        setPanel("voiceOpen", true);
        window.history.replaceState(null, "", `/settlement-edpms?demo=${demo}&case_id=${demoId}`);
      }
      return;
    }
    if (!quoteId || quoteId === state.quote?.quote_id) return;
    const controller = new AbortController();
    setLinkError("");
    fetch(`/api/quote?quote_id=${encodeURIComponent(quoteId)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (controller.signal.aborted || useNikaasStore.getState().revision !== state.revision) return;
        if (response.ok) {
          setResolved({ requested: quoteId, current: data.quote.quote_id });
          loadQuote(data.quote);
        }
        else setLinkError(data.error);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLinkError("This sandbox checkout could not be loaded.");
      });
    return () => controller.abort();
  }, [demo, demoId, loadQuote, quoteId, role, selectScenario, setPanel]);

  useEffect(() => {
    function useStage(event: KeyboardEvent) {
      if (!event.ctrlKey || !event.shiftKey || event.code !== "KeyV" || event.repeat) return;
      event.preventDefault();
      const state = useNikaasStore.getState();
      if (atSettlement && !state.maker) {
        state.setPanel("evidenceOpen", false);
        state.setPanel("checkerOpen", false);
        setStageFallback(true);
        state.setPanel("voiceOpen", true);
      } else {
        const id = crypto.randomUUID();
        router.push(`/settlement-edpms?demo=split&case_id=${id}&stage=1`);
      }
    }
    window.addEventListener("keydown", useStage);
    return () => window.removeEventListener("keydown", useStage);
  }, [atSettlement, router]);

  useEffect(() => {
    if (!menuOpen) return;
    function dismiss(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  function runScenario(preset: Scenario) {
    const id = crypto.randomUUID();
    selectScenario(preset, id);
    setStageFallback(false);
    setMenuOpen(false);
    router.push(`/settlement-edpms?demo=${preset}&case_id=${id}`);
  }

  function clearDemo() {
    reset();
    setStageFallback(false);
    setMenuOpen(false);
    router.replace("/exporter");
  }

  function openCheckout(created: Quote) {
    loadQuote(created);
    router.push(`/buyer-pay?quote_id=${created.quote_id}`);
  }

  function closeVoice() {
    setPanel("voiceOpen", false);
    setStageFallback(false);
  }

  return <>
    <header className="topbar">
      <div className="bar-inner">
        <Link href="/exporter" className="brand" aria-label="Paytm Nikaas exporter studio">
          <img src="/paytm-mark.png" width="67" height="21" alt="" />
          <span className="brand-rule" /><span>Nikaas</span>
        </Link>
        <div className="top-actions">
          <span className="sandbox-label"><FlaskConical size={13} /> Sandbox</span>
          <div className="menu-anchor" ref={menu}>
            <button className="top-button chaos-button" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
              <Zap size={15} /> Simulate Chaos <ChevronDown size={14} />
            </button>
            {menuOpen && <div className="chaos-menu">
              <p>Exception scenarios</p>
              {(Object.keys(scenarios) as Scenario[]).map((key) => <button type="button" key={key} onClick={() => runScenario(key)}>
                <span><strong>{scenarios[key].title}</strong><small>{scenarios[key].detail}</small></span>
                {scenario === key && <Check size={17} />}
              </button>)}
            </div>}
          </div>
          <button type="button" className="top-button reset-button" aria-label="Reset Demo" onClick={clearDemo}>
            <RotateCcw size={15} /> <span>Reset Demo</span>
          </button>
        </div>
      </div>
      <nav className="role-bar" aria-label="Sandbox roles">
        <ol className="stepper">{roles.map(({ path, label }, index) =>
          <li key={path} className={role === path ? "current" : undefined}>
            <Link href={roleLink(path)} aria-current={role === path ? "page" : undefined}>
              <span className="step-number">{index + 1}</span><span>{label}</span>
            </Link>
          </li>)}</ol>
      </nav>
    </header>
    <main className="page-shell">
      {role === "/exporter" && <>
        <section className="page-intro">
          <div><div className="eyebrow"><span /> MSME EXPORTER STUDIO</div>
            <h1>Export collections<span>.</span></h1><p>Classify your export and share an FX-locked checkout with your buyer.</p></div>
          <div className="route-art" aria-hidden="true">
            <div className="route-art-line" /><span className="route-art-globe"><Globe2 size={29} /></span>
            <span className="route-art-arrow"><ArrowUpRight size={15} /></span><span className="route-art-bank"><Building2 size={24} /></span>
          </div>
        </section>
        <section className="workspace"><div className="workspace-body" key={revision}>
          <div className="stage-heading"><span className="stage-icon"><Link2 size={22} /></span>
            <div><h2>Create an export link</h2><p>Enter the invoice details to check PA-CB eligibility.</p></div>
          </div>
          <ExportLink onQuote={openCheckout} />
        </div></section>
      </>}
      {linkError && role !== "/exporter" && <p className="error-text role-error" role="alert">{linkError}</p>}
      {role === "/buyer-pay" && matchingQuote && !linkError && <BuyerCheckout quote={matchingQuote}
        onQuoteUpdate={(current) => { if (quoteId) setResolved({ requested: quoteId, current: current.quote_id }); }}
        onProceed={() => router.push(roleLink("/settlement-edpms"))}
        onEdit={() => { backToDraft(); router.push("/exporter"); }} />}
      {role === "/settlement-edpms" && atSettlement && !linkError && <>
        <section className="page-intro"><div><div className="eyebrow"><span /> EXPORT OPERATIONS</div>
          <h1>Settlement &amp; EDPMS<span>.</span></h1><p>Reconcile the receipt, confirm evidence and prepare the bank closure pack.</p>
        </div></section>
        <section className="workspace"><div className="workspace-body">
          <Settlement key={caseId} access={voice.access} sessionError={voice.error} />
        </div></section>
      </>}
      {((role === "/buyer-pay" && !matchingQuote) || (role === "/settlement-edpms" && !atSettlement)) && <section className="workspace role-empty">
        <div className="stage-heading">
          <span className="stage-icon">{role === "/buyer-pay" ? <Link2 size={22} /> : <ShieldCheck size={22} />}</span>
          <div><h1>{role === "/buyer-pay" ? "Buyer PA-CB checkout" : "Settlement & EDPMS"}</h1>
            <p>{quoteId && !linkError ? (quote ? "Complete checkout to open settlement." : "Loading sandbox checkout…") : role === "/buyer-pay" ? "Generate a buyer link from the Exporter Studio." : "Complete a sandbox payment or select a preset from Simulate Chaos."}</p></div>
        </div>
        <Link className="secondary-button" href={role === "/settlement-edpms" && quote ? roleLink("/buyer-pay") : "/exporter"}>{role === "/settlement-edpms" && quote ? "Open buyer checkout" : "Open Exporter Studio"}</Link>
      </section>}
      <footer className="workspace-footer">
        <span><LockKeyhole size={14} /> Sandbox · Simulated fund movement and bank decisions</span>
        {quote?.dpdp_consent_id && <div className="dpdp-footer-tools">
          <DpdpConsentFooter consentId={quote.dpdp_consent_id} />
          <DpdpAuditDrawer events={quote.dpdp_audit_events ?? []} />
        </div>}
      </footer>
    </main>
    {atSettlement && evidenceOpen && <EvidenceInspector details={details} split={scenario === "split"}
      shippingBill={maker?.shipping_bill_no} onClose={() => setPanel("evidenceOpen", false)} />}
    {role === "/exporter" && exception && voiceOpen && <ClarifyDrawer onClose={closeVoice} />}
    {atSettlement && voiceOpen && <VoiceDrawer key={`${caseId}-${stageFallback}`} details={details}
      access={voice.access} sessionError={voice.error} startStage={stageFallback} onClose={closeVoice} />}
    {atSettlement && maker && checkerOpen && <WhatsAppChecker details={details} access={voice.access}
      onClose={() => setPanel("checkerOpen", false)} />}
  </>;
}
