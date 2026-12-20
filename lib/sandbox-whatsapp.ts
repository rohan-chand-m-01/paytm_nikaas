import { randomBytes, createHash } from "node:crypto";
import { getSignatureAlgorithm, validateRequest } from "twilio/lib/webhooks/webhooks";
import { pilotDatabase, pilotEnabled } from "./pilot/db";
import { mutateSession, matchesSecret } from "./voice-session";

function settings() {
  const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: auth, TWILIO_WHATSAPP_FROM: from,
    TWILIO_CONTENT_SID: content, NIKAAS_PILOT_ORIGIN: origin } = process.env;
  const recipient = process.env.TWILIO_SANDBOX_RECIPIENT?.trim() || process.env.BOLNA_TEST_PHONE?.trim();
  if (!pilotEnabled() || !account || !/^AC[0-9a-f]{32}$/i.test(account) || !auth
    || !from || !/^whatsapp:\+[1-9]\d{6,14}$/.test(from)
    || !content || !/^HX[0-9a-f]{32}$/i.test(content) || !origin
    || !recipient || !/^\+91[6-9]\d{9}$/.test(recipient)) return null;
  let callbackOrigin: URL;
  try { callbackOrigin = new URL(origin); }
  catch { return null; }
  return { account, auth, from, content, recipient, callbackOrigin };
}

export function sandboxWhatsAppAvailable() { return Boolean(settings()); }
export function sandboxCheckerRecipient() {
  const config = settings();
  return config ? `…${config.recipient.slice(-4)}` : undefined;
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function sendSandboxWhatsApp(caseId: string, stageToken: string) {
  const config = settings();
  if (!config) return { status: 503, error: "Twilio WhatsApp is not configured for the sandbox." } as const;
  const token = randomBytes(32).toString("hex");
  let started = false;
  const current = await mutateSession(caseId, (session) => {
    if (!matchesSecret(stageToken, session.token) || !session.maker) return;
    if (session.checker || session.whatsappStatus === "pending") return;
    session.whatsappTokenDigest = digest(token);
    session.whatsappStatus = "pending";
    session.whatsappMessageId = null;
    started = true;
  });
  if (!current || !matchesSecret(stageToken, current.token)) return { status: 404, error: "This settlement case is unavailable." } as const;
  if (!current.maker) return { status: 409, error: "Complete the maker read-back first." } as const;
  if (!started) return { status: 200, sent: true, replayed: true } as const;

  const details = current.details;
  let response: Response;
  try {
    response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.account}/Messages.json`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Basic ${Buffer.from(`${config.account}:${config.auth}`).toString("base64")}` },
      body: new URLSearchParams({
        From: config.from,
        To: `whatsapp:${config.recipient}`,
        ContentSid: config.content,
        ContentVariables: JSON.stringify({
          "1": caseId.slice(0, 8).toUpperCase(),
          "2": `INR ${details.writeoffInr.toLocaleString("en-IN")}`,
          "3": `nikaas-sandbox:approve:${token}`,
          "4": `nikaas-sandbox:reject:${token}`,
        }),
      }),
    });
  } catch {
    await mutateSession(caseId, (session) => {
      if (session.whatsappTokenDigest === digest(token)) { session.whatsappTokenDigest = null; session.whatsappStatus = null; }
    });
    return { status: 502, error: "Twilio could not confirm WhatsApp delivery. You can retry from this sandbox case." } as const;
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.sid !== "string") {
    await mutateSession(caseId, (session) => {
      if (session.whatsappTokenDigest === digest(token)) { session.whatsappTokenDigest = null; session.whatsappStatus = null; }
    });
    return { status: 502, error: "Twilio did not confirm WhatsApp delivery. Check the sender, template and sandbox enrollment." } as const;
  }
  await mutateSession(caseId, (session) => {
    if (session.whatsappTokenDigest === digest(token)) session.whatsappMessageId = result.sid;
  });
  return { status: 200, sent: true, replayed: false } as const;
}

export async function receiveSandboxWhatsApp(request: Request) {
  const config = settings();
  if (!config) return new Response(null, { status: 503 });
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded") return new Response(null, { status: 415 });
  const payload = new Uint8Array(await request.arrayBuffer());
  if (payload.length > 64_000) return new Response(null, { status: 413 });
  const form = new URLSearchParams(new TextDecoder().decode(payload));
  const fields = Object.fromEntries(form);
  const signature = request.headers.get("x-twilio-signature");
  const algorithm = getSignatureAlgorithm(request.headers.get("x-twilio-webhooks-signature-settings"));
  const path = new URL(request.url).pathname;
  if (path !== "/api/bolna/whatsapp/webhook" && path !== "/api/pilot/whatsapp/webhook") return new Response(null, { status: 404 });
  const webhook = new URL(path, config.callbackOrigin).href;
  if (Object.keys(fields).length !== form.size || !signature
    || !validateRequest(config.auth, signature, webhook, fields, algorithm)
    || fields.AccountSid !== config.account || fields.To !== config.from) return new Response(null, { status: 401 });

  const action = /^nikaas-sandbox:(approve|reject):([a-f0-9]{64})$/.exec(fields.ButtonPayload ?? "");
  const from = fields.From === `whatsapp:${config.recipient}`;
  if (action && from && /^(SM|MM)[a-f0-9]{32}$/i.test(fields.MessageSid ?? "")) {
    const [, outcome, token] = action;
    const matches = digest(token);
    const sessions = await (await pilotDatabase()).rows<{ id: string }>(
      "select id::text as id from nikaas.sandbox_sessions where expires_at>$1 and data->>'whatsappTokenDigest'=$2 limit 1", [Date.now(), matches]);
    for (const { id } of sessions) {
      const updated = await mutateSession(id, (session) => {
        if (session.whatsappTokenDigest !== matches || session.whatsappStatus !== "pending") return;
        session.whatsappStatus = outcome === "approve" ? "approved" : "rejected";
        session.whatsappMessageId = fields.OriginalRepliedMessageSid || session.whatsappMessageId;
        if (outcome === "approve" && session.maker) {
          session.checker ??= { approvedAt: new Date().toISOString(), writeoffInr: session.details.writeoffInr,
            source: "whatsapp", recipient: `…${config.recipient.slice(-4)}` };
        }
      });
      if (updated && updated.whatsappTokenDigest === matches && updated.whatsappStatus === (outcome === "approve" ? "approved" : "rejected")) break;
    }
  }
  return new Response(null, { status: 204 });
}
