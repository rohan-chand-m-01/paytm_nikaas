export const mockSchema = `
create table if not exists nikaas.mock_ppsl_orders (
  id uuid primary key,
  case_id uuid not null unique references nikaas.cases(id),
  invoice_cents integer not null check (invoice_cents > 0),
  fx_rate double precision not null check (fx_rate > 0),
  fee_usd integer not null check (fee_usd = 0 or fee_usd between 15 and 35),
  chaos text not null check (chaos in ('none','partial','swift','partial-swift'))
);
create table if not exists nikaas.mock_ppsl_settlements (
  order_id uuid not null references nikaas.mock_ppsl_orders(id),
  installment integer not null check (installment between 1 and 2),
  payload jsonb not null,
  primary key(order_id, installment)
);
create table if not exists nikaas.mock_ad_bank_receipts (
  case_id uuid not null references nikaas.cases(id),
  pack_digest text not null,
  acknowledgement jsonb not null,
  webhook_received boolean not null default false,
  primary key(case_id, pack_digest)
);
`;
