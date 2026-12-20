import { ZodError } from "zod";
import { PilotError } from "../pilot/cases";
import { mockEnabled } from "./adapters";

export async function mockRoute(run: () => Promise<Response>) {
  if (!mockEnabled()) return Response.json({ error: "Mock integrations are disabled." }, { status: 404 });
  try {
    return await run();
  } catch (error) {
    if (error instanceof PilotError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof ZodError || error instanceof SyntaxError) {
      return Response.json({ error: "Invalid mock integration payload." }, { status: 422 });
    }
    throw error;
  }
}

export async function mockRequestBody(request: Request) {
  if (Number(request.headers.get("content-length")) > 128_000) throw new PilotError("Mock payload is too large.", 413);
  const body = await request.text();
  if (new TextEncoder().encode(body).length > 128_000) throw new PilotError("Mock payload is too large.", 413);
  return body;
}
