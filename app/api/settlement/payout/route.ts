import { matchesSecret, mutateSession, validCaseId } from "@/lib/voice-session";

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);
  if (!validCaseId(payload?.case_id)) return Response.json({ error: "A valid case ID is required." }, { status: 400 });
  const token = request.headers.get("x-stage-token");
  const session = await mutateSession(payload.case_id, (current) => {
    if (matchesSecret(token, current.token)) current.settledAt ??= new Date().toISOString();
  });
  if (!session || !matchesSecret(token, session.token)) return Response.json({ error: "The settlement case is unavailable." }, { status: 404 });
  return Response.json({ settledAt: session.settledAt });
}
