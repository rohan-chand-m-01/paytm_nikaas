import { randomUUID } from "node:crypto";
import { screenExport } from "./guardrails";
import { FX_RATE, QUOTE_TTL_MS, convertedAmount, type BuyerQuote, type Classification, type Payment, type Pricing, type Quote } from "./nikaas";
import { createDpdpConsentId } from "./dpdp/consent";

const runtime = globalThis as typeof globalThis & {
  nikaasQuotes?: Map<string, Quote>;
  nikaasQuoteRenewals?: Map<string, string>;
  nikaasBuyerLinks?: Map<string, string>;
};
const quotes = runtime.nikaasQuotes ??= new Map<string, Quote>();
const RETENTION_MS = 24 * 60 * 60 * 1000;
const renewed = runtime.nikaasQuoteRenewals ??= new Map<string, string>();
const buyerLinks = runtime.nikaasBuyerLinks ??= new Map<string, string>();

function removeQuote(id: string, quote?: Quote) {
  if (quote?.buyer_token && buyerLinks.get(quote.buyer_token) === id) buyerLinks.delete(quote.buyer_token);
  quotes.delete(id);
  renewed.delete(id);
}

function ensureBuyerLink(quote: Quote) {
  quote.buyer_token ??= randomUUID();
  buyerLinks.set(quote.buyer_token, quote.quote_id);
}

export function makeQuote(description: string, usd: number, classification: Classification, rate = FX_RATE, buyerToken?: string,
  context: Pricing & { shippingReference?: string; dpdp_consent_id?: string; dpdp_audit_events?: string[]; pii_redaction_verified?: boolean } = {}): Quote | null {
  const rules = screenExport(description, context.landedUsd ?? usd, rate);
  if (rules.route !== "pa-cb" || classification.confidence < 0.8) return null;
  const now = Date.now();
  for (const [id, quote] of quotes) {
    if (now - quote.expiresAt >= RETENTION_MS) removeQuote(id, quote);
  }
  const quote: Quote = {
    ...context, dpdp_consent_id: context.dpdp_consent_id ?? createDpdpConsentId(now),
    quote_id: randomUUID(), description, usd, rate, inr: convertedAmount(usd, rate),
    expiresAt: now + QUOTE_TTL_MS, classification, paidAt: null, buyer_token: buyerToken,
  };
  quotes.set(quote.quote_id, quote);
  ensureBuyerLink(quote);
  return quote;
}

export function findQuote(id: string) {
  const quote = quotes.get(id);
  if (quote && Date.now() - quote.expiresAt < RETENTION_MS) return quote;
  removeQuote(id, quote);
}

export function findCheckoutQuote(id: string) {
  let current = findQuote(id);
  while (current) {
    const replacement = renewed.get(current.quote_id);
    if (!replacement) {
      ensureBuyerLink(current);
      return current;
    }
    current = findQuote(replacement);
  }
}

export function findBuyerQuote(token: string) {
  const id = buyerLinks.get(token);
  return id ? findCheckoutQuote(id) : undefined;
}

export function buyerQuoteDetails(quote: Quote, token: string): BuyerQuote {
  const { description, usd, inr, rate, expiresAt, paidAt } = quote;
  const { country, dutyRate, dutyUsd, landedUsd, paymentMethod, payerName } = quote;
  return { description, usd, inr, rate, expiresAt, paidAt, country, dutyRate, dutyUsd, landedUsd,
    paymentMethod, payerName, dpdp_consent_id: quote.dpdp_consent_id,
    dpdp_audit_events: quote.dpdp_audit_events, reference: token.slice(0, 8).toUpperCase() };
}

export function renewQuote(id: string, rate: number): Quote | null {
  const current = findCheckoutQuote(id);
  if (!current) return null;
  if (current.paidAt || Date.now() < current.expiresAt) return current;
  const { country, dutyRate, dutyUsd, landedUsd, shippingReference, dpdp_consent_id, dpdp_audit_events, pii_redaction_verified } = current;
  const fresh = makeQuote(current.description, current.usd, current.classification, rate, current.buyer_token,
    { country, dutyRate, dutyUsd, landedUsd, shippingReference, dpdp_consent_id, dpdp_audit_events, pii_redaction_verified });
  if (fresh) renewed.set(current.quote_id, fresh.quote_id);
  return fresh;
}

export function captureQuote(id: string, payment: Payment = {}) {
  const quote = findQuote(id);
  if (!quote) return { status: 404, error: "This sandbox link is unavailable." };
  if (quote.paidAt) return { status: 200, quote };
  if (Date.now() >= quote.expiresAt) return { status: 409, error: "The FX lock expired. Refresh the quote before paying." };
  const rules = screenExport(quote.description, quote.landedUsd ?? quote.usd, quote.rate);
  if (rules.route !== "pa-cb") return { status: 422, error: "This export is ineligible for PA-CB checkout." };
  Object.assign(quote, payment, { paidAt: Date.now() });
  return { status: 200, quote };
}
