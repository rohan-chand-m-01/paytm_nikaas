import { jsPDF } from "jspdf";
import { currentMember } from "@/lib/pilot/auth";
import { caseDetails, PilotError, sha256 } from "@/lib/pilot/cases";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const { id } = await context.params;
  try {
    const { entry, documents, voiceConfirmation } = await caseDetails(member, id);
    if (!entry.review || entry.decision?.outcome !== "approve" || !["approved", "submitted", "accepted"].includes(entry.state)) {
      throw new PilotError("Checker approval is required for this pack.", 409);
    }
    const record = {
      version: 1,
      case_id: entry.id,
      intake: entry.intake,
      review: entry.review,
      voice_read_back: voiceConfirmation,
      checker_decision: entry.decision,
      documents: documents.map(({ id, kind, name, digest }) => ({ id, kind, name, sha256: digest })),
    };
    const canonical = JSON.stringify(record, null, 2);
    const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    if (new URL(request.url).searchParams.get("format") === "json") {
      headers.set("Content-Type", "application/json; charset=utf-8");
      headers.set("Content-Disposition", 'attachment; filename="nikaas-audit-record.json"');
      return new Response(canonical, { headers });
    }
    const doc = new jsPDF({ compress: true });
    doc.setProperties({ author: "Paytm Nikaas", title: "AD Bank Review Pack" });
    doc.setCreationDate(new Date(entry.decision.at));
    doc.setTextColor("#002970").setFontSize(20).text("AD Bank Review Pack", 18, 24);
    doc.setFontSize(10).text("Paytm Nikaas | Export reconciliation and source evidence", 18, 32);
    doc.setTextColor("#162b42").setFontSize(10);
    const fields = [
      "Case " + id,
      "Exporter: " + entry.intake.exporter,
      "Buyer: " + entry.intake.buyer + " (" + entry.intake.corridor + ")",
      "Invoice: " + entry.intake.invoiceRef + " | USD " + entry.intake.invoiceUsd.toFixed(2),
      "Description: " + entry.intake.description,
      "Received: USD " + entry.review.receivedUsd.toFixed(2) + " | Fee: USD " + entry.review.feeUsd.toFixed(2),
      "Variance: USD " + entry.review.varianceUsd.toFixed(2),
      "FX: " + entry.review.rate + " INR/USD | Source: " + entry.review.fxReference,
      "Settlement reference: " + entry.review.remittanceRef,
      "Shipping evidence: " + entry.review.shippingBill,
      "Purpose: " + entry.review.observedPurpose + " received / " + entry.review.declaredPurpose + " expected",
      "Screening reference: " + entry.review.screeningRef,
      "Routing review: " + entry.review.route,
      "Source for remittance: " + entry.review.anchor.documentId + ", page " + entry.review.anchor.page,
      "Reconciliation notes: " + entry.review.explanation,
      "Checker: " + entry.decision.member + " at " + entry.decision.at,
      "Maker evidence: " + (voiceConfirmation ? "Bolna read-back at " + String(voiceConfirmation.at) : "Written exporter submission"),
      "Checker notes: " + entry.decision.note,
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
