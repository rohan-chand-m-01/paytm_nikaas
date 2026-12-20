import { FX_RATE } from "./nikaas";

export type FxReference = { rate: number; source: "configured" | "sandbox" };

export async function getFxReference(): Promise<FxReference> {
  const endpoint = process.env.NIKAAS_FX_RATE_URL;
  if (endpoint) {
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(1500),
        cache: "no-store",
      });
      if (response.ok) {
        const { rate } = await response.json();
        if (typeof rate === "number" && Number.isFinite(rate) && rate >= 1 && rate <= 1000) {
          return { rate, source: "configured" };
        }
      }
    } catch {
      // The sandbox can still issue a quote when its rate feed is offline.
    }
  }
  return { rate: FX_RATE, source: "sandbox" };
}
