-- Enable asynchronous HTTP requests used by the pg_cron translation worker.
-- Supabase creates the request namespace as net while registering the extension in extensions.
create schema if not exists extensions;
create extension if not exists pg_net with schema extensions;
