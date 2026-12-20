import { findSession, liveAvailable, matchesSecret, registerSession, validCaseId } from "@/lib/voice-session";
import { sandboxWhatsAppAvailable } from "@/lib/sandbox-whatsapp";

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);
  if (!validCaseId(payload?.case_id)) return Response.json({ error: "A case ID is required." }, { status: 400 });
  const session = await registerSession(payload.case_id, payload.scenario);
  if (!session) return Response.json({ error: "This settlement case is unavailable." }, { status: 404 });
  return Response.json({ token: session.token, liveAvailable: liveAvailable(), whatsappAvailable: sandboxWhatsAppAvailable(),
    maker: session.maker, checker: session.checker, whatsappStatus: session.whatsappStatus });
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("case_id");
  const session = id ? await findSession(id) : undefined;
  if (!session || !matchesSecret(request.headers.get("x-stage-token"), session.token)) {
    return Response.json({ error: "This voice session is unavailable." }, { status: 404 });
  }
  return Response.json({ maker: session.maker, checker: session.checker, whatsappStatus: session.whatsappStatus }, { headers: { "Cache-Control": "no-store" } });
}
