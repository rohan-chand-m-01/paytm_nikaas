import { ShieldCheck } from "lucide-react";
import "./audit-drawer.css";

export function DpdpConsentFooter({ consentId }: { consentId?: string }) {
  if (!consentId) return null;
  return <span className="dpdp-consent-pill" title={`Consent reference ${consentId}`}>
    <ShieldCheck size={13} /> DPDP Consent Active <span aria-hidden="true">•</span> India Storage (Mumbai)
  </span>;
}
