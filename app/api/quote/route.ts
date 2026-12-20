import { getFxReference } from "@/lib/fx-reference";
import { captureQuote, findCheckoutQuote, renewQuote } from "@/lib/quote-store";
import { captureSandboxQuote, findSandboxCheckoutQuote, renewSandboxQuote, sandboxPersistenceEnabled } from "@/lib/sandbox-state";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("quote_id");
  if (!id) return Response.json({ reference: await getFxReference() }, { headers: { "Cache-Control": "no-store" } });
  const quote = sandboxPersistenceEnabled() ? await findSandboxCheckoutQuote(id) : findCheckoutQuote(id);
  return quote
    ? Response.json({ quote }, { headers: { "Cache-Control": "no-store" } })
    : Response.json({ error: "This sandbox link is unavailable." }, { status: 404 });
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  if (typeof data?.quote_id !== "string" || !["pay", "refresh"].includes(data?.action)) {
    return Response.json({ error: "A valid quote and checkout action are required." }, { status: 400 });
  }
  if (data.action === "pay") {
    const result = sandboxPersistenceEnabled() ? await captureSandboxQuote(data.quote_id) : captureQuote(data.quote_id);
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
