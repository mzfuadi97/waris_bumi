-- Fix RLS admin policies and promote an admin account.
-- Run in Supabase SQL Editor.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- profiles: own row + admin access without recursive policy
drop policy if exists "Users can view own profile" on profiles;
drop policy if exists "Admin can view all profiles" on profiles;
drop policy if exists "Admin can update all profiles" on profiles;
create policy "Users can view own profile" on profiles for select using (id = auth.uid());
create policy "Admin can view all profiles" on profiles for select using (public.is_admin());
create policy "Admin can update all profiles" on profiles for update using (public.is_admin()) with check (public.is_admin());

-- bills
drop policy if exists "Public can view bills" on bills;
drop policy if exists "Admin can manage bills" on bills;
create policy "Public can view bills" on bills for select using (true);
create policy "Admin can manage bills" on bills for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- receipts
drop policy if exists "Public can view receipts" on receipts;
drop policy if exists "Admin can manage receipts" on receipts;
create policy "Public can view receipts" on receipts for select using (true);
create policy "Admin can manage receipts" on receipts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- assets
drop policy if exists "Public can view assets" on assets;
drop policy if exists "Admin can manage assets" on assets;
create policy "Public can view assets" on assets for select using (true);
create policy "Admin can manage assets" on assets for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- rentals
drop policy if exists "Public can view rentals" on rentals;
drop policy if exists "Admin can manage rentals" on rentals;
create policy "Public can view rentals" on rentals for select using (true);
create policy "Admin can manage rentals" on rentals for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- heirs
drop policy if exists "Public can view heirs" on heirs;
drop policy if exists "Admin can manage heirs" on heirs;
create policy "Public can view heirs" on heirs for select using (true);
create policy "Admin can manage heirs" on heirs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- distributions
drop policy if exists "Admin can manage distributions" on distributions;
create policy "Admin can manage distributions" on distributions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- activity_logs
drop policy if exists "Admin can log activity" on activity_logs;
create policy "Admin can log activity" on activity_logs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Make sure every auth user has a profile row, then promote your admin.
insert into public.profiles (id, role)
select id, 'public' from auth.users
on conflict (id) do nothing;

-- GANTI email di bawah dengan email admin Anda, lalu jalankan:
-- update public.profiles
-- set role = 'admin'
-- where id = (select id from auth.users where email = 'admin@contoh.com');
