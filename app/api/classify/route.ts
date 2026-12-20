import { classify } from "@/lib/classifier";
import { getFxReference } from "@/lib/fx-reference";
import { screenExport } from "@/lib/guardrails";
import { parseUsd } from "@/lib/nikaas";
import { makeQuote } from "@/lib/quote-store";
import { saveSandboxQuote } from "@/lib/sandbox-state";

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  const description = typeof data?.description === "string" ? data.description.trim() : "";
  const amount = typeof data?.usd === "string" ? parseUsd(data.usd) : null;
  if (description.length < 4 || description.length > 240 || amount === null) {
    return Response.json({ error: "Provide an item description and a valid USD amount." }, { status: 400 });
  }
  const reference = await getFxReference();
  const rules = screenExport(description, amount, reference.rate);
  if (rules.route !== "pa-cb") {
    return Response.json({ error: "PA-CB payment unavailable for this export.", route: rules.route, reference }, { status: 422 });
  }
  const classification = await classify(description);
  const quote = makeQuote(description, amount, classification, reference.rate);
  if (quote) await saveSandboxQuote(quote);
  return Response.json({ classification, quote, reference });
}
