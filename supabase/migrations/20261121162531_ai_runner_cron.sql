-- Phase 12 (DB.md §3, §7.5, §12 item 14): the extensions the AI runner's cron job needs.
-- The Vault secrets and the cron.schedule calls are NOT here: they differ per environment and are
-- run once per environment (production before launch; never in dev, which has no reachable URL).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
