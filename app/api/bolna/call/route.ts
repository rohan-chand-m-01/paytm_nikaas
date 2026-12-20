import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { BUYER, MERCHANT } from "@/lib/nikaas";
import { findSession, liveAvailable, matchesSecret, mutateSession, reserveLiveCall, validCaseId } from "@/lib/voice-session";

const languages = new Set(["Hinglish", "English", "Tamil", "Kannada"]);
const retryableMessages: Record<string, string> = {
  busy: "The carrier reported a busy line before the call connected.",
  "no-answer": "The call was not answered.",
  "voicemail-reached": "The call reached voicemail.",
  canceled: "The call was cancelled.",
  stopped: "The call was stopped.",
  error: "Bolna reported a call error.",
  failed: "Bolna could not connect the call.",
};

const terminalMessages: Record<string, string> = {
  ...retryableMessages,
  "balance-low": "Bolna reported insufficient call credit.",
  completed: "The call ended. The case is waiting for a confirmed read-back.",
};

async function readExecution(executionId: string) {
  try {
    const response = await fetch(`https://api.bolna.ai/executions/${encodeURIComponent(executionId)}`, {
      headers: { Authorization: "Bearer " + process.env.BOLNA_API_KEY },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });
    if (response.ok) {
      const { status, transcript } = await response.json();
      if (typeof status === "string") return { status, transcript: typeof transcript === "string" ? transcript : null };
    }
  } catch {
    // The settlement session continues to wait for its authenticated webhook.
  }
  return { status: "waiting", transcript: null };
}

const transcriptCookie = (caseId: string) => `nikaas-readback-${caseId}`;

export async function GET(request: NextRequest) {
  const caseId = new URL(request.url).searchParams.get("case_id");
  const session = validCaseId(caseId) ? await findSession(caseId) : undefined;
  if (!session || !matchesSecret(request.headers.get("x-stage-token"), session.token)) {
    return Response.json({ error: "This voice session is unavailable." }, { status: 404 });
  }
  const executionId = session.executionId;
  const execution = executionId && !session.callStarting ? await readExecution(executionId) : null;
  const status = session.callStarting ? "starting" : execution?.status ?? "idle";
  const canRead = matchesSecret(request.cookies.get(transcriptCookie(session.caseId))?.value ?? null, session.transcriptKey);
  const transcript = canRead ? execution?.transcript?.slice(0, 6000) : null;
  return Response.json({
    execution_id: executionId,
    status,
    message: Object.hasOwn(terminalMessages, status) ? terminalMessages[status] : null,
    canRetry: Object.hasOwn(retryableMessages, status),
    transcript: transcript ?? null,
    transcriptAllowed: canRead,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);
  if (!validCaseId(payload?.case_id) || !languages.has(payload?.language)) {
    return Response.json({ error: "A valid voice case and language are required." }, { status: 400 });
  }
  const session = await findSession(payload.case_id);
  if (!session || !matchesSecret(request.headers.get("x-stage-token"), session.token)) {
    return Response.json({ error: "This voice session is unavailable." }, { status: 404 });
  }
  if (session.maker) return Response.json({ error: "The maker has already confirmed this case." }, { status: 409 });
  if (!liveAvailable()) return Response.json({ error: "Live calling is unavailable. Use the stage simulation." }, { status: 503 });
  if (session.callStarting) return Response.json({ error: "Bolna is already starting a call for this case." }, { status: 409 });
  const previousExecution = session.executionId;
  if (previousExecution) {
    if (payload.retry !== true) return Response.json({ execution_id: previousExecution, status: "existing" });
    const { status } = await readExecution(previousExecution);
    if (!Object.hasOwn(retryableMessages, status) || session.callStarting || session.executionId !== previousExecution || session.maker) {
      return Response.json({ error: "The previous call has not ended with a retryable status." }, { status: 409 });
    }
  }
  if (!await reserveLiveCall()) return Response.json({ error: "A recent call is still active. Use the stage simulation or retry in one minute." }, { status: 429 });

  const previousLiveKey = session.liveKey;
  const idempotencyKey = randomUUID();
  const transcriptKey = randomUUID();
  let startError = "";
  const starting = await mutateSession(payload.case_id, (current) => {
    if (current.maker) { startError = "The maker has already confirmed this case."; return; }
    if (current.callStarting) { startError = "Bolna is already starting a call for this case."; return; }
    if (current.executionId !== previousExecution) { startError = "This settlement case changed. Refresh it and try again."; return; }
    current.callStarting = true;
    current.liveKey = idempotencyKey;
  });
  if (!starting || startError) return Response.json({ error: startError || "This settlement case is unavailable." }, { status: 409 });
  const sender = process.env.BOLNA_FROM_PHONE?.trim();
  try {
    const response = await fetch("https://api.bolna.ai/call", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.BOLNA_API_KEY, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        agent_id: process.env.BOLNA_AGENT_ID,
        recipient_phone_number: process.env.BOLNA_TEST_PHONE,
        ...(sender && { from_phone_number: sender }),
        user_data: {
          case_id: session.caseId,
          idempotency_key: idempotencyKey,
          merchant_name: MERCHANT,
          buyer_name: BUYER,
          amount_usd: session.details.amount,
          days_remaining: session.details.daysRemaining,
          swift_fee_usd: session.details.feeUsd,
          self_declaration_eligible: session.details.declarationEligible,
          observed_purpose: session.details.observedPurpose,
          expected_purpose: session.details.expectedPurpose,
          language: payload.language,
        },
      }),
    });
    const result = await response.json();
    if (response.ok && typeof result.execution_id === "string") {
      await mutateSession(payload.case_id, (current) => {
        if (current.liveKey !== idempotencyKey) return;
        current.executionId = result.execution_id;
        current.transcriptKey = transcriptKey;
        current.callStarting = false;
      });
      const reply = NextResponse.json({ execution_id: result.execution_id, status: "queued" });
      reply.cookies.set(transcriptCookie(session.caseId), transcriptKey, {
        httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production",
        path: "/api/bolna/call", maxAge: 60 * 60 * 24,
      });
      return reply;
    }
    console.warn("[Bolna] Call start did not return an execution", { status: response.status });
  } catch {
    // Keep the offline fallback available even if telephony is unreachable.
  } finally {
    await mutateSession(payload.case_id, (current) => {
      if (current.liveKey !== idempotencyKey) return;
      current.callStarting = false;
      if (current.executionId === previousExecution && !current.maker) current.liveKey = previousLiveKey;
    });
  }
  return Response.json({ error: "Bolna could not confirm the call. Use the stage simulation." }, { status: 502 });
}
