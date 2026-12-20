import { classify } from "@/lib/classifier";
import { countries, priceExport } from "@/lib/duty";
import { getFxReference } from "@/lib/fx-reference";
import { screenExport } from "@/lib/guardrails";
import { parseUsd, type Country } from "@/lib/nikaas";
import { makeQuote } from "@/lib/quote-store";
import { saveSandboxQuote } from "@/lib/sandbox-state";
import { redactPII } from "@/lib/dpdp/redact-pii";

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  const description = typeof data?.description === "string" ? data.description.trim() : "";
  const amount = typeof data?.usd === "string" ? parseUsd(data.usd) : null;
  if (description.length < 4 || description.length > 240 || amount === null) {
    return Response.json({ error: "Provide an item description and a valid USD amount." }, { status: 400 });
  }
  const country = data.country ?? "US";
  const shippingReference = typeof data.shippingReference === "string" ? data.shippingReference.trim().toUpperCase() : "";
  if (typeof country !== "string" || !Object.hasOwn(countries, country) || (shippingReference && !/^[A-Z0-9][A-Z0-9 /-]{0,31}$/.test(shippingReference))) {
    return Response.json({ error: "Choose a buyer country and check the shipping reference." }, { status: 400 });
  }
  const reference = await getFxReference();
  const rules = screenExport(description, amount, reference.rate);
  if (rules.route !== "pa-cb") {
    return Response.json({ error: "PA-CB payment unavailable for this export.", route: rules.route, reference }, { status: 422 });
  }
  const redaction = redactPII(description);
  const auditEvents = redaction.redacted ? ["[DPDP PII-Redacted]"] : [];
  if (redaction.redacted) console.info("[DPDP PII-Redacted]");
  const classification = await classify(redaction.text);
  const pricing = priceExport(classification, country as Country, amount);
  const guard = screenExport(description, pricing.landedUsd ?? amount, reference.rate);
  if (guard.route !== "pa-cb") {
    return Response.json({ error: "The checkout total exceeds the ₹25 lakh sandbox cap. Use AD Cat-I Direct Wire.",
      route: guard.route, classification, pricing, reference, dpdp_audit_events: auditEvents,
      pii_redaction_verified: true }, { status: 422 });
  }
  if (data.preview === true) return Response.json({ classification, pricing, reference,
    dpdp_audit_events: auditEvents, pii_redaction_verified: true });
  const quote = makeQuote(description, amount, classification, reference.rate, undefined,
    { ...pricing, shippingReference, dpdp_audit_events: auditEvents, pii_redaction_verified: true });
  if (quote) await saveSandboxQuote(quote);
  return Response.json({ classification, pricing, quote, reference, dpdp_consent_id: quote?.dpdp_consent_id,
    dpdp_audit_events: auditEvents, pii_redaction_verified: true });
}
