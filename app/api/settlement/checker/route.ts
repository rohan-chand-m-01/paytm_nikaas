import { findSession, matchesSecret, validCaseId } from "@/lib/voice-session";

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  if (!validCaseId(data?.case_id) || data?.approved !== true) {
    return Response.json({ error: "Explicit checker approval is required." }, { status: 400 });
  }
  const session = findSession(data.case_id);
  if (!session || !matchesSecret(request.headers.get("x-stage-token"), session.token)) {
    return Response.json({ error: "The settlement case is unavailable." }, { status: 404 });
  }
  if (!session.maker) return Response.json({ error: "Complete the maker read-back first." }, { status: 409 });

  session.checker ??= { approvedAt: new Date().toISOString(), writeoffInr: session.details.writeoffInr };
  return Response.json({ checker: session.checker });
}
