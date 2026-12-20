import { mockSchema } from "../mock/schema";
import { sandboxSchema } from "../sandbox-schema";

export const pilotSchema = `
create schema if not exists nikaas;
revoke all on schema nikaas from public;

create table if not exists nikaas.members (
  id uuid primary key,
  tenant uuid not null,
  label text not null,
  role text not null check (role in ('exporter', 'checker', 'operations')),
  login_digest text not null unique,
  active boolean not null default true
);
create table if not exists nikaas.sessions (
  digest text primary key,
  member_id uuid not null references nikaas.members(id),
  expires_at timestamptz not null
);
create index if not exists pilot_sessions_expiry on nikaas.sessions(expires_at);

create table if not exists nikaas.cases (
  id uuid primary key,
  tenant uuid not null,
  created_by uuid not null references nikaas.members(id),
  created_at timestamptz not null default now(),
  state text not null default 'draft'
    check (state in ('draft', 'review', 'approved', 'submitted', 'accepted', 'rework')),
  intake jsonb not null,
  review jsonb,
  decision jsonb,
  bank jsonb
);
create index if not exists pilot_cases_tenant on nikaas.cases(tenant, created_at desc, id);
create table if not exists nikaas.documents (
  id uuid primary key,
  case_id uuid not null references nikaas.cases(id),
  kind text not null check (kind in ('invoice', 'remittance', 'shipping', 'other')),
  name text not null,
  digest text not null,
  source bytea not null check (octet_length(source) between 5 and 8388608),
  pages jsonb not null,
  created_at timestamptz not null default now(),
  unique(case_id, kind, digest)
);
create index if not exists pilot_documents_case on nikaas.documents(case_id, created_at);
create table if not exists nikaas.events (
  id bigint generated always as identity primary key,
  case_id uuid not null references nikaas.cases(id),
  actor uuid references nikaas.members(id),
  kind text not null,
  data jsonb not null,
  occurred_at timestamptz not null default now()
);
create index if not exists pilot_events_case on nikaas.events(case_id, id);

alter table nikaas.members add column if not exists whatsapp_phone text;
create unique index if not exists pilot_checker_phone on nikaas.members(tenant, whatsapp_phone)
  where whatsapp_phone is not null and active;
create table if not exists nikaas.whatsapp_requests (
  digest text primary key,
  case_id uuid not null references nikaas.cases(id),
  checker_id uuid not null references nikaas.members(id),
  review_event bigint not null unique references nikaas.events(id),
  provider_message text,
  accepted_message text unique,
  expires_at timestamptz not null
);
alter table nikaas.members add column if not exists voice_phone text;
create table if not exists nikaas.voice_requests (
  digest text primary key,
  case_id uuid not null references nikaas.cases(id),
  review_event bigint not null unique references nikaas.events(id),
  maker_id uuid not null references nikaas.members(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  execution_id text,
  confirmation jsonb
);
create index if not exists pilot_voice_cooldown on nikaas.voice_requests(maker_id,created_at desc);
${mockSchema}
${sandboxSchema}
`;
