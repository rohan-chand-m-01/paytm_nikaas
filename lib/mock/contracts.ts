import { z } from "zod";

const money = z.number().nonnegative().max(100_000_000).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001);
const positive = money.refine((value) => value > 0);
const fx = z.number().min(1).max(1000);
const purpose = z.string().regex(/^P\d{4}$/);
export const chaosSchema = z.enum(["none", "partial", "swift", "partial-swift"]);
export type Chaos = z.infer<typeof chaosSchema>;

export const settlementSchema = z.strictObject({
  mock: z.literal(true), event: z.literal("TXN_SUCCESS"), orderId: z.uuid(),
  installment: z.number().int().min(1).max(2),
  txnAmountUSD: positive, fxRateINR: fx, settledAmountINR: money,
  swiftFeeDeductedUSD: z.union([z.literal(0), z.number().int().min(15).max(35)]),
  utrNumber: z.string().regex(/^MOCKPP\d{16}$/),
});
export type Settlement = z.infer<typeof settlementSchema>;

export const closurePackSchema = z.object({
  version: z.literal(1), case_id: z.uuid(),
  intake: z.object({ invoiceRef: z.string().min(1), invoiceUsd: positive }),
  review: z.object({
    rate: fx, receivedUsd: positive, feeUsd: money, remittanceRef: z.string().min(1),
    declaredPurpose: purpose, observedPurpose: purpose,
    shippingBill: z.string().regex(/^\d{7}$|^SELF_DECL_10L$/),
    anchor: z.object({ documentId: z.uuid(), page: z.number().int().min(1) }),
  }),
  checker_decision: z.object({ outcome: z.literal("approve"), at: z.iso.datetime() }),
  documents: z.array(z.object({
    id: z.uuid(), kind: z.enum(["invoice", "shipping", "remittance", "other"]),
    name: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })).max(12),
}).passthrough();
export type ClosurePack = z.infer<typeof closurePackSchema>;

export const acknowledgementSchema = z.strictObject({
  mock: z.literal(true), event: z.literal("EDPMS_ACK"),
  caseId: z.uuid(), packDigest: z.string().regex(/^[a-f0-9]{64}$/),
  irmNumber: z.string().regex(/^\d{16}$/), adBankCode: z.literal("MOCK"),
  adBankIfsc: z.literal("MOCK0000001"), purposeCode: purpose, realizedInr: money,
  edpmsStatus: z.enum(["CLOSED", "EXCEPTION_FLAGGED"]),
  exceptionReasons: z.array(z.string()),
});
export type Acknowledgement = z.infer<typeof acknowledgementSchema>;

export interface PpslAdapter {
  settlement(order: MockOrder, installment: number): Settlement;
}

export interface AdBankAdapter {
  acknowledge(pack: ClosurePack, packDigest: string, settlements: Settlement[] | null): Acknowledgement;
}

export type MockOrder = {
  id: string;
  case_id: string;
  invoice_cents: number;
  fx_rate: number;
  fee_usd: number;
  chaos: Chaos;
};
