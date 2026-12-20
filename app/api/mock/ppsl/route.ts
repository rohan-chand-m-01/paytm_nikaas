import { z } from "zod";
import { currentMember, sameOrigin } from "@/lib/pilot/auth";
import { chaosSchema } from "@/lib/mock/contracts";
import { mockRequestBody, mockRoute } from "@/lib/mock/http";
import { createMockOrder, simulateCheckout } from "@/lib/mock/service";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), caseId: z.uuid(), chaos: chaosSchema }),
  z.object({ action: z.literal("pay"), orderId: z.uuid(), installment: z.number().int().min(1).max(2) }),
]);

export function POST(request: Request) {
  return mockRoute(async () => {
    if (!sameOrigin(request)) return new Response(null, { status: 403 });
    const data = input.parse(JSON.parse(await mockRequestBody(request)));
    if (data.action === "pay") {
      return Response.json(await simulateCheckout(data.orderId, data.installment));
    }
    const member = await currentMember();
    if (!member) return new Response(null, { status: 401 });
    const order = await createMockOrder(member, data.caseId, data.chaos);
    return Response.json({ orderId: order.id, checkoutUrl: `/mock/checkout/${order.id}` });
  });
}
