import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { pilotDatabase } from "../lib/pilot/db";

const schema = z.tuple([z.uuid(), z.enum(["exporter", "checker", "operations"]), z.string().trim().min(1).max(100)]);
const input = schema.safeParse(process.argv.slice(2));
if (!input.success) {
  console.error("Usage: npm run pilot:member -- <tenant UUID> <exporter|checker|operations> <member name>");
  process.exit(1);
}

async function provision() {
  const [tenant, role, label] = input.data!;
  const db = await pilotDatabase();
  const token = randomBytes(32).toString("hex");
  const phone = process.env.NIKAAS_OPTED_IN_CHECKER_PHONE || null;
  if (phone && (role !== "checker" || !/^\+[1-9]\d{6,14}$/.test(phone))) throw new Error("Invalid checker number");
  const voice = process.env.NIKAAS_OPTED_IN_EXPORTER_PHONE || null;
  if (voice && (role !== "exporter" || !/^\+91[6-9]\d{9}$/.test(voice))) throw new Error("Invalid exporter number");
  await db.rows("insert into nikaas.members (id,tenant,label,role,login_digest,whatsapp_phone,voice_phone) values ($1,$2,$3,$4,$5,$6,$7)",
    [randomUUID(), tenant, label, role, createHash("sha256").update(token).digest("hex"), phone?.slice(1) ?? null, voice]);
  console.log("Pilot access key (share privately; this is the only display):");
  console.log(token);
}
provision().then(() => process.exit(0)).catch(() => {
  console.error("Could not provision the member. Check the pilot database configuration.");
  process.exit(1);
});
