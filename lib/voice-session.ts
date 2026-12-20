import { randomUUID, timingSafeEqual } from "node:crypto";
import { type Checker, type Maker, type Scenario, scenarios } from "./nikaas";
import { findQuote } from "./quote-store";
import { settlementDetails, type SettlementDetails } from "./settlement";

const SESSION_TTL = 24 * 60 * 60 * 1000;
type VoiceSession = {
  caseId: string;
  scenario: Scenario | null;
  token: string;
  createdAt: number;
  details: SettlementDetails;
  maker: Maker | null;
  checker: Checker | null;
  accepted: { key: string; fingerprint: string } | null;
  executionId: string | null;
  liveKey: string | null;
  callStarting: boolean;
};

const runtime = globalThis as typeof globalThis & { nikaasVoice?: { sessions: Map<string, VoiceSession>; callAllowedAt: number } };
const registry = runtime.nikaasVoice ??= { sessions: new Map(), callAllowedAt: 0 };

export function validCaseId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

export function findSession(caseId: string) {
  const session = registry.sessions.get(caseId);
  if (session && Date.now() - session.createdAt < SESSION_TTL) return session;
  registry.sessions.delete(caseId);
}

export function registerSession(caseId: string, kind: unknown) {
  if (kind !== null && (typeof kind !== "string" || !Object.hasOwn(scenarios, kind))) return null;
  const scenario = kind as Scenario | null;
  const existing = findSession(caseId);
  if (existing) return existing.scenario === scenario ? existing : null;

  const quote = findQuote(caseId) ?? null;
  if (scenario ? quote !== null : !quote?.paidAt) return null;
  const now = Date.now();
  for (const [id, session] of registry.sessions) {
    if (now - session.createdAt >= SESSION_TTL) registry.sessions.delete(id);
  }
  const session: VoiceSession = {
    caseId, scenario, details: settlementDetails(scenario, quote),
    token: randomUUID(), createdAt: now, maker: null, checker: null, accepted: null,
    executionId: null, liveKey: null, callStarting: false,
  };
  registry.sessions.set(caseId, session);
  return session;
}

export function matchesSecret(actual: string | null, expected?: string) {
  if (!actual || !expected) return false;
  const candidate = Buffer.from(actual);
  const secret = Buffer.from(expected);
  return candidate.length === secret.length && timingSafeEqual(candidate, secret);
}

export function liveAvailable() {
  if (process.env.NIKAAS_PILOT_ENABLED === "1" && process.env.NIKAAS_ALLOW_SANDBOX_LIVE_CALL !== "1") return false;
  return !!(process.env.BOLNA_API_KEY && process.env.BOLNA_AGENT_ID
    && /^\+91[6-9]\d{9}$/.test(process.env.BOLNA_TEST_PHONE ?? "") && process.env.BOLNA_WEBHOOK_SECRET);
}

export function reserveLiveCall() {
  const now = Date.now();
  if (registry.callAllowedAt > now) return false;
  registry.callAllowedAt = now + 60_000;
  return true;
}
