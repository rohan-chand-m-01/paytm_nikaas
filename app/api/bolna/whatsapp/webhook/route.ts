import { receiveSandboxWhatsApp } from "@/lib/sandbox-whatsapp";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return receiveSandboxWhatsApp(request);
}
