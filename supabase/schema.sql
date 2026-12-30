-- Create profiles table (extends Auth)
create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  role text not null check (role in ('admin', 'public')),
  whatsapp_number text,
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- Create bills table
create table if not exists bills (
  id uuid default gen_random_uuid() primary key,
  month text not null,
  category text not null check (category in ('listrik', 'air', 'internet', 'gas', 'belanja_dapur', 'gaji_art', 'iuran_lingkungan', 'pajak', 'perbaikan', 'lainnya')),
  nominal integer not null,
  tanggung_jawab text, -- admin name or null
  jatuh_tempo date not null,
  status text not null default 'belum_bayar' check (status in ('belum_bayar', 'setengah', 'menunggu_verifikasi', 'lunas', 'terlambat')),
  keterangan text,
  receipt_id uuid references receipts(id) on delete set null,
  receipt_item_index integer,
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- Create receipts table
create table if not exists receipts (
  id uuid default gen_random_uuid() primary key,
  filename text not null,
  original_name text not null,
  url text not null,
  tanggal date,
  toko text,
  total integer,
  items jsonb default '[]',
  bulan text, -- which month this receipt belongs to
  pengunggah uuid references profiles(id),
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- Create assets table
create table if not exists assets (
  id uuid default gen_random_uuid() primary key,
  nama text not null,
  jenis text not null check (jenis in ('rumah', 'ruko', 'tanah', 'kebun', 'lainnya')),
  status_waris text not null check (status_waris in ('Kai', 'Abah')),
  alamat text,
  koordinat text,
  nomor_sertifikat text,
  nama_sertifikat text,
  kondisi text not null default 'kosong' check (kondisi in ('disewa', 'kosong', 'dipakai_keluarga')),
  foto text,
  pengunggah uuid references profiles(id),
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

alter table assets add column if not exists foto text;

-- Create rentals table
create table if not exists rentals (
  id uuid default gen_random_uuid() primary key,
  aset_id uuid references assets(id) on delete cascade,
  penyewa text not null,
  kontak text,
  tanggal_mulai date not null,
  tanggal_selesai date,
  harga_bulan integer not null,
  harga_tahun integer,
  deposit integer,
  jadwal_bayar text,
  file_perjanjian text,
  status text not null default 'aktif' check (status in ('aktif', 'selesai', 'dihentikan')),
  pengunggah uuid references profiles(id),
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- Create heirs table (one shared object per person, Waris Kai & Waris Abah)
create table if not exists heirs (
  id uuid default gen_random_uuid() primary key,
  nama text not null,
  hubungan text not null, -- e.g. "Istri", "Anak laki-laki", "Anak perempuan"
  porsi_unit integer default 0, -- number of units (2 for male children, 1 for others)
  porsi_kai numeric(5,2) default 0, -- percentage in Waris Kai
  porsi_abah numeric(5,2) default 0, -- percentage in Waris Abah
  bank text, -- e.g. "BCA", "BRI"
  no_rekening text,
  status_hidup boolean default true,
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- Create distributions table (penyaluran bagi hasil)
create table if not exists distributions (
  id uuid default gen_random_uuid() primary key,
  aset_id uuid references assets(id) on delete cascade,
  periode text not null, -- e.g. "2024-12", "Q4 2024"
  penerima_id uuid references heirs(id),
  nominal integer not null,
  bukti_transfer text,
  catatan text,
  admin_id uuid references profiles(id),
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- Create activity_logs table
create table if not exists activity_logs (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references profiles(id),
  action text not null,
  detail text,
  ip_address text,
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- Enable RLS
alter table profiles enable row level security;
alter table bills enable row level security;
alter table receipts enable row level security;
alter table assets enable row level security;
alter table rentals enable row level security;
alter table heirs enable row level security;
alter table distributions enable row level security;
alter table activity_logs enable row level security;

-- Grant table-level privileges (required for RLS policies to work)
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
grant all on all routines in schema public to anon, authenticated;

-- Admin check helper (security definer avoids RLS recursion on profiles)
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

-- Create RLS policies
-- RLS policies for profiles table
drop policy if exists "Users can view own profile" on profiles;
drop policy if exists "Admin can view all profiles" on profiles;
create policy "Users can view own profile" on profiles for select using (id = auth.uid());
create policy "Admin can view all profiles" on profiles for select using (public.is_admin());
create policy "Admin can update all profiles" on profiles for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can view bills" on bills;
drop policy if exists "Admin can manage bills" on bills;
create policy "Public can view bills" on bills for select using (true);
create policy "Admin can manage bills" on bills for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can view receipts" on receipts;
drop policy if exists "Admin can manage receipts" on receipts;
drop policy if exists "Public can manage receipts" on receipts;
create policy "Public can manage receipts" on receipts for all to anon, authenticated
  using (true) with check (true);

drop policy if exists "Public can add bills" on bills;
create policy "Public can add bills" on bills for insert to anon, authenticated
  with check (true);

drop policy if exists "Public can view assets" on assets;
drop policy if exists "Admin can manage assets" on assets;
create policy "Admin can manage assets" on assets for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can view rentals" on rentals;
drop policy if exists "Admin can manage rentals" on rentals;
create policy "Admin can manage rentals" on rentals for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can view heirs" on heirs;
drop policy if exists "Admin can manage heirs" on heirs;
create policy "Public can view heirs" on heirs for select using (true);
create policy "Admin can manage heirs" on heirs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin can manage distributions" on distributions;
create policy "Admin can manage distributions" on distributions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin can log activity" on activity_logs;
create policy "Admin can log activity" on activity_logs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Receipt storage bucket + policies (private, admin only)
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

drop policy if exists "Public can manage receipts storage" on storage.objects;
create policy "Public can manage receipts storage" on storage.objects
  for all to anon, authenticated
  using (bucket_id = 'receipts')
  with check (bucket_id = 'receipts');

-- Auto-create profile on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role)
  values (new.id, 'public')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
