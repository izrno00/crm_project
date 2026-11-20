-- Flowdesk: drop what migration 12 replaced (DB.md §12, migration 12b; Phase 11)
-- The Supabase MCP declines destructive statements, so on dev the owner runs this in the SQL editor
-- (together with migration 12). `if exists` keeps a later `db push` safe.

-- Replaced by messages_content_by_direction (inbound content may be empty or up to 20,000 chars).
alter table public.messages drop constraint if exists messages_content_length;

-- Replaced by inquiries_waiting_idx (on last_customer_message_at instead of created_at).
drop index if exists public.inquiries_unanswered_idx;
