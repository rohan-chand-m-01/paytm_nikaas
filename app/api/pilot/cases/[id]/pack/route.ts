import { jsPDF } from "jspdf";
import { currentMember } from "@/lib/pilot/auth";
import { caseDetails, PilotError, sha256 } from "@/lib/pilot/cases";
import { closureRecord } from "@/lib/pilot/pack";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const { id } = await context.params;
  try {
    const details = await caseDetails(member, id);
    const record = closureRecord(details);
    const { intake, review, checker_decision: decision, voice_read_back: voiceConfirmation } = record;
    const canonical = JSON.stringify(record, null, 2);
    const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    if (new URL(request.url).searchParams.get("format") === "json") {
      headers.set("Content-Type", "application/json; charset=utf-8");
      headers.set("Content-Disposition", 'attachment; filename="nikaas-audit-record.json"');
      return new Response(canonical, { headers });
    }
    const doc = new jsPDF({ compress: true });
    doc.setProperties({ author: "Paytm Nikaas", title: "AD Bank Review Pack" });
    doc.setCreationDate(new Date(decision.at));
    doc.setTextColor("#002970").setFontSize(20).text("AD Bank Review Pack", 18, 24);
    doc.setFontSize(10).text("Paytm Nikaas | Export reconciliation and source evidence", 18, 32);
    doc.setTextColor("#162b42").setFontSize(10);
    const fields = [
      "Case " + id,
      "Exporter: " + intake.exporter,
      "Buyer: " + intake.buyer + " (" + intake.corridor + ")",
      "Invoice: " + intake.invoiceRef + " | USD " + intake.invoiceUsd.toFixed(2),
      "Description: " + intake.description,
      "Received: USD " + review.receivedUsd.toFixed(2) + " | Fee: USD " + review.feeUsd.toFixed(2),
      "Variance: USD " + review.varianceUsd.toFixed(2),
      "FX: " + review.rate + " INR/USD | Source: " + review.fxReference,
      "Settlement reference: " + review.remittanceRef,
      "Shipping evidence: " + review.shippingBill,
      "Purpose: " + review.observedPurpose + " received / " + review.declaredPurpose + " expected",
      "Screening reference: " + review.screeningRef,
      "Routing review: " + review.route,
      "Source for remittance: " + review.anchor.documentId + ", page " + review.anchor.page,
      "Reconciliation notes: " + review.explanation,
      "Checker: " + decision.member + " at " + decision.at,
      "Maker evidence: " + (voiceConfirmation ? "Bolna read-back at " + String(voiceConfirmation.at) : "Written exporter submission"),
      "Checker notes: " + decision.note,
      "SHA-256 of the accompanying UTF-8 audit JSON: " + sha256(canonical),
      "AD bank review, reporting and closure are recorded separately.",
      ...record.documents.map((file) => `${file.kind}: ${file.name} | SHA-256 ${file.sha256}`),
    ];
    let y = 44;
    for (const field of fields) {
      const visible = field.normalize("NFKD").replace(/[^\x20-\x7E]/g, "?");
      const lines: string[] = doc.splitTextToSize(visible, 173);
      if (y + lines.length * 5 > 275) { doc.addPage(); y = 22; }
      doc.text(lines, 18, y);
      y += lines.length * 5 + 3;
    }
    headers.set("Content-Type", "application/pdf");
    headers.set("Content-Disposition", 'attachment; filename="nikaas-bank-review-pack.pdf"');
    return new Response(doc.output("arraybuffer"), { headers });
  } catch (error) {
    if (error instanceof PilotError) return new Response(error.message, { status: error.status });
    throw error;
  }
}
