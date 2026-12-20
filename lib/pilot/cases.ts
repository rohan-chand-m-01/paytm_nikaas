import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { DECLARATION_LIMIT, PA_CB_LIMIT } from "../nikaas";
import { screenExport } from "../guardrails";
import type { Member } from "./auth";
import { pilotDatabase, type Query } from "./db";

const date = z.iso.date();
const text = (max: number) => z.string().trim().min(1).max(max);
const money = z.coerce.number().min(0).max(100_000_000).refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 0.00001);
const positive = money.refine((n) => n > 0);
const purpose = z.string().trim().regex(/^P\d{4}$/);
export const identifier = z.uuid();
export const documentKind = z.enum(["invoice", "remittance", "shipping", "other"]);
export const intakeInput = z.object({
  exporter: text(120),
  buyer: text(120),
  corridor: z.enum(["US", "UAE"]),
  description: text(240),
  invoiceRef: text(80),
  invoiceUsd: positive,
  dueOn: date,
  consent: z.literal("on"),
});
const evidenceAnchor = z.object({ documentId: identifier, page: z.coerce.number().int().min(1).max(50) });
export const reviewInput = z.object({
  rate: z.coerce.number().min(1).max(1000),
  fxReference: text(160),
  receivedUsd: positive,
  feeUsd: money,
  remittanceRef: text(100),
  anchor: evidenceAnchor,
  shippingBill: z.string().trim().regex(/^\d{7}$/).or(z.literal("SELF_DECL_10L")),
  declaredPurpose: purpose,
  observedPurpose: purpose,
  screening: z.enum(["clear", "hold"]),
  screeningRef: text(160),
  explanation: z.string().trim().max(600),
});
export const decisionInput = z.object({ outcome: z.enum(["approve", "rework"]), note: text(600) });
export const bankInput = z.object({ outcome: z.enum(["submitted", "accepted", "rework"]), reference: text(120), note: text(600) });
type Intake = z.infer<typeof intakeInput>;
type Review = z.infer<typeof reviewInput> & { route: "pa-cb" | "direct-wire"; invoiceInr: number; varianceUsd: number };
type Decision = z.infer<typeof decisionInput> & { member: string; at: string };
type Bank = z.infer<typeof bankInput> & { member: string; at: string };
export type Cases = {
  id: string;
  tenant: string;
  created_by: string;
  state: "draft" | "review" | "approved" | "submitted" | "accepted" | "rework";
  intake: Intake;
  review: Review | null;
  decision: Decision | null;
  bank: Bank | null;
  created_at: Date;
};
export type SourcePage = { page: number; text: string; method?: "ocr" };
export type DocumentSummary = {
  id: string; kind: z.infer<typeof documentKind>; name: string; digest: string; pages: SourcePage[];
};
type Event = { kind: string; data: Record<string, unknown>; occurred_at: Date; actor_label: string | null };
const caseColumns = "id, tenant, created_by, state, intake, review, decision, bank, created_at";

export class PilotError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}

export function sha256(data: Uint8Array | string) {
  return createHash("sha256").update(data).digest("hex");
}

async function ownedCase(db: Query, member: Member, id: string, lock = false) {
  if (!identifier.safeParse(id).success) throw new PilotError("Case unavailable.", 404);
  const [entry] = await db.rows<Cases>(
    `select ${caseColumns} from nikaas.cases where id=$1 and tenant=$2 ${lock ? "for update" : ""}`,
    [id, member.tenant],
  );
  if (!entry) throw new PilotError("Case unavailable.", 404);
  return entry;
}

async function record(tx: Query, id: string, actor: Member, kind: string, data: object) {
  await tx.rows("insert into nikaas.events(case_id, actor, kind, data) values ($1,$2,$3,$4::text::jsonb)",
    [id, actor.id, kind, JSON.stringify(data)]);
}

export async function listCases(member: Member) {
  return (await pilotDatabase()).rows<Cases>(
    `select ${caseColumns} from nikaas.cases where tenant=$1 order by created_at desc, id desc limit 100`, [member.tenant]);
}

export async function caseDetails(member: Member, id: string) {
  const db = await pilotDatabase();
  const entry = await ownedCase(db, member, id);
  const [documents, events, voices] = await Promise.all([
    db.rows<DocumentSummary>("select id,kind,name,digest,pages from nikaas.documents where case_id=$1 order by created_at,id", [id]),
    db.rows<Event>(`select e.kind,e.data,e.occurred_at,m.label as actor_label from nikaas.events e left join nikaas.members m on m.id=e.actor
      where e.case_id=$1 order by e.id`, [id]),
    db.rows<{ confirmation: Record<string, unknown> | null }>(`select v.confirmation from nikaas.voice_requests v
      where v.review_event=(select id from nikaas.events where case_id=$1 and kind='review_submitted' order by id desc limit 1)`, [id]),
  ]);
  return { entry, documents, events, voiceConfirmation: voices[0]?.confirmation ?? null };
}

export async function createCase(member: Member, intake: Intake) {
  if (member.role !== "exporter") throw new PilotError("Exporter access required.", 403);
  const id = randomUUID();
  await (await pilotDatabase()).transaction(async (tx) => {
    await tx.rows("insert into nikaas.cases(id,tenant,created_by,intake) values ($1,$2,$3,$4::text::jsonb)",
      [id, member.tenant, member.id, JSON.stringify(intake)]);
    await record(tx, id, member, "case_created", { consent: "pilot-case-processing-v1" });
  });
  return id;
}

function requireEditable(entry: Cases, member: Member) {
  if (member.role !== "exporter" || entry.created_by !== member.id) throw new PilotError("Case owner access required.", 403);
  if (entry.state !== "draft" && entry.state !== "rework") throw new PilotError("This case is locked for review.", 409);
}

export async function checkUpload(member: Member, id: string) {
  const entry = await ownedCase(await pilotDatabase(), member, id);
  requireEditable(entry, member);
}

export async function attachDocument(member: Member, id: string, kind: DocumentSummary["kind"], name: string, bytes: Uint8Array, pages: SourcePage[]) {
  const digest = sha256(bytes);
  return (await pilotDatabase()).transaction(async (tx) => {
    requireEditable(await ownedCase(tx, member, id, true), member);
    const [{ total }] = await tx.rows<{ total: number }>(
      "select count(*)::int as total from nikaas.documents where case_id=$1", [id],
    );
    const [prior] = await tx.rows<{ id: string }>(
      "select id from nikaas.documents where case_id=$1 and kind=$2 and digest=$3", [id, kind, digest],
    );
    if (prior) return prior.id;
    if (total >= 12) throw new PilotError("This case already has 12 evidence files.");
    const documentId = randomUUID();
    await tx.rows(`insert into nikaas.documents(id,case_id,kind,name,digest,source,pages)
      values ($1,$2,$3,$4,$5,$6,$7::text::jsonb)`, [documentId, id, kind, name, digest, Buffer.from(bytes), JSON.stringify(pages)]);
    const ocrPages = pages.filter((page) => page.method === "ocr").map((page) => page.page);
    await record(tx, id, member, "evidence_attached", { documentId, kind, digest, ocrPages });
    return documentId;
  });
}

export async function documentSource(member: Member, id: string, documentId: string) {
  const db = await pilotDatabase();
  await ownedCase(db, member, id);
  if (!identifier.safeParse(documentId).success) throw new PilotError("Evidence unavailable.", 404);
  const [document] = await db.rows<{ name: string; source: Uint8Array }>(
    "select name,source from nikaas.documents where case_id=$1 and id=$2", [id, documentId],
  );
  if (!document) throw new PilotError("Evidence unavailable.", 404);
  return document;
}

export async function submitReview(member: Member, id: string, review: z.infer<typeof reviewInput>) {
  await (await pilotDatabase()).transaction(async (tx) => {
    const entry = await ownedCase(tx, member, id, true);
    requireEditable(entry, member);
    const evidence = await tx.rows<{ id: string; kind: string; page_count: number }>(
      "select id,kind,jsonb_array_length(pages) as page_count from nikaas.documents where case_id=$1", [id]);
    if (!evidence.some((doc) => doc.kind === "invoice")) throw new PilotError("Upload an invoice before submitting.");
    if (!evidence.some((doc) => doc.kind === "remittance" && doc.id === review.anchor.documentId && doc.page_count >= review.anchor.page)) {
      throw new PilotError("Choose a valid source page from an attached remittance PDF.");
    }
    const rule = screenExport(entry.intake.description, entry.intake.invoiceUsd, review.rate);
    if (rule.restricted || review.screening !== "clear") throw new PilotError("Compliance hold. Resolve the screening result before submitting.");
    if (review.shippingBill === "SELF_DECL_10L" && rule.inr > DECLARATION_LIMIT) throw new PilotError("The invoice exceeds the declaration threshold.");
    if (review.shippingBill !== "SELF_DECL_10L" && !evidence.some((doc) => doc.kind === "shipping")) {
      throw new PilotError("Upload the shipping bill before submitting.");
    }
    const varianceCents = Math.round(entry.intake.invoiceUsd * 100) - Math.round(review.receivedUsd * 100) - Math.round(review.feeUsd * 100);
    if ((varianceCents !== 0 || review.declaredPurpose !== review.observedPurpose || review.feeUsd > 0) && !review.explanation) {
      throw new PilotError("Explain the bank fee, amount variance or purpose code mismatch.");
    }
    const reviewed = { ...review, invoiceInr: rule.inr, varianceUsd: varianceCents / 100, route: rule.inr > PA_CB_LIMIT ? "direct-wire" : "pa-cb" };
    await tx.rows("update nikaas.cases set state='review', review=$2::text::jsonb, decision=null, bank=null where id=$1", [id, JSON.stringify(reviewed)]);
    await record(tx, id, member, "review_submitted", reviewed);
  });
}

export async function requireVoiceReady(tx: Query, id: string) {
  const [pending] = await tx.rows<{ pending: boolean }>(`select exists (
    select 1 from nikaas.voice_requests v where v.confirmation is null and v.expires_at>now()
    and v.review_event=(select id from nikaas.events where case_id=$1 and kind='review_submitted' order by id desc limit 1)
  ) as pending`, [id]);
  if (pending?.pending) throw new PilotError("Wait for the confirmed Bolna read-back or for the call request to expire.", 409);
}

export async function decideReview(member: Member, id: string, input: z.infer<typeof decisionInput>) {
  if (member.role !== "checker") throw new PilotError("Checker access required.", 403);
  await (await pilotDatabase()).transaction(async (tx) => {
    const entry = await ownedCase(tx, member, id, true);
    if (entry.state !== "review" || entry.created_by === member.id) throw new PilotError("Case is unavailable for checker review.", 409);
    if (input.outcome === "approve") await requireVoiceReady(tx, id);
    const decision = { ...input, member: member.id, at: new Date().toISOString() };
    const state = input.outcome === "approve" ? "approved" : "rework";
    await tx.rows("update nikaas.cases set state=$2,decision=$3::text::jsonb where id=$1", [id, state, JSON.stringify(decision)]);
    await record(tx, id, member, state === "approved" ? "checker_approved" : "checker_requested_rework", decision);
  });
}

export async function recordBankStatus(member: Member, id: string, input: z.infer<typeof bankInput>) {
  if (member.role !== "operations") throw new PilotError("Operations access required.", 403);
  await (await pilotDatabase()).transaction(async (tx) => {
    const entry = await ownedCase(tx, member, id, true);
    if (input.outcome === "submitted" ? entry.state !== "approved" : entry.state !== "submitted") {
      throw new PilotError("Bank status does not follow the current case state.", 409);
    }
    const bank = { ...input, member: member.id, at: new Date().toISOString() };
    await tx.rows("update nikaas.cases set state=$2,bank=$3::text::jsonb where id=$1", [id, input.outcome, JSON.stringify(bank)]);
    await record(tx, id, member, `bank_${input.outcome}_recorded`, bank);
  });
}
