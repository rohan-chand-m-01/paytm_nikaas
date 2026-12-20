import { mockRequestBody, mockRoute } from "@/lib/mock/http";
import { acceptMockSettlement } from "@/lib/mock/service";

export function POST(request: Request) {
  return mockRoute(async () => Response.json(await acceptMockSettlement(
    await mockRequestBody(request), request.headers.get("x-nikaas-mock-signature"),
  )));
}
