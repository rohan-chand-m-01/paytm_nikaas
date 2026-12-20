import { findSession, liveAvailable, matchesSecret, registerSession, validCaseId } from "@/lib/voice-session";
import { sandboxCheckerRecipient, sandboxWhatsAppAvailable } from "@/lib/sandbox-whatsapp";
import type { VoiceSession } from "@/lib/voice-session";

function progress(session: VoiceSession) {
  const maker = session.maker?.source === "bolna" ? { ...session.maker, executionId: session.executionId } : session.maker;
  return { maker, checker: session.checker, whatsappStatus: session.whatsappStatus, settledAt: session.settledAt };
}

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);
  if (!validCaseId(payload?.case_id)) return Response.json({ error: "A case ID is required." }, { status: 400 });
  const session = await registerSession(payload.case_id, payload.scenario);
  if (!session) return Response.json({ error: "This settlement case is unavailable." }, { status: 404 });
  return Response.json({ token: session.token, liveAvailable: liveAvailable(), whatsappAvailable: sandboxWhatsAppAvailable(),
    checkerRecipient: sandboxCheckerRecipient(), ...progress(session) }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("case_id");
  const session = validCaseId(id) ? await findSession(id) : undefined;
  if (!session || !matchesSecret(request.headers.get("x-stage-token"), session.token)) {
    return Response.json({ error: "This voice session is unavailable." }, { status: 404 });
  }
  return Response.json(progress(session), { headers: { "Cache-Control": "no-store" } });
}
