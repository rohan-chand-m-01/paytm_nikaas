import { randomInt, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { screenExport } from "../guardrails";
import { FX_RATE } from "../nikaas";
import type { Member } from "../pilot/auth";
import { caseDetails, PilotError, sha256, type Cases } from "../pilot/cases";
import { pilotDatabase, type Query } from "../pilot/db";
import { closureRecord } from "../pilot/pack";
import { installmentCount, mockAdBank, mockEnabled, mockPpsl, signMockPayload, verifyMockPayload } from "./adapters";
import { acknowledgementSchema, closurePackSchema, settlementSchema, type Acknowledgement, type Chaos, type MockOrder, type Settlement } from "./contracts";

function requireMock() {
  if (!mockEnabled()) throw new PilotError("Mock integrations are disabled.", 404);
}

async function log(tx: Query, id: string, actor: string | null, kind: string, payload: object) {
  await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,$3,$4::text::jsonb)",
    [id, actor, kind, JSON.stringify(payload)]);
}

async function settlementsFor(db: Query, orderId: string) {
  const rows = await db.rows<{ payload: Settlement }>(
    "select payload from nikaas.mock_ppsl_settlements where order_id=$1 order by installment", [orderId]);
  return rows.map(({ payload }) => payload);
}

export async function createMockOrder(member: Member, caseId: string, chaos: Chaos) {
  requireMock();
  if (member.role !== "exporter") throw new PilotError("Exporter access required.", 403);
  return (await pilotDatabase()).transaction(async (tx) => {
    const [entry] = await tx.rows<Pick<Cases, "intake" | "state">>(
      "select intake,state from nikaas.cases where id=$1 and tenant=$2 and created_by=$3 for update",
      [caseId, member.tenant, member.id]);
    if (!entry) throw new PilotError("Case unavailable.", 404);
    const [prior] = await tx.rows<MockOrder>("select * from nikaas.mock_ppsl_orders where case_id=$1", [caseId]);
    if (prior) {
      if (prior.chaos !== chaos) throw new PilotError("The existing checkout keeps its original chaos setting.", 409);
      return prior;
    }
    if (entry.state !== "draft") throw new PilotError("Create checkout before the case is submitted for review.", 409);
    const rules = screenExport(`${entry.intake.description} ${entry.intake.buyer}`, entry.intake.invoiceUsd, FX_RATE);
    if (rules.route !== "pa-cb") throw new PilotError("This case is ineligible for the mock PA-CB checkout.", 422);
    const amount = Math.round(entry.intake.invoiceUsd * 100);
    const fee = chaos.includes("swift") ? randomInt(15, 36) : 0;
    const finalInstallment = chaos.startsWith("partial") ? amount - Math.floor(amount * 3 / 5) : amount;
    if ((chaos.startsWith("partial") && amount < 2) || finalInstallment <= fee * 100) {
      throw new PilotError("The invoice amount is too small for the selected chaos setting.");
    }
    const [order] = await tx.rows<MockOrder>(`
      insert into nikaas.mock_ppsl_orders(id,case_id,invoice_cents,fx_rate,fee_usd,chaos)
      values($1,$2,$3,$4,$5,$6) returning *
    `, [randomUUID(), caseId, amount, FX_RATE, fee, chaos]);
    await log(tx, caseId, member.id, "mock_ppsl_checkout_created", { orderId: order.id, chaos });
    return order;
  });
}

export async function mockCheckout(id: string) {
  requireMock();
  const db = await pilotDatabase();
  const [order] = await db.rows<MockOrder>("select * from nikaas.mock_ppsl_orders where id=$1", [id]);
  if (!order) throw new PilotError("Checkout unavailable.", 404);
  const settlements = await settlementsFor(db, id);
  const next = settlements.length + 1 <= installmentCount(order) ? mockPpsl.settlement(order, settlements.length + 1) : null;
  return { order, settlements, next };
}

export async function acceptMockSettlement(body: string, signature: string | null) {
  requireMock();
  if (!verifyMockPayload("ppsl", body, signature)) throw new PilotError("Invalid mock webhook signature.", 401);
  const event = settlementSchema.parse(JSON.parse(body));
  return (await pilotDatabase()).transaction(async (tx) => {
    const [order] = await tx.rows<MockOrder>("select * from nikaas.mock_ppsl_orders where id=$1 for update", [event.orderId]);
    if (!order) throw new PilotError("Checkout unavailable.", 404);
    if (!isDeepStrictEqual(event, mockPpsl.settlement(order, event.installment))) {
      throw new PilotError("The webhook does not match the locked order.", 422);
    }
    const previous = await settlementsFor(tx, order.id);
    if (previous.some((payment) => payment.installment === event.installment)) return { settlement: event, replayed: true };
    if (event.installment !== previous.length + 1) throw new PilotError("Previous installment is still outstanding.", 409);
    const [entry] = await tx.rows<Pick<Cases, "state">>("select state from nikaas.cases where id=$1 for update", [order.case_id]);
    if (entry?.state !== "draft" && entry?.state !== "rework") throw new PilotError("This case is locked for review.", 409);
    await tx.rows("insert into nikaas.mock_ppsl_settlements values($1,$2,$3::text::jsonb)",
      [order.id, event.installment, JSON.stringify(event)]);
    await log(tx, order.case_id, null, "mock_ppsl_inca_settled", event);
    return { settlement: event, replayed: false };
  });
}

export async function simulateCheckout(orderId: string, installment: number) {
  const { order } = await mockCheckout(orderId);
  const body = JSON.stringify(mockPpsl.settlement(order, installment));
  const signature = signMockPayload("ppsl", body);
  return { ...await acceptMockSettlement(body, signature), webhook: { body, signature } };
}

export async function submitMockPack(member: Member, caseId: string, supplied?: unknown) {
  requireMock();
  if (member.role !== "operations") throw new PilotError("Operations access required.", 403);
  const record = closureRecord(await caseDetails(member, caseId));
  if (supplied !== undefined && !isDeepStrictEqual(supplied, record)) {
    throw new PilotError("Submit the current approved closure pack JSON for this case.", 422);
  }
  const pack = closurePackSchema.parse(record);
  const packDigest = sha256(JSON.stringify(record, null, 2));
  const acknowledgement = await (await pilotDatabase()).transaction(async (tx) => {
    const [entry] = await tx.rows<Pick<Cases, "decision" | "state">>(
      "select decision,state from nikaas.cases where id=$1 and tenant=$2 for update", [caseId, member.tenant]);
    if (!entry || !["approved", "submitted", "accepted"].includes(entry.state)
      || !isDeepStrictEqual(entry.decision, record.checker_decision)) {
      throw new PilotError("The approved closure pack changed. Reload the case.", 409);
    }
    const [prior] = await tx.rows<{ acknowledgement: Acknowledgement }>(
      "select acknowledgement from nikaas.mock_ad_bank_receipts where case_id=$1 and pack_digest=$2", [caseId, packDigest]);
    if (prior) return prior.acknowledgement;
    const [order] = await tx.rows<MockOrder>("select * from nikaas.mock_ppsl_orders where case_id=$1", [caseId]);
    const ack = mockAdBank.acknowledge(pack, packDigest, order ? await settlementsFor(tx, order.id) : null);
    await tx.rows("insert into nikaas.mock_ad_bank_receipts(case_id,pack_digest,acknowledgement) values($1,$2,$3::text::jsonb)",
      [caseId, packDigest, JSON.stringify(ack)]);
    await log(tx, caseId, member.id, "mock_ad_bank_acknowledged", ack);
    return ack;
  });
  const body = JSON.stringify(acknowledgement);
  const signature = signMockPayload("ad-bank", body);
  await acceptMockBankWebhook(body, signature);
  return { acknowledgement, webhook: { body, signature } };
}

export async function acceptMockBankWebhook(body: string, signature: string | null) {
  requireMock();
  if (!verifyMockPayload("ad-bank", body, signature)) throw new PilotError("Invalid mock webhook signature.", 401);
  const ack = acknowledgementSchema.parse(JSON.parse(body));
  return (await pilotDatabase()).transaction(async (tx) => {
    const [prior] = await tx.rows<{ acknowledgement: Acknowledgement; webhook_received: boolean }>(
      "select acknowledgement,webhook_received from nikaas.mock_ad_bank_receipts where case_id=$1 and pack_digest=$2 for update",
      [ack.caseId, ack.packDigest]);
    if (!prior) throw new PilotError("Mock bank acknowledgement unavailable.", 404);
    if (!isDeepStrictEqual(ack, prior.acknowledgement)) throw new PilotError("Acknowledgement does not match the mock receipt.", 422);
    if (prior.webhook_received) return { acknowledgement: ack, replayed: true };
    await tx.rows("update nikaas.mock_ad_bank_receipts set webhook_received=true where case_id=$1 and pack_digest=$2",
      [ack.caseId, ack.packDigest]);
    await log(tx, ack.caseId, null, "mock_ad_bank_webhook_received", ack);
    return { acknowledgement: ack, replayed: false };
  });
}

export async function mockCaseActivity(member: Member, caseId: string) {
  requireMock();
  const db = await pilotDatabase();
  const [entry] = await db.rows<{ id: string }>("select id from nikaas.cases where id=$1 and tenant=$2", [caseId, member.tenant]);
  if (!entry) throw new PilotError("Case unavailable.", 404);
  const [order] = await db.rows<MockOrder>("select * from nikaas.mock_ppsl_orders where case_id=$1", [caseId]);
  const receipts = await db.rows<{ acknowledgement: Acknowledgement }>(
    "select acknowledgement from nikaas.mock_ad_bank_receipts where case_id=$1 order by pack_digest", [caseId]);
  return { order, settlements: order ? await settlementsFor(db, order.id) : [], receipts: receipts.map(({ acknowledgement }) => acknowledgement) };
}
