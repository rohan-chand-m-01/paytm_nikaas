import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { PilotError } from "../pilot/cases";
import type { AdBankAdapter, MockOrder, PpslAdapter } from "./contracts";

type Rail = "ppsl" | "ad-bank";
export function mockEnabled() {
  return process.env.MOCK_MODE === "true" && (process.env.MOCK_WEBHOOK_SECRET?.length ?? 0) >= 32;
}

function webhookSecret() {
  if (!mockEnabled()) throw new PilotError("Mock integrations are disabled.", 404);
  return process.env.MOCK_WEBHOOK_SECRET!;
}

function mac(rail: Rail, body: string) {
  return createHmac("sha256", webhookSecret()).update(rail).update("\n").update(body).digest();
}

export function signMockPayload(rail: Rail, body: string) {
  return "sha256=" + mac(rail, body).toString("hex");
}

export function verifyMockPayload(rail: Rail, body: string, signature: string | null) {
  if (!signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(mac(rail, body), Buffer.from(signature.slice(7), "hex"));
}

function reference(input: string) {
  const hash = createHash("sha256").update(input).digest("hex").slice(0, 20);
  return (BigInt("0x" + hash) % 10n ** 16n).toString().padStart(16, "0");
}

export function installmentCount(order: MockOrder) {
  return order.chaos.startsWith("partial") ? 2 : 1;
}

export const mockPpsl: PpslAdapter = {
  settlement(order, installment) {
    const count = installmentCount(order);
    if (installment < 1 || installment > count || !Number.isInteger(installment)) {
      throw new PilotError("Invalid checkout installment.", 422);
    }
    const first = count === 2 ? Math.floor(order.invoice_cents * 3 / 5) : order.invoice_cents;
    const gross = installment === 1 ? first : order.invoice_cents - first;
    const fee = installment === count ? order.fee_usd : 0;
    return {
      mock: true, event: "TXN_SUCCESS", orderId: order.id, installment,
      txnAmountUSD: gross / 100, fxRateINR: order.fx_rate,
      settledAmountINR: Math.round((gross - fee * 100) * order.fx_rate) / 100,
      swiftFeeDeductedUSD: fee, utrNumber: "MOCKPP" + reference(order.id + ":" + installment),
    };
  },
};

const cents = (value: number) => Math.round(value * 100);

export const mockAdBank: AdBankAdapter = {
  acknowledge(pack, packDigest, settlements) {
    const { review, intake, documents } = pack;
    const reasons: string[] = [];
    if (cents(intake.invoiceUsd) !== cents(review.receivedUsd) + cents(review.feeUsd)) reasons.push("Invoice has an open balance or excess realization.");
    if (review.declaredPurpose !== review.observedPurpose) reasons.push("Remittance purpose code differs from the declared purpose.");
    if (!documents.some((doc) => doc.kind === "invoice")) reasons.push("Commercial invoice evidence is missing.");
    if (review.shippingBill === "SELF_DECL_10L" || !documents.some((doc) => doc.kind === "shipping")) reasons.push("Shipping bill evidence is missing.");
    if (!documents.some((doc) => doc.kind === "remittance" && doc.id === review.anchor.documentId)) reasons.push("Remittance advice evidence is missing.");

    let realizedInr = Math.round(cents(review.receivedUsd) * review.rate) / 100;
    if (settlements) {
      const gross = settlements.reduce((total, event) => total + cents(event.txnAmountUSD), 0);
      const fees = settlements.reduce((total, event) => total + cents(event.swiftFeeDeductedUSD), 0);
      realizedInr = settlements.reduce((total, event) => total + cents(event.settledAmountINR), 0) / 100;
      if (gross !== cents(intake.invoiceUsd) || gross - fees !== cents(review.receivedUsd)
        || fees !== cents(review.feeUsd) || settlements.some((event) => event.fxRateINR !== review.rate)
        || !settlements.some((event) => event.utrNumber === review.remittanceRef)) {
        reasons.push("Reviewed amounts or remittance reference differ from the mock InCA settlement.");
      }
    }
    return {
      mock: true, event: "EDPMS_ACK", caseId: pack.case_id, packDigest,
      irmNumber: reference("ad-bank:" + packDigest), adBankCode: "MOCK", adBankIfsc: "MOCK0000001",
      purposeCode: review.observedPurpose, realizedInr,
      edpmsStatus: reasons.length ? "EXCEPTION_FLAGGED" : "CLOSED", exceptionReasons: reasons,
    };
  },
};
