-- Receipts storage + private access (run after fix_admin.sql)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];

-- Struk hanya untuk admin (PRD: publik tidak boleh melihat struk)
drop policy if exists "Public can view receipts" on receipts;
drop policy if exists "Admin can manage receipts" on receipts;
create policy "Admin can manage receipts" on receipts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Storage policies: admin only
drop policy if exists "Admin can upload receipts" on storage.objects;
drop policy if exists "Admin can read receipts" on storage.objects;
drop policy if exists "Admin can update receipts" on storage.objects;
drop policy if exists "Admin can delete receipts" on storage.objects;

create policy "Admin can upload receipts" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_admin());

create policy "Admin can read receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and public.is_admin());

create policy "Admin can update receipts" on storage.objects
  for update to authenticated
  using (bucket_id = 'receipts' and public.is_admin())
  with check (bucket_id = 'receipts' and public.is_admin());

create policy "Admin can delete receipts" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and public.is_admin());
