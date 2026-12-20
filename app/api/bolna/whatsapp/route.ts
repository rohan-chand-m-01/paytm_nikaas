import { sendSandboxWhatsApp } from "@/lib/sandbox-whatsapp";
import { matchesSecret, findSession, validCaseId } from "@/lib/voice-session";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!validCaseId(body?.case_id) || typeof body?.token !== "string") {
    return Response.json({ error: "A valid settlement case is required." }, { status: 400 });
  }
  const session = await findSession(body.case_id);
  if (!session || !matchesSecret(body.token, session.token)) {
    return Response.json({ error: "This settlement case is unavailable." }, { status: 404 });
  }
  const result = await sendSandboxWhatsApp(body.case_id, body.token);
  return Response.json("error" in result ? { error: result.error } : { sent: result.sent, replayed: result.replayed }, { status: result.status });
}
