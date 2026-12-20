import { convertedAmount, DECLARATION_LIMIT, FX_RATE, PA_CB_LIMIT } from "./nikaas";

const restrictedItems = /\b(?:drones?|uavs?|unmanned (?:aerial|aircraft)(?: vehicles?)?|thermal (?:imaging )?cameras?|thermal imagers?|night vision|dual use|missile(?:s)?|nuclear materials?)\b/;
const sanctionsSignals = /\b(?:sanctioned (?:entity|buyer|party|destination)|north korea|dprk)\b/;

export function screenExport(description: string, amount: number, rate = FX_RATE) {
  const normalized = description.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const inr = convertedAmount(amount, rate);
  const restricted = restrictedItems.test(normalized) || sanctionsSignals.test(normalized);
  const overLimit = inr > PA_CB_LIMIT;
  const route = restricted ? "review" : overLimit ? "direct-wire" : "pa-cb";
  return { inr, restricted, overLimit, route, selfDeclaration: inr <= DECLARATION_LIMIT } as const;
}
