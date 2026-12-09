-- Allow the password_changed security event emitted by the Track Order password-change API.
-- Keep the event type allowlist aligned with the application audit log.
begin;

alter table public.crm_order_security_events
  drop constraint if exists crm_order_security_events_event_type_check;

alter table public.crm_order_security_events
  add constraint crm_order_security_events_event_type_check
  check (event_type in (
    'login_locked',
    'password_reset_requested',
    'password_reset_completed',
    'login_succeeded',
    'initial_password_issued',
    'password_changed'
  ));

commit;
