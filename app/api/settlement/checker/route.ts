import { matchesSecret, mutateSession, validCaseId } from "@/lib/voice-session";

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  if (!validCaseId(data?.case_id) || data?.approved !== true) {
    return Response.json({ error: "Explicit checker approval is required." }, { status: 400 });
  }
  let failure = "";
  const session = await mutateSession(data.case_id, (current) => {
    if (!matchesSecret(request.headers.get("x-stage-token"), current.token)) { failure = "The settlement case is unavailable."; return; }
    if (!current.maker) { failure = "Complete the maker read-back first."; return; }
    if (current.whatsappStatus === "pending") { failure = "Wait for the MSME checker’s WhatsApp response."; return; }
    current.checker ??= { approvedAt: new Date().toISOString(), writeoffInr: current.details.writeoffInr, source: "stage" };
    current.whatsappStatus = "approved";
  });
  if (!session || !matchesSecret(request.headers.get("x-stage-token"), session.token)) {
    return Response.json({ error: "The settlement case is unavailable." }, { status: 404 });
  }
  if (failure) return Response.json({ error: failure }, { status: 409 });
  return Response.json({ checker: session.checker });
}
