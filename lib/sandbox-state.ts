import { randomUUID } from "node:crypto";
import { screenExport } from "./guardrails";
import { convertedAmount, QUOTE_TTL_MS, type Quote, type Payment } from "./nikaas";
import { pilotDatabase, pilotEnabled } from "./pilot/db";
import { createDpdpConsentId } from "./dpdp/consent";

const RETENTION_MS = 24 * 60 * 60 * 1000;

export function sandboxPersistenceEnabled() {
  return pilotEnabled();
}

export async function saveSandboxQuote(quote: Quote) {
  if (!sandboxPersistenceEnabled()) return;
  const db = await pilotDatabase();
  await db.rows(`insert into nikaas.sandbox_quotes(id,buyer_token,expires_at,data)
    values($1,$2,$3,$4::text::jsonb)
    on conflict(id) do update set buyer_token=excluded.buyer_token,expires_at=excluded.expires_at,data=excluded.data`,
  [quote.quote_id, quote.buyer_token, quote.expiresAt, JSON.stringify(quote)]);
}

async function readQuote(id: string): Promise<Quote | undefined> {
  if (!sandboxPersistenceEnabled()) return;
  const db = await pilotDatabase();
  const [row] = await db.rows<{ data: Quote }>(
    "select data from nikaas.sandbox_quotes where id=$1 and expires_at>$2", [id, Date.now() - RETENTION_MS],
  );
  return row?.data;
}

export async function findSandboxCheckoutQuote(id: string): Promise<Quote | undefined> {
  if (!sandboxPersistenceEnabled()) return;
  const db = await pilotDatabase();
  let current = id;
  for (let depth = 0; depth < 8; depth++) {
    const [row] = await db.rows<{ data: Quote; replaced_by: string | null }>(
      "select data,replaced_by from nikaas.sandbox_quotes where id=$1 and expires_at>$2",
      [current, Date.now() - RETENTION_MS],
    );
    if (!row) return;
    if (!row.replaced_by) return row.data;
    current = row.replaced_by;
  }
}

export async function findSandboxBuyerQuote(token: string): Promise<Quote | undefined> {
  if (!sandboxPersistenceEnabled()) return;
  const db = await pilotDatabase();
  const [row] = await db.rows<{ id: string }>(
    "select id from nikaas.sandbox_quotes where buyer_token=$1 and replaced_by is null and expires_at>$2",
    [token, Date.now() - RETENTION_MS],
  );
  return row ? findSandboxCheckoutQuote(row.id) : undefined;
}

export async function captureSandboxQuote(id: string, payment: Payment = {}) {
  const db = await pilotDatabase();
  return db.transaction(async (tx) => {
    const [row] = await tx.rows<{ data: Quote }>("select data from nikaas.sandbox_quotes where id=$1 for update", [id]);
    if (!row || Date.now() - row.data.expiresAt >= RETENTION_MS) return { status: 404 as const, error: "This sandbox link is unavailable." };
    const quote = row.data;
    if (quote.paidAt) return { status: 200 as const, quote };
    if (Date.now() >= quote.expiresAt) return { status: 409 as const, error: "The FX lock expired. Refresh the quote before paying." };
    if (screenExport(quote.description, quote.landedUsd ?? quote.usd, quote.rate).route !== "pa-cb") {
      return { status: 422 as const, error: "This export is ineligible for PA-CB checkout." };
    }
    Object.assign(quote, payment, { paidAt: Date.now() });
    await tx.rows("update nikaas.sandbox_quotes set data=$2::text::jsonb where id=$1", [id, JSON.stringify(quote)]);
    return { status: 200 as const, quote };
  });
}

export async function renewSandboxQuote(id: string, rate: number): Promise<Quote | null> {
  const previous = await findSandboxCheckoutQuote(id);
  if (!previous) return null;
  if (previous.paidAt || Date.now() < previous.expiresAt) return previous;
  const rules = screenExport(previous.description, previous.landedUsd ?? previous.usd, rate);
  if (rules.route !== "pa-cb") return null;
  const fresh: Quote = {
    ...previous, dpdp_consent_id: previous.dpdp_consent_id ?? createDpdpConsentId(),
    quote_id: randomUUID(), rate, inr: convertedAmount(previous.usd, rate),
    expiresAt: Date.now() + QUOTE_TTL_MS, paidAt: null,
  };
  const db = await pilotDatabase();
  const result = await db.transaction(async (tx) => {
    const [current] = await tx.rows<{ data: Quote; replaced_by: string | null }>(
      "select data,replaced_by from nikaas.sandbox_quotes where id=$1 for update", [id],
    );
    if (!current) return null;
    if (current.replaced_by) return { replacement: current.replaced_by } as const;
    if (current.data.paidAt || Date.now() < current.data.expiresAt) return current.data;
    // Release the partial unique index within the row lock. The self-reference
    // satisfies the immediate FK until its successor exists in this transaction.
    await tx.rows("update nikaas.sandbox_quotes set replaced_by=id where id=$1", [id]);
    await tx.rows(`insert into nikaas.sandbox_quotes(id,buyer_token,expires_at,data)
      values($1,$2,$3,$4::text::jsonb)`,
    [fresh.quote_id, fresh.buyer_token, fresh.expiresAt, JSON.stringify(fresh)]);
    await tx.rows("update nikaas.sandbox_quotes set replaced_by=$2 where id=$1", [id, fresh.quote_id]);
    return fresh;
  });
  if (result && "replacement" in result) return await findSandboxCheckoutQuote(result.replacement) ?? null;
  return result;
}

export async function loadSandboxSession<T>(id: string): Promise<T | undefined> {
  if (!sandboxPersistenceEnabled()) return;
  const [row] = await (await pilotDatabase()).rows<{ data: T }>(
    "select data from nikaas.sandbox_sessions where id=$1 and expires_at>$2", [id, Date.now()],
  );
  return row?.data;
}

export async function saveSandboxSession<T extends { caseId: string; createdAt: number }>(session: T) {
  if (!sandboxPersistenceEnabled()) return;
  await (await pilotDatabase()).rows(`insert into nikaas.sandbox_sessions(id,expires_at,data) values($1,$2,$3::text::jsonb)
    on conflict(id) do update set expires_at=excluded.expires_at,data=excluded.data`,
  [session.caseId, session.createdAt + 24 * 60 * 60 * 1000, JSON.stringify(session)]);
}

export async function createSandboxSession<T extends { caseId: string; createdAt: number }>(session: T): Promise<T> {
  if (!sandboxPersistenceEnabled()) return session;
  const db = await pilotDatabase();
  return db.transaction(async (tx) => {
    await tx.rows(`insert into nikaas.sandbox_sessions(id,expires_at,data) values($1,$2,$3::text::jsonb)
      on conflict(id) do nothing`, [session.caseId, session.createdAt + 24 * 60 * 60 * 1000, JSON.stringify(session)]);
    const [row] = await tx.rows<{ data: T }>("select data from nikaas.sandbox_sessions where id=$1 for update", [session.caseId]);
    return row.data;
  });
}

export async function mutateSandboxSession<T extends { caseId: string }>(id: string, mutate: (session: T) => void): Promise<T | undefined> {
  const db = await pilotDatabase();
  return db.transaction(async (tx) => {
    const [row] = await tx.rows<{ data: T }>("select data from nikaas.sandbox_sessions where id=$1 and expires_at>$2 for update", [id, Date.now()]);
    if (!row) return;
    mutate(row.data);
    await tx.rows("update nikaas.sandbox_sessions set data=$2::text::jsonb where id=$1", [id, JSON.stringify(row.data)]);
    return row.data;
  });
}

export async function reserveSandboxCooldown(channel: string, periodMs: number) {
  if (!sandboxPersistenceEnabled()) return true;
  const db = await pilotDatabase();
  return db.transaction(async (tx) => {
    await tx.rows("insert into nikaas.sandbox_cooldowns(channel,available_at) values($1,0) on conflict(channel) do nothing", [channel]);
    const [row] = await tx.rows<{ available_at: number }>("select available_at from nikaas.sandbox_cooldowns where channel=$1 for update", [channel]);
    const now = Date.now();
    if (row && Number(row.available_at) > now) return false;
    await tx.rows(`insert into nikaas.sandbox_cooldowns(channel,available_at) values($1,$2)
      on conflict(channel) do update set available_at=excluded.available_at`, [channel, now + periodMs]);
    return true;
  });
}
