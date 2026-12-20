"use client";

import "./audit-drawer.css";

export function DpdpAuditDrawer({ events }: { events: string[] }) {
  return <details className="dpdp-audit-drawer">
    <summary>Developer &amp; audit log</summary>
    <div>
      {events.length
        ? events.map((event, index) => <p key={`${event}-${index}`}>{event}</p>)
        : <p>PII scan completed; no identifiers were redacted.</p>}
    </div>
  </details>;
}
