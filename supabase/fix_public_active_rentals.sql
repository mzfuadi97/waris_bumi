-- Izinkan publik melihat sewa aktif dan aset yang disewa aktif
-- agar halaman Bagi Hasil Waris menampilkan pembagian sewa untuk publik.
-- Run in Supabase SQL Editor.

drop policy if exists "Public can view active rentals" on public.rentals;
create policy "Public can view active rentals" on public.rentals
  for select to anon, authenticated
  using (status = 'aktif');

drop policy if exists "Public can view assets of active rentals" on public.assets;
create policy "Public can view assets of active rentals" on public.assets
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.rentals r
      where r.aset_id = assets.id and r.status = 'aktif'
    )
  );

notify pgrst, 'reload schema';
