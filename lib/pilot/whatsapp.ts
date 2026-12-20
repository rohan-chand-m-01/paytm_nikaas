import { randomBytes } from "node:crypto";
import { getSignatureAlgorithm, validateRequest } from "twilio/lib/webhooks/webhooks";
import type { Member } from "./auth";
import { PilotError, requireVoiceReady, sha256, type Cases } from "./cases";
import { pilotDatabase, pilotEnabled } from "./db";

function settings() {
  const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: auth, TWILIO_WHATSAPP_FROM: from,
    TWILIO_CONTENT_SID: template, NIKAAS_PILOT_ORIGIN: origin } = process.env;
  if (!pilotEnabled() || !account || !/^AC[0-9a-f]{32}$/i.test(account) || !auth
    || !from || !/^whatsapp:\+[1-9]\d{6,14}$/.test(from)
    || !template || !/^HX[0-9a-f]{32}$/i.test(template) || !origin) return null;
  return { account, auth, from, template, webhook: new URL("/api/pilot/whatsapp/webhook", origin).href };
}

export function whatsappConfigured() { return Boolean(settings()); }

export async function listWhatsAppCheckers(member: Member) {
  if (member.role !== "exporter" || !settings()) return [];
  return (await pilotDatabase()).rows<{ id: string; label: string }>(
    "select id,label from nikaas.members where tenant=$1 and role='checker' and active and whatsapp_phone is not null order by label",
    [member.tenant],
  );
}

export async function requestWhatsAppReview(member: Member, id: string, checkerId: string) {
  const config = settings();
  if (!config) throw new PilotError("WhatsApp approvals are unavailable.", 503);
  if (member.role !== "exporter") throw new PilotError("Case owner access required.", 403);
  const db = await pilotDatabase();
  const token = randomBytes(32).toString("hex");
  const digest = sha256(token);
  const reserved = await db.transaction(async (tx) => {
    const [entry] = await tx.rows<Pick<Cases, "state" | "created_by" | "review">>(
      "select state,created_by,review from nikaas.cases where tenant=$1 and id=$2 for update", [member.tenant, id],
    );
    if (entry?.state !== "review" || !entry.review || entry.created_by !== member.id) throw new PilotError("Case unavailable for review.", 409);
    await requireVoiceReady(tx, id);
    const [checker] = await tx.rows<{ whatsapp_phone: string }>(
      "select whatsapp_phone from nikaas.members where tenant=$1 and id=$2 and role='checker' and active",
      [member.tenant, checkerId],
    );
    if (!checker?.whatsapp_phone) throw new PilotError("Choose an opted-in checker.");
    const [revision] = await tx.rows<{ id: string }>(
      "select id::text from nikaas.events where case_id=$1 and kind='review_submitted' order by id desc limit 1", [id],
    );
    if (!revision) throw new PilotError("No submitted review was found.", 409);
    const [reservation] = await tx.rows<{ digest: string }>(`
      insert into nikaas.whatsapp_requests(digest,case_id,checker_id,review_event,expires_at)
      values ($1,$2,$3,$4,now() + interval '24 hours') on conflict (review_event) do nothing returning digest
    `, [digest, id, checkerId, revision.id]);
    if (!reservation) throw new PilotError("A request already exists for this review. The checker can also sign in to approve.", 409);
    return { checker, fee: entry.review.feeUsd.toFixed(2) };
  });

  let provider: Response;
  try {
    const credentials = Buffer.from(`${config.account}:${config.auth}`).toString("base64");
    provider = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.account}/Messages.json`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Basic ${credentials}` },
      body: new URLSearchParams({
        From: config.from,
        To: `whatsapp:+${reserved.checker.whatsapp_phone}`,
        ContentSid: config.template,
        ContentVariables: JSON.stringify({
          "1": id.slice(0, 8).toUpperCase(),
          "2": `USD ${reserved.fee}`,
          "3": `nikaas:${token}`,
          "4": `nikaas:reject:${token}`,
        }),
      }),
    });
  } catch {
    throw new PilotError("WhatsApp delivery is unconfirmed. The checker can sign in to approve.", 502);
  }
  if (!provider.ok) {
    if (provider.status >= 400 && provider.status < 500) {
      await db.rows("delete from nikaas.whatsapp_requests where digest=$1 and accepted_message is null", [digest]);
    }
    throw new PilotError("WhatsApp could not confirm delivery. The checker can sign in to approve.", 502);
  }
  const result = await provider.json().catch(() => null);
  const messageId = result?.sid;
  if (typeof messageId !== "string" || !messageId) throw new PilotError("WhatsApp did not return a message ID.", 502);
  await db.transaction(async (tx) => {
    await tx.rows("update nikaas.whatsapp_requests set provider_message=$2 where digest=$1", [digest, messageId]);
    await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,'whatsapp_review_requested',$3::text::jsonb)",
      [id, member.id, JSON.stringify({ checkerId, messageId })]);
  });
}

type Reply = { id: string; from: string; original?: string; token: string; outcome: "approve" | "rework" };

async function acceptReply(message: Reply) {
  const digest = sha256(message.token);
  const db = await pilotDatabase();
  await db.transaction(async (tx) => {
    const [request] = await tx.rows<{ case_id: string; checker_id: string; tenant: string; review_event: string; provider_message: string | null; accepted_message: string | null }>(`
      select w.case_id,w.checker_id,m.tenant,w.review_event::text,w.provider_message,w.accepted_message
      from nikaas.whatsapp_requests w
      join nikaas.members m on m.id=w.checker_id and m.role='checker' and m.active
      where w.digest=$1 and w.expires_at>now() and m.whatsapp_phone=$2
    `, [digest, message.from]);
    if (!request || request.accepted_message || (message.original && message.original !== request.provider_message)) return;
    const [entry] = await tx.rows<{ state: string }>(
      "select state from nikaas.cases where id=$1 and tenant=$2 for update", [request.case_id, request.tenant],
    );
    if (entry?.state !== "review") return;
    const [revision] = await tx.rows<{ id: string }>(
      "select id::text from nikaas.events where case_id=$1 and kind='review_submitted' order by id desc limit 1", [request.case_id],
    );
    if (revision?.id !== request.review_event) return;
    const [updated] = await tx.rows<{ digest: string }>(`
      update nikaas.whatsapp_requests set accepted_message=$2 where digest=$1 and accepted_message is null returning digest
    `, [digest, message.id]);
    if (!updated) return;
    const approved = message.outcome === "approve";
    const state = approved ? "approved" : "rework";
    const event = approved ? "checker_approved" : "checker_requested_rework";
    const decision = JSON.stringify({
      outcome: message.outcome,
      note: approved ? "Approved via WhatsApp quick reply." : "Rejected via WhatsApp quick reply. Returned for rework.",
      member: request.checker_id,
      at: new Date().toISOString(), channel: "whatsapp", provider: "twilio", messageId: message.id,
    });
    await tx.rows("update nikaas.cases set state=$2,decision=$3::text::jsonb where id=$1", [request.case_id, state, decision]);
    await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,$3,$4::text::jsonb)",
      [request.case_id, request.checker_id, event, decision]);
  }).catch((error: unknown) => {
    const duplicate = error as { code?: string; constraint?: string; constraint_name?: string };
    if (duplicate.code !== "23505" || (duplicate.constraint ?? duplicate.constraint_name) !== "whatsapp_requests_accepted_message_key") throw error;
  });
}

export async function receiveWhatsAppWebhook(request: Request) {
  const config = settings();
  if (!config) return new Response(null, { status: 503 });
  const payload = new Uint8Array(await request.arrayBuffer());
  if (payload.length > 256_000) return new Response(null, { status: 413 });
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded") {
    return new Response(null, { status: 415 });
  }
  const form = new URLSearchParams(new TextDecoder().decode(payload));
  const fields = Object.fromEntries(form);
  if (Object.keys(fields).length !== form.size) return new Response(null, { status: 400 });
  const signature = request.headers.get("x-twilio-signature");
  const algorithm = getSignatureAlgorithm(request.headers.get("x-twilio-webhooks-signature-settings"));
  if (!signature || !validateRequest(config.auth, signature, config.webhook, fields, algorithm)
    || fields.AccountSid !== config.account || fields.To !== config.from) {
    return new Response(null, { status: 401 });
  }

  const action = /^nikaas:(reject:)?([a-f0-9]{64})$/.exec(fields.ButtonPayload);
  const from = /^whatsapp:\+([1-9]\d{6,14})$/.exec(fields.From)?.[1];
  if (action && from && /^(SM|MM)[a-f0-9]{32}$/i.test(fields.MessageSid)) {
    await acceptReply({
      token: action[2], outcome: action[1] ? "rework" : "approve",
      from, id: fields.MessageSid, original: fields.OriginalRepliedMessageSid,
    });
  }
  return new Response(null, { status: 204 });
}
