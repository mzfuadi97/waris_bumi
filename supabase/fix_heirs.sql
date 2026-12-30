-- Restructure heirs into one shared object per person with Kai/Abah shares.
-- Merges duplicate rows (including renamed rows) and remaps distributions.
-- Run in Supabase SQL Editor after fix_admin.sql.

alter table public.heirs add column if not exists bank text;
alter table public.heirs add column if not exists no_rekening text;
alter table public.heirs add column if not exists porsi_kai numeric(5,2) default 0;
alter table public.heirs add column if not exists porsi_abah numeric(5,2) default 0;

do $migrate$
declare
  has_kelompok boolean;
  r record;
  keep_id uuid;
  kai_id uuid;
  abah_id uuid;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'heirs' and column_name = 'kelompok'
  ) into has_kelompok;

  if has_kelompok then
    execute 'update public.heirs
      set porsi_kai = case when kelompok = ''Kai'' then porsi_percent else porsi_kai end,
          porsi_abah = case when kelompok = ''Abah'' then porsi_percent else porsi_abah end';

    -- 1) Merge rows with the exact same name.
    for r in
      select nama from public.heirs group by nama having count(*) > 1
    loop
      select id into keep_id
      from public.heirs
      where nama = r.nama
      order by created_at nulls last, id
      limit 1;

      update public.distributions
      set penerima_id = keep_id
      where penerima_id in (
        select id from public.heirs where nama = r.nama and id <> keep_id
      );

      update public.heirs h
      set porsi_kai = a.porsi_kai,
          porsi_abah = a.porsi_abah,
          bank = coalesce(h.bank, a.bank),
          no_rekening = coalesce(h.no_rekening, a.no_rekening)
      from (
        select
          sum(porsi_kai) as porsi_kai,
          sum(porsi_abah) as porsi_abah,
          max(bank) as bank,
          max(no_rekening) as no_rekening
        from public.heirs
        where nama = r.nama
      ) a
      where h.id = keep_id;

      delete from public.heirs
      where nama = r.nama and id <> keep_id;
    end loop;

    -- 2) Pair renamed leftovers: Kai-only row + Abah-only row with same
    --    hubungan and porsi_unit. Keep the renamed Kai row.
    loop
      kai_id := null;
      abah_id := null;
      select k.id, a.id into kai_id, abah_id
      from public.heirs k
      join public.heirs a
        on a.hubungan = k.hubungan
       and a.porsi_unit = k.porsi_unit
      where k.porsi_kai > 0 and k.porsi_abah = 0
        and a.porsi_abah > 0 and a.porsi_kai = 0
      order by k.created_at nulls last, k.id, a.created_at nulls last, a.id
      limit 1;

      exit when kai_id is null or abah_id is null;

      update public.distributions
      set penerima_id = kai_id
      where penerima_id = abah_id;

      update public.heirs
      set porsi_abah = (select porsi_abah from public.heirs where id = abah_id)
      where id = kai_id;

      delete from public.heirs where id = abah_id;
    end loop;

    update public.heirs
    set porsi_abah = 4.86
    where nama = 'Anak perempuan 3' and porsi_abah = 0;

    alter table public.heirs drop column if exists kelompok;
    alter table public.heirs drop column if exists porsi_percent;
  end if;
end
$migrate$;

-- Fixed roster if table is empty (one object per person, Kai and Abah shares).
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

notify pgrst, 'reload schema';
