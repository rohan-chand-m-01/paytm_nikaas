export const FX_RATE = 83.5;
export const PA_CB_LIMIT = 2_500_000;
export const DECLARATION_LIMIT = 1_000_000;
export const QUOTE_TTL_MS = 15 * 60 * 1000;
export const DEMO_DESCRIPTION = "Organic cotton T-shirts";
export const DEMO_AMOUNT = 4200;
export const SHIPPING_BILL = "8492014";
export const SELF_DECLARATION = "SELF_DECL_10L";
export const MERCHANT = "Tiruppur Knits Pvt Ltd";
export const BUYER = "Acme Corp US";

export const scenarios = {
  split: { title: "1 wire → 3 split invoices", detail: "$35 deducted in SWIFT fees", day: 34, feeUsd: 35 },
  caution: { title: "Day 260 / 270", detail: "10 days to the sandbox RBI caution alert", day: 260, feeUsd: 35 },
  purpose: { title: "Wrong purpose code", detail: "Buyer entered P1301 instead of P0102", day: 48, feeUsd: 0 },
} as const;

export type Scenario = keyof typeof scenarios;
export type Stage = 1 | 2 | 3;
export type Country = "US" | "GB" | "DE" | "AE";
export type Draft = { description: string; usd: string; country: Country; shippingReference: string };
export type Payment = { paymentMethod?: "card" | "apple" | "local"; payerName?: string };
export type Pricing = {
  country?: Country;
  dutyRate?: number | null;
  dutyUsd?: number | null;
  landedUsd?: number | null;
};
export type Classification = {
  kind: "HS" | "SAC";
  code: string;
  purpose: string;
  confidence: number;
  tariff: string;
  source: "live" | "fallback";
  provider?: "openai" | "groq";
};
export type Quote = Pricing & Payment & {
  shippingReference?: string;
  dpdp_consent_id?: string;
  dpdp_audit_events?: string[];
  pii_redaction_verified?: boolean;
  quote_id: string;
  buyer_token?: string;
  description: string;
  usd: number;
  rate: number;
  inr: number;
  expiresAt: number;
  classification: Classification;
  paidAt: number | null;
};
export type BuyerQuote = Pricing & Payment & Pick<Quote, "description" | "usd" | "rate" | "inr" | "expiresAt" | "paidAt"> & {
  reference: string;
  dpdp_consent_id?: string;
  dpdp_audit_events?: string[];
};
export type Maker = {
  shipping_bill_no: string;
  fee_writeoff_approved: boolean;
  verified_digits_readback: true;
  source: "stage" | "bolna";
  executionId?: string | null;
  confirmedAt: string;
};
export type Checker = { approvedAt: string; writeoffInr: number; source?: "whatsapp" | "stage"; recipient?: string };

const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const inrFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export const usd = (value: number) => usdFormat.format(value);
export const inr = (value: number) => inrFormat.format(value);
export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function convertedAmount(amount: number, rate = FX_RATE) {
  return roundMoney(amount * rate);
}

export function parseUsd(input: string) {
  const clean = input.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(clean)) return null;
  const amount = Number(clean.replaceAll(",", ""));
  return Number.isSafeInteger(Math.round(amount * 100)) && amount > 0 ? amount : null;
}

export function watchdog(day: number) {
  return { daysRemaining: Math.max(0, 270 - day), level: day >= 260 ? "urgent" : day >= 240 ? "escalated" : "normal" } as const;
}
