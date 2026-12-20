export const FX_RATE = 83.5;
export const PA_CB_LIMIT = 2_500_000;
export const DECLARATION_LIMIT = 1_000_000;
export const QUOTE_TTL_MS = 15 * 60 * 1000;
export const DEMO_DESCRIPTION = "Organic cotton T-shirts";
export const DEMO_AMOUNT = 4200;
export const SHIPPING_BILL = "8492014";
export const SELF_DECLARATION = "SELF_DECL_10L";
export const MERCHANT = "Tiruppur Textile Co.";
export const BUYER = "Acme Corp US";

export const scenarios = {
  split: { title: "Split Invoices + $35 SWIFT Fee", detail: "Match one receipt to two export invoices", day: 34, feeUsd: 35 },
  caution: { title: "Day 260 / 10 Days to RBI Caution List", detail: "Prioritize an open export entry", day: 260, feeUsd: 35 },
  purpose: { title: "Wrong Purpose Code", detail: "Review the bank’s purpose code against the invoice", day: 48, feeUsd: 0 },
} as const;

export type Scenario = keyof typeof scenarios;
export type Stage = 1 | 2 | 3;
export type Draft = { description: string; usd: string };
export type Classification = {
  kind: "HS" | "SAC";
  code: string;
  purpose: string;
  confidence: number;
  tariff: string;
  source: "live" | "fallback";
  provider?: "openai" | "groq";
};
export type Quote = {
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
export type BuyerQuote = Pick<Quote, "description" | "usd" | "rate" | "inr" | "expiresAt" | "paidAt"> & {
  reference: string;
};
export type Maker = {
  shipping_bill_no: string;
  fee_writeoff_approved: boolean;
  verified_digits_readback: true;
  source: "stage" | "bolna";
  confirmedAt: string;
};
export type Checker = { approvedAt: string; writeoffInr: number };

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
