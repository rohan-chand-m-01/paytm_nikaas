import { jsPDF } from "jspdf";
import { z } from "zod";
import { currentMember, sameOrigin } from "@/lib/pilot/auth";
import { mockRequestBody, mockRoute } from "@/lib/mock/http";
import { mockCaseActivity, submitMockPack } from "@/lib/mock/service";

export function POST(request: Request) {
  return mockRoute(async () => {
    if (!sameOrigin(request)) return new Response(null, { status: 403 });
    const member = await currentMember();
    if (!member) return new Response(null, { status: 401 });
    const payload = JSON.parse(await mockRequestBody(request));
    const caseId = z.uuid().parse(payload?.case_id);
    const result = await submitMockPack(member, caseId, payload);
    const url = `/api/mock/ad-bank?caseId=${caseId}&packDigest=${result.acknowledgement.packDigest}`;
    return Response.json({ ...result, receipt: { pdf: url + "&format=pdf", json: url + "&format=json" } });
  });
}

export function GET(request: Request) {
  return mockRoute(async () => {
    const member = await currentMember();
    if (!member) return new Response(null, { status: 401 });
    const query = new URL(request.url).searchParams;
    const caseId = z.uuid().parse(query.get("caseId"));
    const { receipts } = await mockCaseActivity(member, caseId);
    const receipt = receipts.find((ack) => ack.packDigest === query.get("packDigest"));
    if (!receipt) return new Response(null, { status: 404 });
    const format = query.get("format") === "pdf" ? "pdf" : "json";
    const headers = {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="MOCK-eFIRA-${receipt.irmNumber}.${format}"`,
      "X-Content-Type-Options": "nosniff",
    };
    if (format === "json") return Response.json(receipt, { headers });
    const pdf = new jsPDF();
    pdf.setFontSize(18).text("MOCK e-FIRA / IRM acknowledgement", 18, 22);
    pdf.setFontSize(11).text([
      "Hackathon demonstration. No funds moved or EDPMS filing made.",
      "IRM: " + receipt.irmNumber, "Bank: " + receipt.adBankCode + " / " + receipt.adBankIfsc,
      "Purpose code: " + receipt.purposeCode, "Realized: INR " + receipt.realizedInr.toFixed(2),
      "EDPMS simulation: " + receipt.edpmsStatus,
      "Case: " + receipt.caseId, "Closure pack SHA-256:", receipt.packDigest,
    ], 18, 37);
    const reasons: string[] = pdf.splitTextToSize(receipt.exceptionReasons.join("\n"), 170);
    if (reasons.length) pdf.text(reasons, 18, 100);
    return new Response(pdf.output("arraybuffer"), { headers: { ...headers, "Content-Type": "application/pdf" } });
  });
}
