import { mockRequestBody, mockRoute } from "@/lib/mock/http";
import { acceptMockBankWebhook } from "@/lib/mock/service";

export function POST(request: Request) {
  return mockRoute(async () => Response.json(await acceptMockBankWebhook(
    await mockRequestBody(request), request.headers.get("x-nikaas-mock-signature"),
  )));
}
