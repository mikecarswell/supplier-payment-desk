-- Vendor intake desk: live vendor master, inbound emails, change requests and audit trail.
-- Safe to re-run: creates tables only if missing. Row level security is on with no policies,
-- so only the server (service key) can read or write these tables.

create table if not exists intake_vendors (
  id text primary key,
  fraud_watch boolean not null default false,
  callback_phone text not null,
  record jsonb not null,             -- VendorFields, sensitive values masked
  seed jsonb not null                -- original record, used by "Reset demo"
);

create table if not exists intake_emails (
  id uuid primary key default gen_random_uuid(),
  message_id text unique,            -- provider message id, so a retried webhook is stored once
  from_email text not null,
  from_name text not null,
  subject text not null,
  body text not null,
  received_at timestamptz not null default now(),
  state text not null default 'new', -- new | processing | done | error
  result jsonb,                      -- IntakeResult
  error text
);

create table if not exists intake_changes (
  id uuid primary key default gen_random_uuid(),
  email_id uuid not null references intake_emails(id) on delete cascade,
  vendor_id text references intake_vendors(id),
  vendor_name text not null,
  status text not null,              -- auto_applied | pending_approval | approved | rejected | on_hold
  changes jsonb not null,            -- FieldChange[]
  checks jsonb not null,             -- Check[]
  token_hash text unique,            -- sha256 of the approval link token
  token_expires_at timestamptz,
  approver_email text,
  decided_by text,
  decided_at timestamptz,
  reject_reason text,
  email_sent boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists intake_audit (
  id bigserial primary key,
  vendor_id text not null,
  at timestamptz not null default now(),
  actor text not null,               -- person or "Intake agent"
  action text not null,              -- received | parsed | auto_applied | sent_for_approval | approved | rejected | applied | held
  detail jsonb not null default '{}'::jsonb
);
create index if not exists intake_audit_vendor on intake_audit (vendor_id, at desc);

alter table intake_vendors enable row level security;
alter table intake_emails enable row level security;
alter table intake_changes enable row level security;
alter table intake_audit enable row level security;
