import { receiveWhatsAppWebhook } from "@/lib/pilot/whatsapp";
import { receiveSandboxWhatsApp } from "@/lib/sandbox-whatsapp";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded") return new Response(null, { status: 415 });
  const payload = await request.clone().text();
  if (new TextEncoder().encode(payload).byteLength > 64_000) return new Response(null, { status: 413 });
  const fields = new URLSearchParams(payload);
  return fields.get("ButtonPayload")?.startsWith("nikaas-sandbox:")
    ? receiveSandboxWhatsApp(request)
    : receiveWhatsAppWebhook(request);
}
