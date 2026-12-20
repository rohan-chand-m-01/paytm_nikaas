import { roundMoney, type Classification, type Country, type Payment } from "./nikaas";

export const countries = { US: "United States", GB: "United Kingdom", DE: "Germany", AE: "United Arab Emirates" } as const;
export const demoBuyer = (country: Country = "US") => `Acme Corp ${country}`;

// Illustrative sandbox percentages only. No estimate is safer than a guessed rate
// for codes outside the demo catalogue.
const sampleRates: Record<string, Record<Country, number>> = {
  "61091000": { US: 3.2, GB: 5, DE: 6, AE: 4 },
  "09012100": { US: 2, GB: 3, DE: 4, AE: 5 },
};

export function priceExport(item: Classification, country: Country, amount: number) {
  const rate = item.kind === "SAC" ? 0 : sampleRates[item.code]?.[country];
  if (rate === undefined || item.confidence < 0.8) {
    return { country, dutyRate: null, dutyUsd: null, landedUsd: null };
  }
  const dutyUsd = roundMoney(amount * rate / 100);
  return { country, dutyRate: rate, dutyUsd, landedUsd: roundMoney(amount + dutyUsd) };
}

export function paymentDetails(input: { paymentMethod?: unknown; payerName?: unknown }): Payment | null {
  const { paymentMethod, payerName } = input;
  if (paymentMethod === undefined && payerName === undefined) return {}; // Existing checkout links
  if (paymentMethod !== "card" && paymentMethod !== "apple" && paymentMethod !== "local") return null;
  if (typeof payerName !== "string" || !payerName.trim() || payerName.length > 80 || /[\x00-\x1f]/.test(payerName)) return null;
  return { paymentMethod, payerName: payerName.trim() };
}
