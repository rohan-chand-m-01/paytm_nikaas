"use client";

import { useState } from "react";
import { FileSearch, LocateFixed } from "lucide-react";
import { BUYER, MERCHANT, SELF_DECLARATION, SHIPPING_BILL, usd } from "@/lib/nikaas";
import type { SettlementDetails } from "@/lib/settlement";
import { Overlay } from "./overlay";

type Field = "gross" | "fee" | "purpose" | "bill";

const areas = {
  invoice: { gross: [287, 259, 90, 20], bill: [111, 309, 117, 20] },
  swift: { gross: [159, 165, 92, 19], fee: [159, 195, 83, 19], purpose: [159, 255, 81, 19], bill: [159, 285, 103, 19] },
} as const;

function Highlight({ area, show }: { area: readonly [number, number, number, number]; show: boolean }) {
  return <rect x={area[0]} y={area[1]} width={area[2]} height={area[3]} rx="2" fill="#fff285" stroke="#f0bc27" opacity={show ? 1 : 0} />;
}

function Invoice({ details, bill, active, split }: { details: SettlementDetails; bill: string; active: Field | null; split: boolean }) {
  return <svg role="img" aria-label="Sample commercial invoice showing the gross amount and shipping reference" viewBox="0 0 408 388" className="evidence-svg">
    <rect width="408" height="388" fill="#fff" />
    <rect x="25" y="26" width="29" height="29" rx="6" fill="#002970" />
    <path d="M32 47V35h15M32 41h11" stroke="#00baf2" strokeWidth="2" fill="none" />
    <text x="64" y="39" className="doc-title">Commercial invoice</text>
    <text x="64" y="53" className="doc-muted">{split ? "INV-2041 / INV-2042" : "INV-2041"} · USD</text>
    <path d="M25 74h358" className="doc-line" />
    <text x="25" y="95" className="doc-label">EXPORTER</text><text x="229" y="95" className="doc-label">BILL TO</text>
    <text x="25" y="114">{MERCHANT}</text><text x="229" y="114">{BUYER}</text>
    <text x="25" y="132" className="doc-muted">Tiruppur, India</text><text x="229" y="132" className="doc-muted">United States</text>
    <rect x="25" y="155" width="358" height="27" rx="3" fill="#eef4fb" />
    <text x="34" y="172" className="doc-label">DESCRIPTION</text><text x="369" y="172" className="doc-label" textAnchor="end">AMOUNT</text>
    <text x="34" y="203">{details.description.length > 30 ? details.description.slice(0, 30) + "…" : details.description}</text>
    <text x="369" y="203" textAnchor="end">{usd(split ? 2500 : details.amount)}</text>
    {split && <><text x="34" y="225" className="doc-muted">Second invoice allocation</text><text x="369" y="225" textAnchor="end">{usd(1700)}</text></>}
    <path d="M25 246h358M25 298h358M25 345h358" className="doc-line" />
    <Highlight area={areas.invoice.gross} show={active === "gross"} />
    <Highlight area={areas.invoice.bill} show={active === "bill"} />
    <text x="25" y="273" className="doc-bold">Gross invoice total</text><text x="369" y="273" textAnchor="end" className="doc-bold">{usd(details.amount)}</text>
    <text x="25" y="323" className="doc-muted">Shipping reference</text><text x="116" y="323" className="doc-bold">{bill}</text>
    <text x="25" y="365" className="doc-label">PAYTM NIKAAS · SANDBOX EVIDENCE</text>
  </svg>;
}

function Swift({ details, bill, active }: { details: SettlementDetails; bill: string; active: Field | null }) {
  return <svg role="img" aria-label="Sample SWIFT MT103 showing wire amount, charges, purpose code and shipping reference" viewBox="0 0 408 388" className="evidence-svg">
    <rect width="408" height="388" fill="#fff" />
    <rect x="25" y="26" width="29" height="29" rx="6" fill="#002970" />
    <path d="M31 42h17m-5-5 5 5-5 5" stroke="#00baf2" strokeWidth="2" fill="none" />
    <text x="64" y="39" className="doc-title">SWIFT MT103</text>
    <text x="64" y="53" className="doc-muted">Single customer credit transfer</text>
    <path d="M25 74h358" className="doc-line" />
    <text x="25" y="96" className="doc-label">BANK REFERENCE</text><text x="163" y="96" className="doc-bold">NKA-103-2041</text>
    <text x="25" y="119" className="doc-label">BENEFICIARY</text><text x="163" y="119">{MERCHANT}</text>
    <path d="M25 137h358" className="doc-line" />
    {(Object.keys(areas.swift) as Field[]).map((field) => <Highlight key={field} area={areas.swift[field]} show={active === field} />)}
    <text x="25" y="178" className="doc-muted">:33B: Instructed amount</text><text x="163" y="178" className="doc-bold">{usd(details.amount)}</text>
    <text x="25" y="208" className="doc-muted">:71F: Sender charges</text><text x="163" y="208" className="doc-bold">{details.feeUsd ? "−" : ""}{usd(details.feeUsd)}</text>
    <text x="25" y="238" className="doc-muted">:32A: Net settlement</text><text x="163" y="238" className="doc-bold">{usd(details.netUsd)}</text>
    <text x="25" y="268" className="doc-muted">:70: RBI purpose code</text><text x="163" y="268" className="doc-bold">{details.observedPurpose}</text>
    <text x="25" y="298" className="doc-muted">:70: Remittance ref.</text><text x="163" y="298" className="doc-bold">{bill}</text>
    <path d="M25 345h358" className="doc-line" />
    <text x="25" y="365" className="doc-label">PAYTM NIKAAS · SANDBOX EVIDENCE</text>
  </svg>;
}

export function EvidenceInspector({ details, split, shippingBill, onClose }: {
  details: SettlementDetails; split: boolean; shippingBill?: string; onClose: () => void;
}) {
  const [active, setActive] = useState<Field | null>(null);
  const bill = "SB-" + (shippingBill && shippingBill !== SELF_DECLARATION ? shippingBill : SHIPPING_BILL);
  const fields: { id: Field; label: string; value: string }[] = [
    { id: "gross", label: "Gross amount", value: usd(details.amount) },
    { id: "fee", label: "SWIFT deduction", value: (details.feeUsd ? "−" : "") + usd(details.feeUsd) },
    { id: "purpose", label: "Purpose Code", value: details.observedPurpose },
    { id: "bill", label: "Shipping Bill reference", value: bill },
  ];
  return <Overlay title="PDF evidence" id="evidence-title" kind="evidence" icon={<FileSearch size={21} />}
    subtitle="Hover or focus a field to locate it in the source documents." onClose={onClose}>
    <div className="inspector-body">
      <div className="evidence-fields">
        {fields.map((field) => <button key={field.id} type="button" className={active === field.id ? "located" : ""}
          aria-pressed={active === field.id} onPointerEnter={() => setActive(field.id)} onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(field.id)} onBlur={() => setActive(null)} onClick={() => setActive(field.id)}>
          <span>{field.label}<LocateFixed size={13} /></span><strong>{field.value}</strong>
        </button>)}
      </div>
      <div className="document-grid">
        <figure><figcaption><span>Commercial invoice</span><small>{split ? "2 invoice allocations" : "Page 1"}</small></figcaption><div className="document-page"><Invoice details={details} bill={bill} active={active} split={split} /><span className="scan-sweep" /></div></figure>
        <figure><figcaption><span>SWIFT MT103</span><small>Page 1</small></figcaption><div className="document-page"><Swift details={details} bill={bill} active={active} /><span className="scan-sweep" /></div></figure>
      </div>
    </div>
  </Overlay>;
}
