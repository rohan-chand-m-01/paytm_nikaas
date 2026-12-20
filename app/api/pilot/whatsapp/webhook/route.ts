import { receiveWhatsAppWebhook, verifyWhatsAppSubscription } from "@/lib/pilot/whatsapp";

export const GET = verifyWhatsAppSubscription;
export const POST = receiveWhatsAppWebhook;
