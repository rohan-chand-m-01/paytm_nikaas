import { randomUUID } from "node:crypto";
import type { Member } from "./auth";
import { PilotError, identifier, sha256, type Cases } from "./cases";
import { pilotDatabase, pilotEnabled, type Query } from "./db";
import { matchesSecret } from "../voice-session";

function settings() {
  const access = process.env.BOLNA_API_KEY;
  const agent = process.env.NIKAAS_PILOT_BOLNA_AGENT_ID;
  const secret = process.env.NIKAAS_PILOT_BOLNA_SECRET;
  if (!pilotEnabled() || !access || !agent || !secret) return null;
  return { access, agent, secret };
}

export async function pilotVoiceAvailable(member: Member) {
  if (!settings() || member.role !== "exporter") return false;
  const [row] = await (await pilotDatabase()).rows<{ voice_phone: string | null }>(
    "select voice_phone from nikaas.members where id=$1 and active", [member.id],
  );
  return Boolean(row?.voice_phone);
}

export async function latestReview(tx: Query, id: string) {
  const [revision] = await tx.rows<{ id: string }>(
    "select id::text from nikaas.events where case_id=$1 and kind='review_submitted' order by id desc limit 1", [id],
  );
  return revision?.id;
}

export async function requestPilotVoice(member: Member, id: string, language: string) {
  const config = settings();
  if (!config) throw new PilotError("Live voice is unavailable.", 503);
  if (member.role !== "exporter") throw new PilotError("Case owner access required.", 403);
  if (!["Hinglish", "English", "Tamil", "Kannada"].includes(language)) throw new PilotError("Choose a supported language.");
  const db = await pilotDatabase();
  const key = randomUUID();
  const digest = sha256(key);
  const input = await db.transaction(async (tx) => {
    const [entry] = await tx.rows<Pick<Cases, "state" | "created_by" | "review" | "intake">>(
      "select state,created_by,review,intake from nikaas.cases where tenant=$1 and id=$2 for update", [member.tenant, id],
    );
    if (entry?.state !== "review" || !entry.review || entry.created_by !== member.id) throw new PilotError("Case unavailable for read-back.", 409);
    if (entry.review.shippingBill === "SELF_DECL_10L") throw new PilotError("This voice call requires a shipping bill number.");
    await tx.rows("select pg_advisory_xact_lock(hashtextextended($1::text, 9143))", [member.id]);
    const [caller] = await tx.rows<{ voice_phone: string | null }>(
      "select voice_phone from nikaas.members where id=$1 and active", [member.id],
    );
    if (!caller?.voice_phone) throw new PilotError("No consented voice number is registered.");
    const [cooldown] = await tx.rows<{ digest: string }>(
      "select digest from nikaas.voice_requests where maker_id=$1 and created_at > now() - interval '1 minute' limit 1",
      [member.id],
    );
    if (cooldown) throw new PilotError("Wait one minute before starting another call.", 429);
    const revision = await latestReview(tx, id);
    if (!revision) throw new PilotError("No submitted review was found.", 409);
    const [whatsapp] = await tx.rows<{ digest: string }>("select digest from nikaas.whatsapp_requests where review_event=$1", [revision]);
    if (whatsapp) throw new PilotError("Request the read-back before sending the WhatsApp approval.", 409);
    const [request] = await tx.rows<{ digest: string }>(`
      insert into nikaas.voice_requests(digest,case_id,review_event,maker_id,expires_at)
        values ($1,$2,$3,$4,now() + interval '20 minutes')
        on conflict (review_event) do nothing returning digest
    `, [digest, id, revision, member.id]);
    if (!request) throw new PilotError("A call was already requested for this review.", 409);
    return { intake: entry.intake, review: entry.review, phone: caller.voice_phone };
  });

  let response: Response;
  try {
    response = await fetch("https://api.bolna.ai/call", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${config.access}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agent_id: config.agent, recipient_phone_number: input.phone,
        ...(process.env.BOLNA_FROM_PHONE && { from_phone_number: process.env.BOLNA_FROM_PHONE }),
        user_data: {
          case_id: id, idempotency_key: key, merchant_name: input.intake.exporter, buyer_name: input.intake.buyer,
          amount_usd: input.intake.invoiceUsd, swift_fee_usd: input.review.feeUsd, language,
          self_declaration_eligible: false, observed_purpose: input.review.observedPurpose,
          expected_purpose: input.review.declaredPurpose,
        },
      }),
    });
  } catch {
    throw new PilotError("Bolna did not confirm call delivery. The written maker submission remains available.", 502);
  }
  if (!response.ok) {
    if (response.status >= 400 && response.status < 500) {
      await db.rows("delete from nikaas.voice_requests where digest=$1 and confirmation is null", [digest]);
    }
    throw new PilotError("Bolna did not accept the call.", 502);
  }
  const result = await response.json().catch(() => null);
  if (typeof result?.execution_id !== "string") throw new PilotError("Bolna did not return a call ID.", 502);
  await db.transaction(async (tx) => {
    await tx.rows("update nikaas.voice_requests set execution_id=$2 where digest=$1", [digest, result.execution_id]);
    await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,'voice_read_back_requested',$3::text::jsonb)",
      [id, member.id, JSON.stringify({ executionId: result.execution_id })]);
  });
}

export async function receivePilotVoice(request: Request) {
  const config = settings();
  if (!config || !matchesSecret(request.headers.get("x-bolna-secret"), config.secret)) {
    return Response.json({ error: "Unauthorised callback." }, { status: 401 });
  }
  const data = await request.json().catch(() => null);
  const query = new URL(request.url).searchParams;
  const id = data?.case_id ?? query.get("case_id");
  const key = data?.idempotency_key ?? query.get("idempotency_key");
  const values = data?.arguments ?? data;
  const bill = values?.shipping_bill_no;
  const confirmed = values?.verified_digits_readback === true || /^true$/i.test(values?.verified_digits_readback ?? "");
  const feeApproved = values?.fee_writeoff_approved === true || /^true$/i.test(values?.fee_writeoff_approved ?? "");
  const feeDeclined = values?.fee_writeoff_approved === false || /^false$/i.test(values?.fee_writeoff_approved ?? "");
  if (!identifier.safeParse(id).success || !identifier.safeParse(key).success || typeof bill !== "string"
    || !/^\d{7}$/.test(bill) || !confirmed || (!feeApproved && !feeDeclined)
    || (data?.name !== undefined && data.name !== "submit_edpms_closure")) {
    return Response.json({ error: "The confirmed seven digits and fee response are required." }, { status: 422 });
  }
  const digest = sha256(key);
  const db = await pilotDatabase();
  try {
    return await db.transaction(async (tx) => {
      const [entry] = await tx.rows<Pick<Cases, "state" | "review">>(
        "select state,review from nikaas.cases where id=$1 for update", [id],
      );
      const [call] = await tx.rows<{ maker_id: string; review_event: string; confirmation: { bill: string; feeApproved: boolean } | null }>(
        `select v.maker_id,v.review_event::text,v.confirmation from nikaas.voice_requests v
          join nikaas.members m on m.id=v.maker_id and m.active
          where v.digest=$1 and v.case_id=$2 and (v.confirmation is not null or v.expires_at>now())`, [digest, id],
      );
      if (!entry || !call) throw new PilotError("This read-back is unavailable.", 404);
      if (call.confirmation) {
        if (call.confirmation.bill !== bill || call.confirmation.feeApproved !== feeApproved) throw new PilotError("Conflicting read-back replay.", 409);
        return Response.json({ maker: call.confirmation, replayed: true });
      }
      if (entry.state !== "review" || !entry.review || call.review_event !== await latestReview(tx, id)) {
        throw new PilotError("This review is no longer active.", 409);
      }
      if (entry.review.shippingBill !== bill || (entry.review.feeUsd > 0 && !feeApproved)) {
        throw new PilotError("The confirmed number or fee does not match the review.", 422);
      }
      const maker = { bill, feeApproved, confirmed, at: new Date().toISOString(), source: "bolna" };
      await tx.rows("update nikaas.voice_requests set confirmation=$2::text::jsonb where digest=$1", [digest, JSON.stringify(maker)]);
      await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,'voice_read_back_confirmed',$3::text::jsonb)",
        [id, call.maker_id, JSON.stringify(maker)]);
      return Response.json({ maker, replayed: false }, { status: 201 });
    });
  } catch (error) {
    if (error instanceof PilotError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
