import type { jsPDF } from "jspdf";
import { BUYER, MERCHANT, SELF_DECLARATION, type Checker, type Maker, type Scenario, usd } from "./nikaas";
import type { SettlementDetails } from "./settlement";

const NAVY = "#002970";
const CYAN = "#00BAF2";
const INK = "#142d52";
const MUTED = "#506682";
const WIDTH = 170;
const LEFT = 20;
const IEC = "ABCFT2041K";
const amountInr = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plainInr = (amount: number) => "INR " + amountInr.format(amount);
const printable = (value: string) => value.normalize("NFKD").replace(/[^\x20-\x7e]/g, "?");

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

function header(doc: jsPDF, page: number, title: string, ref: string) {
  doc.setFillColor(NAVY).rect(0, 0, 210, 36, "F");
  doc.setFillColor(CYAN).rect(0, 36, 210, 1.6, "F");
  doc.setFont("helvetica", "bold").setTextColor("#FFFFFF").setFontSize(11).text("PAYTM NIKAAS", LEFT, 14);
  doc.setFontSize(19).text(title, LEFT, 26);
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor("#DEF4FF").text("AD CAT-I SANDBOX", 190, 14, { align: "right" });
  doc.setDrawColor("#DCE6F1").line(LEFT, 275, 190, 275);
  doc.setFontSize(8).setTextColor(MUTED).text(`${ref}  |  Simulated bank evidence`, LEFT, 282);
  doc.text(`${page} / 3`, 190, 282, { align: "right" });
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

export async function downloadClosurePack({ caseId, scenario, details, maker, checker }: {
  caseId: string; scenario: Scenario | null; details: SettlementDetails; maker: Maker; checker: Checker;
}) {
  const { ref, fira, irm } = caseReferences(caseId);
  const selfDeclared = maker.shipping_bill_no === SELF_DECLARATION;
  const declarationQuarter = selfDeclared ? quarter(checker.approvedAt) : null;
  const allocations = scenario === "split" ? [
    { invoice: "INV-2041", usd: 2500 }, { invoice: "INV-2042", usd: 1700 },
  ] : [{ invoice: "INV-2041", usd: details.amount }];
  const record = {
    version: 1,
    sandbox: true,
    case_id: caseId,
    scenario,
    exporter: MERCHANT,
    iec: IEC,
    buyer: BUYER,
    description: details.description,
    invoice_allocations: allocations,
    exchange_rate_inr_per_usd: details.rate,
    gross_usd: details.amount,
    net_usd: details.netUsd,
    net_inr: details.netInr,
    swift_fee_usd: details.feeUsd,
    swift_fee_inr: details.feeInr,
    separately_recorded_fee_inr: details.separatelyRecordedFeeInr,
    received_purpose_code: details.observedPurpose,
    reviewed_purpose_code: details.expectedPurpose,
    efira_reference: fira,
    irm_reference: irm,
    declaration_quarter: declarationQuarter,
    maker,
    checker,
  };
  const canonical = JSON.stringify(record, null, 2).replace(/[^\u0000-\u007F]/g, (character) => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
  const [{ jsPDF }, digest] = await Promise.all([
    import("jspdf"),
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)),
  ]);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const doc = new jsPDF({ compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: "AD Bank Closure Pack", subject: `Sandbox export settlement ${ref}`, author: "Paytm Nikaas", keywords: `SHA-256 ${hash}` });
  doc.setCreationDate(new Date(checker.approvedAt));

  header(doc, 1, "AD Bank Closure Pack", ref);
  let y = heading(doc, "1. e-FIRA and inward remittance", 51);
  y = rows(doc, [
    ["Exporter", MERCHANT], ["Merchant IEC", IEC], ["Overseas buyer", BUYER], ["Export description", details.description],
    ["Simulated e-FIRA reference", fira], ["Simulated IRM reference", irm],
    ["Routing", "PPSL PA-CB > segregated InCA at AD Category-I bank"],
  ], y);
  y = heading(doc, "2. Invoice allocation and reconciled receipt", y);
  y = rows(doc, [
    ...allocations.map(({ invoice, usd: amount }): [string, string] => [invoice, usd(amount)]),
    ["Gross receipt", usd(details.amount)], ["Locked USD / INR rate", plainInr(details.rate)],
    ["SWIFT deduction", `${usd(details.feeUsd)} / ${plainInr(details.feeInr)}`],
    ["Net InCA settlement", `${usd(details.netUsd)} / ${plainInr(details.netInr)}`],
  ], y);
  paragraph(doc, "AD Category-I Sandbox Simulator. References document the simulated collection, FX settlement and EDPMS outcome.", y);

  doc.addPage();
  header(doc, 2, "Closure evidence & approval", ref);
  y = heading(doc, "3. Shipping evidence and FEMA declaration", 51);
  y = rows(doc, [
    ["Shipping Bill or declaration", selfDeclared ? SELF_DECLARATION : `SB-${maker.shipping_bill_no}`],
    ["FEMA declaration", selfDeclared ? `Quarterly exporter declaration for ${declarationQuarter} (demo)` : "Exporter realisation statement (demo)"],
    ["Purpose code received", details.observedPurpose], ["Purpose code for AD review", details.expectedPurpose],
  ], y);
  y = paragraph(doc, "The exporter confirms the described receipt, recorded bank charges and realisation details for AD bank review. All entries in this pack are sandbox records.", y);
  y = heading(doc, "4. Maker and checker", y);
  y = rows(doc, [
    ["Maker", maker.source === "bolna" ? "Bolna Voice AI (live webhook)" : "Bolna Voice AI (stage simulation)"],
    ["Confirmed read-back (UTC)", maker.confirmedAt],
    ["Checker", "MSME WhatsApp approval (sandbox preview)"],
    ["Checker approval (UTC)", checker.approvedAt],
    ["Approved write-off", plainInr(checker.writeoffInr)],
    ["Bank fees separately recorded", plainInr(details.separatelyRecordedFeeInr)],
    ["EDPMS status", "Closed in AD Category-I Sandbox Simulator"],
  ], y);
  y = heading(doc, "5. SHA-256 audit digest", y);
  doc.setFont("courier", "bold").setFontSize(9).setTextColor(NAVY).text(hash, LEFT, y);

  doc.addPage();
  header(doc, 3, "Canonical audit record", ref);
  paragraph(doc, "Digest input uses UTF-8, LF line endings and no trailing newline. Indentation is two spaces. Long values may wrap for display.", 50);
  doc.setFont("courier", "normal").setFontSize(7.35).setTextColor(INK);
  const jsonLines = canonical.split("\n").flatMap((line) => doc.splitTextToSize(line, WIDTH) as string[]);
  doc.text(jsonLines, LEFT, 65, { lineHeightFactor: 1.12 });
  doc.save(`AD-Bank-Closure-Pack-${ref}.pdf`);
}
