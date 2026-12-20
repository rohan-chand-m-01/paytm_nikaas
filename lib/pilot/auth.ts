import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { pilotDatabase, pilotEnabled } from "./db";

export type Member = { id: string; tenant: string; label: string; role: "exporter" | "checker" | "operations" };
export const pilotCookie = "nikaas_pilot_session";
const tokenPattern = /^[\da-f]{64}$/;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const sessionSeconds = 8 * 60 * 60;

export async function currentMember(): Promise<Member | null> {
  if (!pilotEnabled()) return null;
  const token = (await cookies()).get(pilotCookie)?.value;
  if (!token || !tokenPattern.test(token)) return null;
  const db = await pilotDatabase();
  const [member] = await db.rows<Member>(
    `select m.id, m.tenant, m.label, m.role from nikaas.sessions s join nikaas.members m on m.id=s.member_id
      where s.digest=$1 and s.expires_at > now() and m.active`, [digest(token)],
  );
  return member ?? null;
}

export async function signInPilot(key: string) {
  if (!pilotEnabled() || !tokenPattern.test(key)) return false;
  const db = await pilotDatabase();
  const [member] = await db.rows<{ id: string }>(
    "select id from nikaas.members where login_digest=$1 and active", [digest(key)],
  );
  if (!member) return false;
  const token = randomBytes(32).toString("hex");
  await db.transaction(async (tx) => {
    await tx.rows("delete from nikaas.sessions where expires_at <= now()");
    await tx.rows("insert into nikaas.sessions values ($1, $2, $3)", [
      digest(token), member.id, new Date(Date.now() + sessionSeconds * 1000).toISOString(),
    ]);
  });
  (await cookies()).set(pilotCookie, token, {
    httpOnly: true, sameSite: "lax", secure: Boolean(process.env.NIKAAS_PILOT_DATABASE_URL),
    path: "/", maxAge: sessionSeconds,
  });
  return true;
}

export async function signOutPilot() {
  const jar = await cookies();
  const token = jar.get(pilotCookie)?.value;
  if (pilotEnabled() && token && tokenPattern.test(token)) {
    await (await pilotDatabase()).rows("delete from nikaas.sessions where digest=$1", [digest(token)]);
  }
  jar.delete(pilotCookie);
}

export function sameOrigin(request: Request) {
  const expected = process.env.NIKAAS_PILOT_ORIGIN || new URL(request.url).origin;
  return request.headers.get("origin") === expected;
}
