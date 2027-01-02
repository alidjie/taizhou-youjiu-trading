-- Secure storage and protocol verification for the first NetEase Free Enterprise Mailbox.
-- Credentials are application-encrypted before they reach this table; never expose ciphertext to CRM clients.
create table if not exists public.crm_email_accounts (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider = 'netease_free'),
  email_address text not null,
  inbound_protocol text not null check (inbound_protocol in ('imap','pop3')),
  inbound_host text not null,
  inbound_port integer not null,
  outbound_host text not null,
  outbound_port integer not null,
  encrypted_credentials text not null,
  credential_key_version integer not null default 1,
  connection_status text not null default 'pending'
    check (connection_status in ('pending','verified','error','disconnected')),
  last_verified_at timestamptz,
  last_error text,
  sync_started_at timestamptz,
  last_synced_at timestamptz,
  sync_cursor text,
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(provider,email_address)
);
create index if not exists crm_email_accounts_status_idx
  on public.crm_email_accounts(connection_status,updated_at desc);
alter table public.crm_email_accounts enable row level security;
revoke all on public.crm_email_accounts from anon,authenticated;
comment on table public.crm_email_accounts is
  'Server-only mailbox connection data. encrypted_credentials contains AES-256-GCM ciphertext; never return credentials to browser clients. First phase verifies SMTP and IMAP/POP3 only; it does not send or sync email.';
