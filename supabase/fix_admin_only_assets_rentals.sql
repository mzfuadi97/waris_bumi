-- Assets and rentals are admin-only (hide from non-admin / public).
-- Run in Supabase SQL Editor after fix_admin.sql.

drop policy if exists "Public can view assets" on public.assets;
drop policy if exists "Public can view rentals" on public.rentals;

notify pgrst, 'reload schema';
