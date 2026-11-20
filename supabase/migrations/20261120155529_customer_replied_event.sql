-- Flowdesk: customer_replied event type (DB.md §4, §12 migration 11; Phase 11)
-- On its own: Postgres cannot use a new enum value in the transaction that adds it.
alter type public.inquiry_event_type add value if not exists 'customer_replied';
