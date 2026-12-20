import { classify } from "@/lib/classifier";
import { getFxReference } from "@/lib/fx-reference";
import { screenExport } from "@/lib/guardrails";
import { parseUsd } from "@/lib/nikaas";
import { makeQuote } from "@/lib/quote-store";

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
  return Response.json({ classification, quote: makeQuote(description, amount, classification, reference.rate), reference });
}
