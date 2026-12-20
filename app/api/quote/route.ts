import { getFxReference } from "@/lib/fx-reference";
import { paymentDetails } from "@/lib/duty";
import { validCaseId } from "@/lib/voice-session";
import { captureQuote, findCheckoutQuote, renewQuote } from "@/lib/quote-store";
import { captureSandboxQuote, findSandboxCheckoutQuote, renewSandboxQuote, sandboxPersistenceEnabled } from "@/lib/sandbox-state";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("quote_id");
  if (!id) return Response.json({ reference: await getFxReference() }, { headers: { "Cache-Control": "no-store" } });
  if (!validCaseId(id)) return Response.json({ error: "This sandbox link is unavailable." }, { status: 404 });
  const quote = sandboxPersistenceEnabled() ? await findSandboxCheckoutQuote(id) : findCheckoutQuote(id);
  return quote
    ? Response.json({ quote }, { headers: { "Cache-Control": "no-store" } })
    : Response.json({ error: "This sandbox link is unavailable." }, { status: 404 });
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  if (!validCaseId(data?.quote_id) || !["pay", "refresh"].includes(data?.action)) {
    return Response.json({ error: "A valid quote and checkout action are required." }, { status: 400 });
  }
  if (data.action === "pay") {
    const payment = paymentDetails(data);
    if (!payment) return Response.json({ error: "Check the payer name and payment method." }, { status: 400 });
    const result = sandboxPersistenceEnabled() ? await captureSandboxQuote(data.quote_id, payment) : captureQuote(data.quote_id, payment);
    return Response.json(result.quote ? { quote: result.quote } : { error: result.error }, { status: result.status });
  }
  const previous = sandboxPersistenceEnabled() ? await findSandboxCheckoutQuote(data.quote_id) : findCheckoutQuote(data.quote_id);
  if (!previous) return Response.json({ error: "This sandbox link is unavailable." }, { status: 404 });
  if (previous.paidAt) return Response.json({ quote: previous });
  if (Date.now() < previous.expiresAt) return Response.json({ quote: previous });
  const reference = await getFxReference();
  const quote = sandboxPersistenceEnabled() ? await renewSandboxQuote(data.quote_id, reference.rate) : renewQuote(data.quote_id, reference.rate);
  return quote ? Response.json({ quote }) : Response.json({ error: "The new exchange rate places this export above the PA-CB ceiling. Use AD Cat-I Direct Wire." }, { status: 422 });
}
