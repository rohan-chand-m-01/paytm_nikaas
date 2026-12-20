import { SELF_DECLARATION, type Maker } from "@/lib/nikaas";
import { matchesSecret, mutateSession, validCaseId } from "@/lib/voice-session";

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
  const args = body.arguments ?? body;
  const bill = args.shipping_bill_no;
  const liveCredential = matchesSecret(request.headers.get("x-bolna-secret"), process.env.BOLNA_WEBHOOK_SECRET);
  const fee = toolBoolean(args.fee_writeoff_approved, liveCredential);
  const verified = toolBoolean(args.verified_digits_readback, liveCredential);
  if ((body.name !== undefined && body.name !== "submit_edpms_closure") || typeof bill !== "string"
    || !(/^\d{7}$/.test(bill) || bill === SELF_DECLARATION) || fee === null || verified !== true) {
    return Response.json({ error: "A seven-digit bill or quarterly declaration, a fee response and confirmed read-back are required." }, { status: 422 });
  }
  let status = 201;
  let error = "";
  let result: { maker: Maker | null; replayed: boolean } = { maker: null, replayed: false };
  const session = await mutateSession(caseId, (current) => {
    const live = matchesSecret(request.headers.get("x-bolna-secret"), process.env.BOLNA_WEBHOOK_SECRET)
      && key === current.liveKey;
    const stage = matchesSecret(request.headers.get("x-stage-token"), current.token);
    if (!live && !stage) { status = 401; error = "Unauthorized webhook."; return; }
    const fingerprint = JSON.stringify([bill, fee, verified, live]);
    if (current.accepted) {
      if (key !== current.accepted.key || fingerprint !== current.accepted.fingerprint) {
        status = 409; error = "This case already has a different maker submission."; return;
      }
      result = { maker: current.maker, replayed: true };
      return;
    }
    if (bill === SELF_DECLARATION && !current.details.declarationEligible) { status = 422; error = "Quarterly self-declaration is limited to bills up to ₹10 lakh."; return; }
    if (current.details.feeUsd > 0 && !fee) { status = 422; error = "The SWIFT deduction needs explicit merchant consent."; return; }
    const maker: Maker = {
      shipping_bill_no: bill,
      fee_writeoff_approved: fee,
      verified_digits_readback: true,
      source: live ? "bolna" : "stage",
      confirmedAt: new Date().toISOString(),
    };
    current.maker = maker;
    current.accepted = { key, fingerprint };
    result = { maker, replayed: false };
  });
  if (!session) return Response.json({ error: "The settlement case is unavailable." }, { status: 404 });
  if (error) return Response.json({ error }, { status });
  return Response.json(result, { status: result.replayed ? 200 : 201 });
}
