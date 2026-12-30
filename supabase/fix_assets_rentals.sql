-- Asset photos, rental images, and default heirs (run after fix_admin.sql / fix_receipts.sql)

alter table public.assets add column if not exists foto text;
notify pgrst, 'reload schema';

-- Storage buckets (private, admin only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('assets', 'assets', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/jpg']),
  ('rentals', 'rentals', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = excluded.allowed_mime_types;

do $$
declare
  bucket text;
begin
  foreach bucket in array array['assets', 'rentals']
  loop
    execute format('drop policy if exists "Admin can upload %s" on storage.objects', bucket);
    execute format('drop policy if exists "Admin can read %s" on storage.objects', bucket);
    execute format('drop policy if exists "Admin can update %s" on storage.objects', bucket);
    execute format('drop policy if exists "Admin can delete %s" on storage.objects', bucket);

    execute format(
      'create policy "Admin can upload %s" on storage.objects for insert to authenticated with check (bucket_id = %L and public.is_admin())',
      bucket, bucket
    );
    execute format(
      'create policy "Admin can read %s" on storage.objects for select to authenticated using (bucket_id = %L and public.is_admin())',
      bucket, bucket
    );
    execute format(
      'create policy "Admin can update %s" on storage.objects for update to authenticated using (bucket_id = %L and public.is_admin()) with check (bucket_id = %L and public.is_admin())',
      bucket, bucket, bucket
    );
    execute format(
      'create policy "Admin can delete %s" on storage.objects for delete to authenticated using (bucket_id = %L and public.is_admin())',
      bucket, bucket
    );
  end loop;
end $$;

-- Default heirs from PRD (only if table is empty).
-- One shared object per person; Kai/Abah percentages stored per person.
insert into public.heirs (nama, hubungan, porsi_unit, porsi_kai, porsi_abah, status_hidup)
select v.nama, v.hubungan, v.porsi_unit, v.porsi_kai, v.porsi_abah, true
from (values
  ('Istri', 'Istri', 0, 12.50, 56.25),
  ('Anak laki-laki 1', 'Anak laki-laki', 2, 19.44, 9.72),
  ('Anak laki-laki 2', 'Anak laki-laki', 2, 19.44, 9.72),
  ('Anak perempuan 1', 'Anak perempuan', 1, 9.72, 4.86),
  ('Anak perempuan 2', 'Anak perempuan', 1, 9.72, 4.86),
  ('Anak perempuan 3', 'Anak perempuan', 1, 9.72, 4.86),
  ('Anak perempuan 4', 'Anak perempuan', 1, 9.72, 4.86),
  ('Anak perempuan 5', 'Anak perempuan', 1, 9.74, 4.87)
) as v(nama, hubungan, porsi_unit, porsi_kai, porsi_abah)
where not exists (select 1 from public.heirs);
