import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Member } from "./auth";
import { PilotError, requireVoiceReady, sha256, type Cases } from "./cases";
import { pilotDatabase, pilotEnabled } from "./db";

function settings() {
  const { WHATSAPP_GRAPH_VERSION: version, WHATSAPP_ACCESS_TOKEN: access, WHATSAPP_PHONE_NUMBER_ID: phone,
    WHATSAPP_REVIEW_TEMPLATE: template, WHATSAPP_TEMPLATE_LANGUAGE: language, WHATSAPP_APP_SECRET: secret,
    WHATSAPP_VERIFY_TOKEN: verify } = process.env;
  if (!pilotEnabled() || !version || !/^v\d+\.\d+$/.test(version) || !access || !phone || !/^\d+$/.test(phone)
    || !template || !language || !secret || !verify) return null;
  return { version, access, phone, template, language, secret, verify };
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
    provider = await fetch(`https://graph.facebook.com/${config.version}/${config.phone}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${config.access}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: reserved.checker.whatsapp_phone, type: "template",
        template: { name: config.template, language: { code: config.language }, components: [
          { type: "body", parameters: [{ type: "text", text: id.slice(0, 8).toUpperCase() }, { type: "text", text: `USD ${reserved.fee}` }] },
          { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: `nikaas:${token}` }] },
        ] },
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
  const messageId = result?.messages?.[0]?.id;
  if (typeof messageId !== "string" || !messageId) throw new PilotError("WhatsApp did not return a message ID.", 502);
  await db.transaction(async (tx) => {
    await tx.rows("update nikaas.whatsapp_requests set provider_message=$2 where digest=$1", [digest, messageId]);
    await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,'whatsapp_review_requested',$3::text::jsonb)",
      [id, member.id, JSON.stringify({ checkerId, messageId })]);
  });
}

export function verifyWhatsAppSubscription(request: Request) {
  const config = settings();
  const query = new URL(request.url).searchParams;
  if (!config || query.get("hub.mode") !== "subscribe" || !safeEqual(query.get("hub.verify_token") ?? "", config.verify)) {
    return new Response(null, { status: 403 });
  }
  return new Response(query.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

type Reply = { id?: string; type?: string; from?: string; context?: { id?: string }; button?: { payload?: string } };

async function acceptReply(message: Reply) {
  const token = typeof message.button?.payload === "string" ? /^nikaas:([a-f0-9]{64})$/.exec(message.button.payload)?.[1] : null;
  if (message.type !== "button" || !token || typeof message.from !== "string" || typeof message.id !== "string" || message.id.length > 512) return;
  const db = await pilotDatabase();
  await db.transaction(async (tx) => {
    const [request] = await tx.rows<{ case_id: string; checker_id: string; tenant: string; review_event: string; provider_message: string | null; accepted_message: string | null }>(`
      select w.case_id,w.checker_id,m.tenant,w.review_event::text,w.provider_message,w.accepted_message
      from nikaas.whatsapp_requests w
      join nikaas.members m on m.id=w.checker_id and m.role='checker' and m.active
      where w.digest=$1 and w.expires_at>now() and m.whatsapp_phone=$2
    `, [sha256(token), message.from]);
    if (!request || request.accepted_message || (request.provider_message && message.context?.id !== request.provider_message)) return;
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
    `, [sha256(token), message.id]);
    if (!updated) return;
    const decision = JSON.stringify({
      outcome: "approve", note: "Approved via WhatsApp quick reply.", member: request.checker_id,
      at: new Date().toISOString(), channel: "whatsapp", messageId: message.id,
    });
    await tx.rows("update nikaas.cases set state='approved',decision=$2::text::jsonb where id=$1", [request.case_id, decision]);
    await tx.rows("insert into nikaas.events(case_id,actor,kind,data) values($1,$2,'checker_approved',$3::text::jsonb)",
      [request.case_id, request.checker_id, decision]);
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
  const header = request.headers.get("x-hub-signature-256") ?? "";
  const expected = "sha256=" + createHmac("sha256", config.secret).update(payload).digest("hex");
  if (!safeEqual(header, expected)) return new Response(null, { status: 401 });
  let body;
  try { body = JSON.parse(new TextDecoder().decode(payload)); }
  catch { return new Response(null, { status: 400 }); }
  if (body?.object !== "whatsapp_business_account") return new Response(null, { status: 200 });
  for (const entry of Array.isArray(body.entry) ? body.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      const value = change?.value;
      if (change?.field !== "messages" || value?.metadata?.phone_number_id !== config.phone || !Array.isArray(value.messages)) continue;
      for (const message of value.messages) if (message && typeof message === "object") await acceptReply(message);
    }
  }
  return new Response(null, { status: 200 });
}
