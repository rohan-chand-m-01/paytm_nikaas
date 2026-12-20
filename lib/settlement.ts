import { convertedAmount, DEMO_AMOUNT, DEMO_DESCRIPTION, FX_RATE, roundMoney, scenarios, type Quote, type Scenario, watchdog } from "./nikaas";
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
  return {
    description, amount, rate, grossInr, feeUsd, feeInr, writeoffInr, netUsd,
    netInr: roundMoney(grossInr - feeInr),
    separatelyRecordedFeeInr: roundMoney(feeInr - writeoffInr),
    expectedPurpose, observedPurpose: scenario === "purpose" ? "P0802" : expectedPurpose,
    caseAge: sample?.day ?? 0, ...watchdog(sample?.day ?? 0),
    declarationEligible: screenExport(description, amount, rate).selfDeclaration,
  };
}

export type SettlementDetails = ReturnType<typeof settlementDetails>;
