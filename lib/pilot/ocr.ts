import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { PilotError, type SourcePage } from "./cases";

const analysis = z.object({
  status: z.string(),
  analyzeResult: z.object({
    pages: z.array(z.object({
      pageNumber: z.number().int().min(1).max(50),
      lines: z.array(z.object({ content: z.string() })).optional(),
    })).max(50),
  }).optional(),
});

export function ocrEnabled() {
  return Boolean(process.env.NIKAAS_OCR_ENDPOINT && process.env.NIKAAS_OCR_KEY);
}

export async function readWithOcr(bytes: Uint8Array): Promise<Map<number, SourcePage>> {
  if (!ocrEnabled()) throw new PilotError("OCR is unavailable. Upload a PDF with selectable text or review the source manually.", 503);
  let endpoint: URL;
  try { endpoint = new URL(process.env.NIKAAS_OCR_ENDPOINT!); }
  catch { throw new PilotError("The OCR service is unavailable.", 503); }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.pathname !== "/") {
    throw new PilotError("The OCR service is unavailable.", 503);
  }
  const analyze = new URL("/documentintelligence/documentModels/prebuilt-read:analyze?api-version=2024-11-30", endpoint);
  const key = process.env.NIKAAS_OCR_KEY!;
  const signal = AbortSignal.timeout(17_000);
  try {
    const response = await fetch(analyze, {
      method: "POST", redirect: "error", signal,
      headers: { "Content-Type": "application/pdf", "Ocp-Apim-Subscription-Key": key },
      body: new Uint8Array(bytes),
    });
    const location = response.headers.get("operation-location");
    if (response.status !== 202 || !location) throw new Error("OCR did not start");
    const result = new URL(location, endpoint);
    if (result.origin !== endpoint.origin || !result.pathname.startsWith("/documentintelligence/documentModels/prebuilt-read/analyzeResults/")) {
      throw new Error("Unexpected OCR result location");
    }
    for (let poll = 0; poll < 10; poll++) {
      await delay(1250, undefined, { signal });
      const resultResponse = await fetch(result, { cache: "no-store", redirect: "error", signal, headers: { "Ocp-Apim-Subscription-Key": key } });
      if (!resultResponse.ok) throw new Error("Cannot read OCR result");
      const output = analysis.parse(await resultResponse.json());
      if (output.status === "succeeded" && output.analyzeResult) {
        return new Map(output.analyzeResult.pages.map(({ pageNumber, lines }) => [
          pageNumber,
          { page: pageNumber, text: (lines ?? []).map(({ content }) => content).join("\n").trim().slice(0, 4000), method: "ocr" },
        ]));
      }
      if (output.status !== "running" && output.status !== "notStarted") break;
    }
  } catch {
    throw new PilotError("OCR did not complete. You can attach the original and review it manually.", 502);
  }
  throw new PilotError("OCR did not complete. You can attach the original and review it manually.", 502);
}
