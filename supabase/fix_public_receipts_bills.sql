-- Buka fitur Struk untuk publik (tanpa login): lihat/unggah struk dan
-- masukkan item struk ke Tagihan. Edit/hapus aset & sewa tetap admin.
-- Run in Supabase SQL Editor.

-- bills: publik boleh insert (dari struk); lihat sudah publik.
drop policy if exists "Public can add bills" on public.bills;
create policy "Public can add bills" on public.bills
  for insert to anon, authenticated
  with check (true);

-- receipts: publik boleh kelola struk.
drop policy if exists "Public can manage receipts" on public.receipts;
create policy "Public can manage receipts" on public.receipts
  for all to anon, authenticated
  using (true) with check (true);

-- storage bucket receipts: publik boleh unggah/baca/hapus file struk.
drop policy if exists "Public can manage receipts storage" on storage.objects;
create policy "Public can manage receipts storage" on storage.objects
  for all to anon, authenticated
  using (bucket_id = 'receipts')
  with check (bucket_id = 'receipts');

notify pgrst, 'reload schema';
