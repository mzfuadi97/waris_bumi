-- Link bills created from receipt items and keep item name.
-- Run in Supabase SQL Editor after fix_receipts.sql.

alter table public.bills add column if not exists keterangan text;
alter table public.bills add column if not exists receipt_id uuid references public.receipts(id) on delete set null;
alter table public.bills add column if not exists receipt_item_index integer;

notify pgrst, 'reload schema';
