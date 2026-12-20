import { SELF_DECLARATION, type Maker } from "@/lib/nikaas";
import { findSession, matchesSecret, validCaseId } from "@/lib/voice-session";

function toolBoolean(value: unknown, live: boolean) {
  if (typeof value === "boolean") return value;
  if (live && typeof value === "string") {
    if (value.toLowerCase() === "true") return true;
    if (value.toLowerCase() === "false") return false;
  }
  return null;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (typeof body !== "object" || !body) return Response.json({ error: "A JSON body is required." }, { status: 400 });

  const query = new URL(request.url).searchParams;
  const caseId = body.case_id ?? query.get("case_id");
  const key = body.idempotency_key ?? query.get("idempotency_key");
  if (!validCaseId(caseId) || typeof key !== "string" || !/^[\w-]{8,128}$/.test(key)) {
    return Response.json({ error: "A valid case_id and idempotency_key are required." }, { status: 400 });
  }
  const session = findSession(caseId);
  if (!session) return Response.json({ error: "The settlement case is unavailable." }, { status: 404 });

  const live = matchesSecret(request.headers.get("x-bolna-secret"), process.env.BOLNA_WEBHOOK_SECRET)
    && key === session.liveKey;
  const stage = matchesSecret(request.headers.get("x-stage-token"), session.token);
  if (!live && !stage) return Response.json({ error: "Unauthorized webhook." }, { status: 401 });

  const args = body.arguments ?? body;
  const bill = args.shipping_bill_no;
  const fee = toolBoolean(args.fee_writeoff_approved, live);
  const verified = toolBoolean(args.verified_digits_readback, live);
  if ((body.name !== undefined && body.name !== "submit_edpms_closure") || typeof bill !== "string"
    || !(/^\d{7}$/.test(bill) || bill === SELF_DECLARATION) || fee === null || verified !== true) {
    return Response.json({ error: "A seven-digit bill or quarterly declaration, a fee response and confirmed read-back are required." }, { status: 422 });
  }
  const fingerprint = JSON.stringify([bill, fee, verified, live]);
  if (session.accepted) {
    if (key !== session.accepted.key || fingerprint !== session.accepted.fingerprint) {
      return Response.json({ error: "This case already has a different maker submission." }, { status: 409 });
    }
    return Response.json({ maker: session.maker, replayed: true });
  }
  if (bill === SELF_DECLARATION && !session.details.declarationEligible) {
    return Response.json({ error: "Quarterly self-declaration is limited to bills up to ₹10 lakh." }, { status: 422 });
  }
  if (session.details.feeUsd > 0 && !fee) {
    return Response.json({ error: "The SWIFT deduction needs explicit merchant consent." }, { status: 422 });
  }

  const maker: Maker = {
    shipping_bill_no: bill,
    fee_writeoff_approved: fee,
    verified_digits_readback: true,
    source: live ? "bolna" : "stage",
    confirmedAt: new Date().toISOString(),
  };
  session.maker = maker;
  session.accepted = { key, fingerprint };
  return Response.json({ maker, replayed: false }, { status: 201 });
}
