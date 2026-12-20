"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { FileSearch, LocateFixed } from "lucide-react";
import { MERCHANT, SELF_DECLARATION, usd } from "@/lib/nikaas";
import type { SettlementDetails } from "@/lib/settlement";
import { Overlay } from "./overlay";
import "./evidence-inspector.css";

type EvidenceRow = { label: string; value: string; field?: string };
type EvidenceDocument = { title: string; tab: string; subtitle: string; rows: EvidenceRow[] };
type Location = { page: number; row?: number };

// Generate the displayed field and the corresponding SVG text from the same source.
function evidenceDocuments(details: SettlementDetails, split: boolean, shippingBill?: string): EvidenceDocument[] {
  const declared = shippingBill === SELF_DECLARATION;
  const referenceType = details.kind === "SAC" ? "SOFTEX" : "Shipping Bill";
  const reference = shippingBill || details.shippingReference;
  const mismatch = details.observedPurpose !== details.expectedPurpose;
  const description = details.description.length > 48 ? details.description.slice(0, 47) + "…" : details.description;
  return [
    {
      title: "Commercial invoice", tab: "Invoice", subtitle: description,
      rows: [
        ...details.allocations.map((allocation) => ({ label: allocation.invoice, value: usd(allocation.usd) })),
        { label: split ? "Total across invoices" : "Invoice total", value: usd(details.amount), field: "Gross invoice amount" },
        { label: "Export purpose", value: details.expectedPurpose, field: mismatch ? "Expected purpose code" : undefined },
      ],
    },
    {
      title: declared ? "Quarterly declaration" : referenceType,
      tab: declared ? "Declaration" : referenceType,
      subtitle: declared ? "Quarterly self-declaration selected" : reference ? "Export evidence" : "Reference required for review",
      rows: [
        { label: declared ? "Declaration" : "Reference number", value: reference || "Not supplied",
          field: declared ? "Quarterly declaration" : `${referenceType} number` },
        { label: "Destination", value: details.countryName },
        { label: "Invoice value", value: usd(details.amount) },
        { label: "Purpose code", value: details.expectedPurpose },
      ],
    },
    {
      title: "SWIFT MT103", tab: "MT103", subtitle: "Single customer credit transfer",
      rows: [
        { label: ":33B: Instructed amount", value: usd(details.amount) },
        { label: ":71F: Sender charges", value: usd(details.feeUsd), field: "SWIFT fee deduction" },
        { label: ":32A: Net receipt", value: usd(details.netUsd), field: "Net remittance" },
        { label: ":70: Purpose code", value: details.observedPurpose, field: mismatch ? "Received purpose code" : "Purpose code" },
      ],
    },
  ];
}

function DocumentValue({ value, y, active }: { value: string; y: number; active: boolean }) {
  const text = useRef<SVGTextElement>(null);
  const highlight = useRef<SVGRectElement>(null);
  useLayoutEffect(() => {
    if (!active || !text.current || !highlight.current) return;
    // Bounds in SVG units track the rendered font, amount length and document scale.
    const { x, y, width, height } = text.current.getBBox();
    const box = highlight.current;
    box.setAttribute("x", String(x - 5));
    box.setAttribute("y", String(y - 3));
    box.setAttribute("width", String(width + 10));
    box.setAttribute("height", String(height + 6));
  }, [active, value, y]);
  return <>
    {active && <rect ref={highlight} rx="2" fill="#fff285" stroke="#eab709" />}
    <text ref={text} x="371" y={y} textAnchor="end" className="doc-bold">{value}</text>
  </>;
}

function SourcePage({ details, document, row }: {
  details: SettlementDetails; document: EvidenceDocument; row?: number;
}) {
  return <div className="document-page">
    <svg className="evidence-svg" role="img" aria-label={`Sample ${document.title} for ${details.buyer}`} viewBox="0 0 408 408">
      <rect width="408" height="408" fill="white" />
      <rect x="25" y="26" width="29" height="29" rx="6" fill="#002970" />
      <path d="M32 47V35h15M32 41h11" stroke="#00baf2" strokeWidth="2" fill="none" />
      <text x="64" y="39" className="doc-title">{document.title}</text>
      <text x="64" y="55" className="doc-muted">{document.subtitle}</text>
      <path d="M25 75h358" className="doc-line" />
      <text x="25" y="97" className="doc-label">EXPORTER</text>
      <text x="224" y="97" className="doc-label">BUYER</text>
      <text x="25" y="115">{MERCHANT}</text><text x="224" y="115">{details.buyer}</text>
      <text x="25" y="132" className="doc-muted">Tiruppur, India</text>
      <text x="224" y="132" className="doc-muted">{details.countryName}</text>
      <rect x="25" y="153" width="358" height="27" rx="3" fill="#eef4fb" />
      <text x="35" y="170" className="doc-label">PARTICULARS</text>
      <text x="371" y="170" textAnchor="end" className="doc-label">VALUE</text>
      {document.rows.map((entry, index) => {
        const y = 205 + index * 34;
        return <g key={entry.label}>
          <text x="35" y={y}>{entry.label}</text>
          <DocumentValue value={entry.value} y={y} active={index === row} />
          <path d={`M25 ${y + 13}h358`} className="doc-line" />
        </g>;
      })}
      <text x="25" y="383" className="doc-label">PAYTM NIKAAS · SANDBOX EVIDENCE</text>
    </svg>
    <span className="scan-sweep" aria-hidden="true" />
  </div>;
}

export function EvidenceInspector({ details, split, shippingBill, onClose }: {
  details: SettlementDetails; split: boolean; shippingBill?: string; onClose: () => void;
}) {
  const [selected, setSelected] = useState<Location>({ page: 0 });
  const [hovered, setHovered] = useState<Location | null>(null);
  const active = hovered ?? selected;
  const docs = evidenceDocuments(details, split, shippingBill);
  return <Overlay title="PDF evidence" id="evidence-title" kind="evidence" icon={<FileSearch size={21} />}
    subtitle="Hover, focus or tap a field to highlight it in the sample document." onClose={onClose}>
    <div className="evidence-review">
      <div className="evidence-review-source">
        <div role="group" aria-label="Source documents" className="evidence-review-switcher">
          {docs.map((doc, page) => <button key={doc.tab} type="button" aria-label={doc.title}
            aria-pressed={active.page === page} onClick={() => setSelected({ page })}>{doc.tab}</button>)}
        </div>
        <SourcePage document={docs[active.page]} row={active.row} details={details} />
      </div>
      <section className="evidence-review-values" aria-label="Extracted fields">
        <h3>Extracted fields</h3>
        {docs.map((doc, page) => doc.rows.map(({ field, value }, row) => field && (
          <button key={field} type="button" aria-pressed={active.page === page && active.row === row}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered({ page, row }); }}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => { setHovered(null); setSelected({ page, row }); }}
            onClick={() => setSelected({ page, row })}>
            <span>{field}<small>{doc.title}</small></span>
            <strong>{value}</strong><LocateFixed size={16} aria-hidden="true" />
          </button>
        )))}
      </section>
    </div>
  </Overlay>;
}
