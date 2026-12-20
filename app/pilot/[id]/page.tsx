import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentMember } from "@/lib/pilot/auth";
import { caseDetails, PilotError } from "@/lib/pilot/cases";
import { listWhatsAppCheckers } from "@/lib/pilot/whatsapp";
import { ocrEnabled } from "@/lib/pilot/ocr";
import { maxPdfMiB } from "@/lib/pilot/evidence";
import { pilotVoiceAvailable } from "@/lib/pilot/bolna";
import { inr, usd } from "@/lib/nikaas";
import { EvidenceUpload, PilotForm } from "@/components/pilot-forms";
import { MockRails } from "@/components/mock-rails";
import { mockEnabled } from "@/lib/mock/adapters";
import { mockCaseActivity } from "@/lib/mock/service";
import { progress } from "../actions";

function daysUntil(dueOn: string) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const value = (type: string) => today.find((part) => part.type === type)?.value;
  const indiaDate = Date.UTC(Number(value("year")), Number(value("month")) - 1, Number(value("day")));
  return Math.round((Date.parse(dueOn) - indiaDate) / 86_400_000);
}

export default async function PilotCasePage({ params }: { params: Promise<{ id: string }> }) {
  const member = await currentMember();
  if (!member) redirect("/pilot");
  const { id } = await params;
  const { entry, documents, events } = await caseDetails(member, id).catch((error) => {
    if (error instanceof PilotError && error.status === 404) notFound();
    throw error;
  });
  const editable = member.id === entry.created_by && ["draft", "rework"].includes(entry.state);
  const due = daysUntil(entry.intake.dueOn);
  const remittances = documents.filter(({ kind }) => kind === "remittance");
  const root = `/api/pilot/cases/${id}`;
  const review = entry.review;
  const canMockSubmit = member.role === "operations" && entry.decision?.outcome === "approve"
    && ["approved", "submitted", "accepted"].includes(entry.state);
  const canMockCreate = member.role === "exporter" && member.id === entry.created_by && entry.state === "draft";
  const mock = mockEnabled() ? await mockCaseActivity(member, id) : null;
  const latestSettlement = mock?.settlements.at(-1);
  const totalFee = mock?.settlements.reduce((total, payment) => total + payment.swiftFeeDeductedUSD, 0) ?? 0;
  const netCents = mock?.settlements.reduce((total, payment) => total + Math.round(payment.txnAmountUSD * 100) - payment.swiftFeeDeductedUSD * 100, 0) ?? 0;
  const checkers = entry.state === "review" && entry.created_by === member.id ? await listWhatsAppCheckers(member) : [];
  const canCall = entry.state === "review" && entry.created_by === member.id && review?.shippingBill !== "SELF_DECL_10L"
    && await pilotVoiceAvailable(member);
  return <>
    <Link href="/pilot" className="text-button">← Export cases</Link>
    <div className="pilot-header">
      <div><h1>{entry.intake.invoiceRef}</h1><p>{entry.intake.exporter} · {entry.intake.buyer} · {usd(entry.intake.invoiceUsd)}</p></div>
      <span className="status-pill info">{entry.state}</span>
    </div>
    <section className="workspace pilot-panel">
      <h2>Case details</h2>
      <p>{entry.intake.description} · {entry.intake.corridor}</p>
      <p>Realisation due {entry.intake.dueOn}{due <= 10 && entry.state !== "accepted" && <strong className="pilot-warning">
        {due < 0 ? ` · ${-due} days overdue` : due === 0 ? " · Due today" : ` · ${due} days left`}
      </strong>}</p>
      {entry.decision && <p>Checker note · {entry.decision.note}</p>}
      {entry.bank && <p>Bank record · {entry.bank.reference} · {entry.bank.note}</p>}
    </section>
    {mock && (canMockCreate || canMockSubmit || mock.order || mock.receipts.length > 0) &&
      <MockRails caseId={id} {...mock} canCreate={canMockCreate} canSubmit={canMockSubmit} />}
    <section className="workspace pilot-panel">
      <h2>Source evidence</h2>
      {documents.map((document) => <details className="pilot-document" key={document.id}>
        <summary>{document.name} · {document.kind} · {document.pages.length} pages</summary>
        <a href={`${root}/evidence?document=${document.id}`}>Download original PDF</a>
        {document.pages.map((page) => <details key={page.page}>
          <summary>Page {page.page}{page.method === "ocr" ? " · OCR" : ""}</summary>
          <p className="pilot-page-text">{page.text || "No selectable text. Review the source PDF before recording values."}</p>
        </details>)}
      </details>)}
      {editable && <EvidenceUpload caseId={id} allowOcr={ocrEnabled()} maxFileMiB={maxPdfMiB} />}
      {!documents.length && !editable && <p>No source evidence attached.</p>}
    </section>
    {(editable && remittances.length > 0) && <section className="workspace pilot-panel">
      <h2>Reconcile receipt</h2>
      <PilotForm action={progress.bind(null, id, "submit")} label="Send to checker">
        <label>Net received (USD)<input name="receivedUsd" type="number" min="0.01" step="0.01" defaultValue={latestSettlement ? netCents / 100 : review?.receivedUsd} required /></label>
        <label>Bank fees (USD)<input name="feeUsd" type="number" min="0" step="0.01" defaultValue={latestSettlement ? totalFee : review?.feeUsd ?? 0} required /></label>
        <label>Bank FX rate (INR per USD)<input name="rate" type="number" min="1" max="1000" step="any" defaultValue={latestSettlement?.fxRateINR ?? review?.rate} required /></label>
        <label>FX source or reference<input name="fxReference" defaultValue={latestSettlement ? "Mock PPSL locked rate" : review?.fxReference} maxLength={160} required /></label>
        <label>Bank remittance reference<input name="remittanceRef" defaultValue={latestSettlement?.utrNumber ?? review?.remittanceRef} maxLength={100} required /></label>
        <label>Shipping bill or SELF_DECL_10L<input name="shippingBill" defaultValue={review?.shippingBill} maxLength={13} required /></label>
        <label>Remittance source<select name="documentId" defaultValue={review?.anchor.documentId} required>{remittances.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}</select></label>
        <label>Source page<input name="page" type="number" min={1} defaultValue={review?.anchor.page ?? 1} required /></label>
        <label>Expected purpose code<input name="declaredPurpose" maxLength={5} defaultValue={review?.declaredPurpose} required /></label>
        <label>Purpose code on receipt<input name="observedPurpose" maxLength={5} defaultValue={review?.observedPurpose} required /></label>
        <label>Compliance screening outcome<select name="screening" defaultValue="hold"><option value="hold">Hold or pending</option><option value="clear">Cleared by compliance</option></select></label>
        <label>Screening report reference<input name="screeningRef" maxLength={160} defaultValue={review?.screeningRef} required /></label>
        <label className="pilot-wide">Bank fees, variance or purpose mismatch explanation<textarea name="explanation" maxLength={600} defaultValue={review?.explanation} /></label>
      </PilotForm>
    </section>}
    {review && <section className="workspace pilot-panel">
      <h2>Reconciliation</h2>
      <p>Net {usd(review.receivedUsd)} · fees {usd(review.feeUsd)} · variance {usd(review.varianceUsd)} · invoice {inr(review.invoiceInr)}</p>
      <p>{review.route === "direct-wire" ? "AD Cat-I direct wire review" : "PA-CB routing review"} · Remittance {review.remittanceRef} · source page {review.anchor.page}</p>
      <p>Shipping evidence {review.shippingBill} · purpose {review.observedPurpose} / {review.declaredPurpose} · screening {review.screeningRef}</p>
      {review.explanation && <p>{review.explanation}</p>}
      {canCall && <PilotForm action={progress.bind(null, id, "voice")} label="Request Bolna read-back">
        <label>Call language<select name="language">{["Hinglish", "English", "Tamil", "Kannada"].map((language) =>
          <option key={language}>{language}</option>)}</select></label>
      </PilotForm>}
      {checkers.length > 0 && <PilotForm action={progress.bind(null, id, "whatsapp")} label="Request WhatsApp approval">
        <label>Checker<select name="checkerId" required>{checkers.map((checker) =>
          <option key={checker.id} value={checker.id}>{checker.label}</option>)}</select></label>
      </PilotForm>}
      {member.role === "checker" && entry.state === "review" && <PilotForm action={progress.bind(null, id, "decision")} label="Record decision">
        <label>Decision<select name="outcome"><option value="approve">Approve for bank review</option><option value="rework">Return for rework</option></select></label>
        <label>Review note<input name="note" maxLength={600} required /></label>
      </PilotForm>}
      {["approved", "submitted", "accepted"].includes(entry.state) && <p className="pilot-links">
        <a href={`${root}/pack`}>Download AD bank review pack</a><a href={`${root}/pack?format=json`}>Download audit JSON</a>
      </p>}
      {member.role === "operations" && ["approved", "submitted"].includes(entry.state) &&
        <PilotForm action={progress.bind(null, id, "bank")} label="Record bank status">
          <label>Status<select name="outcome">{entry.state === "approved" ? <option value="submitted">Submitted to bank</option> : <>
            <option value="accepted">Accepted by bank</option><option value="rework">Bank requested rework</option>
          </>}</select></label>
          <label>Bank reference<input name="reference" maxLength={120} required /></label>
          <label className="pilot-wide">Bank response note<input name="note" maxLength={600} required /></label>
        </PilotForm>}
    </section>}
    <section className="workspace pilot-panel">
      <h2>Case history</h2>
      <ol className="pilot-list">{events.map((event, index) => <li key={index}>
        <span>{event.kind.replaceAll("_", " ")} · {event.actor_label ?? "system"}</span>
        <time dateTime={event.occurred_at.toISOString()}>{event.occurred_at.toISOString().slice(0, 16).replace("T", " ")} UTC</time>
      </li>)}</ol>
    </section>
  </>;
}
