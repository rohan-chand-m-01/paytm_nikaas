import { getFxReference } from "@/lib/fx-reference";
import { paymentDetails } from "@/lib/duty";
import { buyerQuoteDetails, captureQuote, findBuyerQuote, renewQuote } from "@/lib/quote-store";
import type { Quote } from "@/lib/nikaas";
import { captureSandboxQuote, findSandboxBuyerQuote, renewSandboxQuote, sandboxPersistenceEnabled } from "@/lib/sandbox-state";

type Context = { params: Promise<{ token: string }> };
const headers = { "Cache-Control": "private, no-store" };
const unavailable = () => Response.json({ error: "This payment link is unavailable." }, { status: 404, headers });

function result(quote: Quote, token: string) {
  return Response.json({ quote: buyerQuoteDetails(quote, token) }, { headers });
}

export async function POST(request: Request, { params }: Context) {
  const { token } = await params;
  const data = await request.json().catch(() => null);
  if (data?.action !== "pay" && data?.action !== "refresh") {
    return Response.json({ error: "Choose a checkout action." }, { status: 400, headers });
  }

  const current = sandboxPersistenceEnabled() ? await findSandboxBuyerQuote(token) : findBuyerQuote(token);
  if (!current) return unavailable();
  if (current.paidAt) return result(current, token);

  if (data.action === "pay") {
    if (data.quotedUntil !== current.expiresAt) {
      return Response.json({
        error: "The exchange rate was refreshed. Review the new quote before paying.",
        quote: buyerQuoteDetails(current, token),
      }, { status: 409, headers });
    }
    const payment = paymentDetails(data);
    if (!payment) return Response.json({ error: "Check the payer name and payment method." }, { status: 400, headers });
    const capture = sandboxPersistenceEnabled() ? await captureSandboxQuote(current.quote_id, payment) : captureQuote(current.quote_id, payment);
    return capture.quote ? result(capture.quote, token) : Response.json(
      { error: capture.error, quote: buyerQuoteDetails(current, token) },
      { status: capture.status, headers },
    );
  }

  if (Date.now() < current.expiresAt) return result(current, token);
  const reference = await getFxReference();
  const refreshed = sandboxPersistenceEnabled() ? await renewSandboxQuote(current.quote_id, reference.rate) : renewQuote(current.quote_id, reference.rate);
  return refreshed ? result(refreshed, token) : Response.json(
    { error: "The new exchange rate places this export above the PA-CB ceiling. Ask the exporter for AD Category-I direct wire instructions." },
    { status: 422, headers },
  );
}
