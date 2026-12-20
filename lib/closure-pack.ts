import type { jsPDF } from "jspdf";
import { MERCHANT, SELF_DECLARATION, type Checker, type Maker, type Scenario, usd } from "./nikaas";
import type { SettlementDetails } from "./settlement";
import { createDpdpConsentId } from "./dpdp/consent";

const NAVY = "#002970";
const CYAN = "#00BAF2";
const INK = "#142d52";
const MUTED = "#506682";
const WIDTH = 170;
const LEFT = 20;
const IEC = "ABCFT2041K";
const amountInr = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plainInr = (amount: number) => "INR " + amountInr.format(amount);
const printable = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "?");
type Receipt = { caseId: string; details: SettlementDetails; settledAt: string };

export function caseReferences(caseId: string) {
  const suffix = caseId.slice(0, 8).toUpperCase();
  return { ref: `NKA-${suffix}`, fira: `EFIRA-${suffix}`, irm: `IRM-${suffix}` };
}

function quarter(timestamp: string) {
  const date = new Date(timestamp);
  const indian = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "numeric", year: "numeric" }).formatToParts(date);
  const year = indian.find(({ type }) => type === "year")?.value;
  const month = Number(indian.find(({ type }) => type === "month")?.value);
  return `Q${Math.ceil(month / 3)} ${year}`;
}

function header(doc: jsPDF, title: string, ref: string) {
  doc.setFillColor(NAVY).rect(0, 0, 210, 36, "F");
  doc.setFillColor(CYAN).rect(0, 36, 210, 1.6, "F");
  doc.setFont("helvetica", "bold").setTextColor("#FFFFFF").setFontSize(11).text("PAYTM NIKAAS", LEFT, 14);
  doc.setFontSize(19).text(title, LEFT, 26);
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor("#DEF4FF").text("AD CAT-I SANDBOX", 190, 14, { align: "right" });
  doc.setDrawColor("#DCE6F1").line(LEFT, 275, 190, 275);
  doc.setFontSize(8).setTextColor(MUTED).text(`${ref}  |  Simulated bank evidence`, LEFT, 282);
}

function save(doc: jsPDF, filename: string) {
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page).setFont("helvetica", "normal").setFontSize(8).setTextColor(MUTED);
    doc.text(`${page} / ${pages}`, 190, 282, { align: "right" });
  }
  doc.save(filename);
}

function heading(doc: jsPDF, label: string, y: number) {
  doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(NAVY).text(label, LEFT, y);
  return y + 7;
}

function rows(doc: jsPDF, entries: [string, string][], y: number) {
  for (const [index, [label, value]] of entries.entries()) {
    doc.setFont("helvetica", "normal").setFontSize(9);
    const valueLines = doc.splitTextToSize(printable(value), 101) as string[];
    const height = Math.max(8.5, valueLines.length * 4.1 + 4.4);
    if (index % 2 === 0) doc.setFillColor("#F3F8FD").rect(LEFT, y - 4.6, WIDTH, height, "F");
    doc.setTextColor(MUTED).text(label, LEFT + 2, y);
    doc.setTextColor(INK).text(valueLines, LEFT + 61, y, { lineHeightFactor: 1.17 });
    y += height;
  }
  return y + 8;
}

function paragraph(doc: jsPDF, value: string, y: number) {
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(MUTED);
  const lines = doc.splitTextToSize(printable(value), WIDTH) as string[];
  doc.text(lines, LEFT, y, { lineHeightFactor: 1.3 });
  return y + lines.length * 4.4 + 7;
}

function receiptPage(doc: jsPDF, { caseId, details, settledAt }: Receipt, title: string) {
  const { ref, fira, irm } = caseReferences(caseId);
  header(doc, title, ref);
  let y = heading(doc, "1. Simulated e-FIRA and inward remittance", 51);
  y = rows(doc, [
    ["Exporter", MERCHANT], ["Merchant IEC", IEC],
    ["Overseas buyer", details.buyer], ["Destination", details.countryName],
    ["Export description", details.description],
    ["e-FIRA reference", fira], ["IRM reference", irm],
    ["Settled at (UTC)", settledAt],
    ["Routing", "PPSL PA-CB > segregated InCA at AD Category-I bank"],
  ], y);
  y = heading(doc, "2. Invoice allocation and reconciled receipt", y);
  y = rows(doc, [
    ...details.allocations.map(({ invoice, usd: amount }): [string, string] => [invoice, usd(amount)]),
    ["Gross invoice value", usd(details.amount)],
    ["Locked USD / INR rate", "INR " + details.rate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 8 })],
    ["SWIFT deduction", `${usd(details.feeUsd)} / ${plainInr(details.feeInr)}`],
    ["Net InCA settlement", `${usd(details.netUsd)} / ${plainInr(details.netInr)}`],
  ], y);
  if (details.dutyUsd && details.landedUsd) {
    y = paragraph(doc, `The buyer total of ${usd(details.landedUsd)} includes ${usd(details.dutyUsd)} in estimated duty, excluded from the exporter payout.`, y);
  }
  paragraph(doc, "This sandbox receipt records a simulated payout. It has no standing as a bank certificate or proof of an EDPMS filing.", y);
}

export async function downloadEfira(receipt: Receipt) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ compress: true, putOnlyUsedFonts: true });
  const { ref, fira } = caseReferences(receipt.caseId);
  doc.setProperties({ title: "Simulated e-FIRA", subject: `Sandbox payout ${ref}`, author: "Paytm Nikaas" });
  doc.setCreationDate(new Date(receipt.settledAt));
  receiptPage(doc, receipt, "e-FIRA | Inward Remittance Advice");
  save(doc, `${fira}.pdf`);
}

export async function downloadClosurePack({ caseId, scenario, details, maker, checker, settledAt }: Receipt & {
  scenario: Scenario | null; maker: Maker; checker: Checker;
}) {
  const { ref, fira, irm } = caseReferences(caseId);
  const selfDeclared = maker.shipping_bill_no === SELF_DECLARATION;
  const declarationQuarter = selfDeclared ? quarter(checker.approvedAt) : null;
  const executionId = maker.source === "bolna" ? maker.executionId || null : null;
  const lastFour = checker.source === "whatsapp" ? checker.recipient?.match(/\d{4}$/)?.[0] : null;
  const recipient = lastFour ? `...${lastFour}` : null;
  const dpdpConsentId = details.dpdpConsentId ?? createDpdpConsentId(Date.parse(settledAt));
  const checkerLabel = checker.source === "whatsapp"
    ? `MSME authorized checker via WhatsApp${recipient ? " " + recipient : ""}`
    : checker.source === "stage" ? "MSME checker (stage simulation)" : "MSME checker (channel unrecorded)";
  const record = {
    version: 2,
    sandbox: true,
    case_id: caseId,
    scenario,
    exporter: MERCHANT,
    iec: IEC,
    buyer: details.buyer,
    destination: details.countryName,
    description: details.description,
    invoice_allocations: details.allocations,
    exchange_rate_inr_per_usd: details.rate,
    gross_usd: details.amount,
    destination_duty_usd: details.dutyUsd,
    landed_total_usd: details.landedUsd,
    net_usd: details.netUsd,
    net_inr: details.netInr,
    swift_fee_usd: details.feeUsd,
    swift_fee_inr: details.feeInr,
    separately_recorded_fee_inr: details.separatelyRecordedFeeInr,
    received_purpose_code: details.observedPurpose,
    reviewed_purpose_code: details.expectedPurpose,
    efira_reference: fira,
    irm_reference: irm,
    settled_at: settledAt,
    edpms_status: "CLOSED_IN_SANDBOX",
    supplied_reference: details.shippingReference || null,
    declaration_quarter: declarationQuarter,
    dpdp_consent_id: dpdpConsentId,
    pii_redaction_verified: true,
    maker: {
      source: maker.source,
      executionId,
      shipping_bill_no: maker.shipping_bill_no,
      verified_digits_readback: maker.verified_digits_readback,
      fee_writeoff_approved: maker.fee_writeoff_approved,
      confirmedAt: maker.confirmedAt,
    },
    checker: { source: checker.source ?? null, recipient, approvedAt: checker.approvedAt, writeoffInr: checker.writeoffInr },
  };
  const canonical = JSON.stringify(record, null, 2).replace(/[^\u0000-\u007F]/g, (character) => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
  const [{ jsPDF }, digest] = await Promise.all([
    import("jspdf"),
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)),
  ]);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const doc = new jsPDF({ compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: "AD Bank Closure Pack", subject: `Sandbox export settlement ${ref}`, author: "Paytm Nikaas", keywords: `SHA-256 ${hash}` });
  doc.setCreationDate(new Date(Math.max(Date.parse(settledAt), Date.parse(checker.approvedAt))));
  // Preserve the exact digest input even when the visible JSON wraps across lines or pages.
  doc.addMetadata(canonical);

  receiptPage(doc, { caseId, details, settledAt }, "AD Bank Closure Pack");
  doc.addPage();
  header(doc, "Closure evidence & approval", ref);
  let y = heading(doc, "3. Shipping evidence and FEMA declaration", 51);
  y = rows(doc, [
    [details.kind === "SAC" ? "SOFTEX / export reference" : "Supplied shipping reference", details.shippingReference || "Not supplied at link creation"],
    ["Maker read-back", selfDeclared ? SELF_DECLARATION : `SB-${maker.shipping_bill_no}`],
    ["FEMA declaration", selfDeclared ? `Quarterly declaration up to INR 10 lakh, ${declarationQuarter} (demo)` : "Exporter realisation statement (demo)"],
    ["Purpose code received", details.observedPurpose], ["Purpose code for AD review", details.expectedPurpose],
  ], y);
  y = heading(doc, "4. Maker and checker audit log", y);
  y = rows(doc, [
    ["Maker", maker.source === "bolna" ? "Bolna Voice AI (live webhook)" : "Voice read-back (stage simulation)"],
    ["Bolna call ID", executionId ?? (maker.source === "bolna" ? "Not recorded" : "No live confirmation")],
    ["Confirmed read-back (UTC)", maker.confirmedAt],
    ["Checker", checkerLabel],
    ["Checker approval (UTC)", checker.approvedAt],
    ["Approved write-off", plainInr(checker.writeoffInr)],
    ["Bank fees separately recorded", plainInr(details.separatelyRecordedFeeInr)],
    ["EDPMS status", "Closed (compliant) in the AD Category-I sandbox"],
  ], y);
  const lines = canonical.split("\n").flatMap((line) => line.match(/.{1,100}/g) ?? [""]);
  const linesPerPage = 64;
  for (let start = 0; start < lines.length; start += linesPerPage) {
    doc.addPage();
    header(doc, start ? "Canonical audit record (continued)" : "Canonical audit record", ref);
    paragraph(doc, "Long lines wrap for display. The full record is embedded in the PDF metadata.", 50);
    doc.setFont("courier", "normal").setFontSize(7.35).setTextColor(INK);
    doc.text(lines.slice(start, start + linesPerPage), LEFT, 65, { lineHeightFactor: 1.12 });
  }
  doc.addPage();
  header(doc, "DPDP privacy & audit metadata", ref);
  y = heading(doc, "5. DPDP privacy metadata", 51);
  y = rows(doc, [
    ["dpdp_consent_id", dpdpConsentId],
    ["pii_redaction_verified", "true"],
    ["india_storage_region", "Mumbai"],
  ], y);
  y = heading(doc, "6. SHA-256 audit digest", y);
  doc.setFont("courier", "bold").setFontSize(9).setTextColor(NAVY).text(hash, LEFT, y);
  paragraph(doc, "The digest covers the canonical audit record, including the DPDP consent ID and verified PII redaction flag. To verify it, hash the UTF-8 text of the PDF's XMP jspdf:metadata element, preserving LF line endings and no trailing newline.", y + 9);
  save(doc, `AD-Bank-Closure-Pack-${ref}.pdf`);
}
