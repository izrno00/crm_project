-- Flowdesk: allow follow-up replies (DB.md §12, migration 10b; PRD REP-11, agreed 2026-11-20).
-- Any number of outbound messages per inquiry. A double submit is still stopped by the composer's
-- message id, which is the primary key.
--
-- On the dev project the owner ran this drop in the SQL editor on 2026-11-20 (the Supabase MCP
-- declines destructive statements), so it is not in dev's migration history. `if exists` keeps a
-- later `db push` safe there, and a fresh database (prod) gets the drop as normal.
drop index if exists public.messages_one_outbound_per_inquiry;
