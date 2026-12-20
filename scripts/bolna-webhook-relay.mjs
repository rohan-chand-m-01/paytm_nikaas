import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const secret = process.env.BOLNA_WEBHOOK_SECRET;
const appPort = Number(process.argv[2] ?? 3000);
const relayPort = Number(process.argv[3] ?? 3031);
const webhook = "/api/bolna/webhook";
const bodyLimit = 16 * 1024;

if (!secret || secret.length < 32 || ![appPort, relayPort].every((port) => Number.isInteger(port) && port > 0 && port <= 65535) || appPort === relayPort) {
  throw new Error("Set BOLNA_WEBHOOK_SECRET and choose distinct app and relay ports.");
}

const expected = Buffer.from(secret);

function send(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(body);
}

createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== webhook) {
    return send(response, 404, '{"error":"Not found"}');
  }
  const header = request.headers["x-bolna-secret"];
  const received = Buffer.from(typeof header === "string" ? header : "");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return send(response, 401, '{"error":"Unauthorized webhook"}');
  }

  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > bodyLimit) return send(response, 413, '{"error":"Webhook body too large"}');
      chunks.push(chunk);
    }

    const upstream = await fetch(`http://127.0.0.1:${appPort}${webhook}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-bolna-secret": header },
      body: Buffer.concat(chunks),
      signal: AbortSignal.timeout(3500),
    });
    send(response, upstream.status, await upstream.text());
  } catch {
    if (!response.headersSent) send(response, 502, '{"error":"Webhook app unavailable"}');
  }
}).listen(relayPort, "127.0.0.1", () => {
  console.log(`Bolna webhook relay is listening on 127.0.0.1:${relayPort}.`);
});
