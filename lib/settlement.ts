import { convertedAmount, DEMO_AMOUNT, DEMO_DESCRIPTION, FX_RATE, roundMoney, scenarios, SHIPPING_BILL, type Quote, type Scenario, watchdog } from "./nikaas";
import { countries, demoBuyer } from "./duty";
import { screenExport } from "./guardrails";

export function settlementDetails(scenario: Scenario | null, quote: Quote | null) {
  const sample = scenario ? scenarios[scenario] : null;
  const amount = quote?.usd ?? DEMO_AMOUNT;
  const rate = quote?.rate ?? FX_RATE;
  const description = quote?.description ?? DEMO_DESCRIPTION;
  const grossInr = convertedAmount(amount, rate);
  const feeUsd = sample?.feeUsd ?? 0;
  const feeInr = convertedAmount(feeUsd, rate);
  const writeoffInr = Math.min(1800, feeInr);
  const netUsd = roundMoney(amount - feeUsd);
  const expectedPurpose = quote?.classification.purpose ?? "P0102";
  const country = quote?.country ?? "US";
  const allocations = scenario === "split"
    ? (() => {
      const first = roundMoney(amount * 2000 / DEMO_AMOUNT);
      const second = roundMoney(amount * 1400 / DEMO_AMOUNT);
      return [
        { invoice: "INV-2041", usd: first },
        { invoice: "INV-2042", usd: second },
        { invoice: "INV-2043", usd: roundMoney(amount - first - second) },
      ];
    })()
    : [{ invoice: "INV-2041", usd: amount }];
  return {
    country, countryName: countries[country], buyer: quote?.payerName ?? demoBuyer(country), allocations,
    kind: quote?.classification.kind ?? "HS" as const,
    shippingReference: quote?.shippingReference ?? (scenario ? SHIPPING_BILL : ""),
    dpdpConsentId: quote?.dpdp_consent_id ?? null,
    dutyUsd: quote?.dutyUsd ?? null, landedUsd: quote?.landedUsd ?? null,
    description, amount, rate, grossInr, feeUsd, feeInr, writeoffInr, netUsd,
    netInr: roundMoney(grossInr - feeInr),
    separatelyRecordedFeeInr: roundMoney(feeInr - writeoffInr),
    expectedPurpose, observedPurpose: scenario === "purpose" ? "P1301" : expectedPurpose,
    caseAge: sample?.day ?? 0, ...watchdog(sample?.day ?? 0),
    declarationEligible: screenExport(description, amount, rate).selfDeclaration,
  };
}

export type SettlementDetails = ReturnType<typeof settlementDetails>;
