-- Shared state for the public Paytm Nikaas sandbox on Vercel.
-- Apply as the Supabase schema owner. Grant the web app's existing runtime
-- role access after creating these tables (see docs/pilot.md).

create schema if not exists nikaas;

create table if not exists nikaas.sandbox_quotes (
  id uuid primary key,
  buyer_token uuid not null,
  expires_at bigint not null,
  data jsonb not null,
  replaced_by uuid references nikaas.sandbox_quotes(id)
);
create unique index if not exists sandbox_quotes_current_buyer
  on nikaas.sandbox_quotes(buyer_token) where replaced_by is null;

create table if not exists nikaas.sandbox_sessions (
  id uuid primary key,
  expires_at bigint not null,
  data jsonb not null
);
create index if not exists sandbox_sessions_whatsapp_digest
  on nikaas.sandbox_sessions ((data->>'whatsappTokenDigest'))
  where data->>'whatsappTokenDigest' is not null;

create table if not exists nikaas.sandbox_cooldowns (
  channel text primary key,
  available_at bigint not null
);

grant usage on schema nikaas to nikaas_runtime;
grant select, insert, update on nikaas.sandbox_quotes to nikaas_runtime;
grant select, insert, update on nikaas.sandbox_sessions to nikaas_runtime;
grant select, insert, update on nikaas.sandbox_cooldowns to nikaas_runtime;
