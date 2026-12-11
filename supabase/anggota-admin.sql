-- ============================================================================
-- Anggota (halaman pengelola): daftar akun, terakhir aktif, progres, dan lihat proyek (hanya baca)
-- ============================================================================
-- Jalankan sekali di Supabase: SQL Editor > New query > tempel > Run. Aman dijalankan ulang.
--
-- Yang ditambahkan:
--   * kolom profil.terakhir_aktif, diisi otomatis lewat catat_aktif() (paling sering sekali per 10 menit)
--   * admin_anggota_daftar()      : ringkasan semua akun (tanpa email dan tanpa password)
--   * admin_anggota_proyek(uuid)  : daftar proyek satu akun (nama, jenis, waktu)
--   * admin_anggota_proyek_isi(uuid): isi satu proyek, untuk dibaca saja
-- Semua fungsi admin_* menolak pemanggil yang bukan admin (adalah_admin()) dan tidak bisa mengubah data.
-- ============================================================================

alter table public.profil add column if not exists terakhir_aktif timestamptz;

-- ---------- Catat aktif -----------------------------------------------------------
create or replace function public.catat_aktif()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profil
     set terakhir_aktif = now()
   where id = (select auth.uid())
     and (terakhir_aktif is null or terakhir_aktif < now() - interval '10 minutes');
$$;

revoke all on function public.catat_aktif() from public, anon;
grant execute on function public.catat_aktif() to authenticated;

-- ---------- Daftar anggota ---------------------------------------------------------
create or replace function public.admin_anggota_daftar()
returns table (
  id              uuid,
  username        text,
  nama            text,
  kelas           text,
  anggota         boolean,
  admin           boolean,
  dibuat          timestamptz,
  terakhir_aktif  timestamptz,
  bab_selesai     integer,
  jumlah_proyek   integer
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not public.adalah_admin() then
    raise exception 'Khusus pengelola' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.username,
    p.nama,
    p.kelas,
    p.anggota,
    p.admin,
    p.dibuat,
    -- Bila belum pernah tercatat, pakai jejak terakhir dari proyek atau progres.
    greatest(
      p.terakhir_aktif,
      (select max(y.diubah) from public.proyek y where y.user_id = p.id),
      (select max(g.diubah) from public.progres g where g.user_id = p.id)
    ),
    (select count(*)::integer from public.progres g
      where g.user_id = p.id
        and g.kunci like 'kode:materi-%'
        and (g.data ->> 'nilai') like '%"selesai":true%'),
    (select count(*)::integer from public.proyek y where y.user_id = p.id)
  from public.profil p
  order by p.anggota desc, p.nama nulls last, p.username;
end;
$$;

-- ---------- Proyek satu akun (metadata) ------------------------------------------
create or replace function public.admin_anggota_proyek(p_user uuid)
returns table (id uuid, jenis text, nama text, dibuat timestamptz, diubah timestamptz)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not public.adalah_admin() then
    raise exception 'Khusus pengelola' using errcode = '42501';
  end if;

  return query
  select y.id, y.jenis, y.nama, y.dibuat, y.diubah
    from public.proyek y
   where y.user_id = p_user
   order by y.diubah desc;
end;
$$;

-- ---------- Isi satu proyek (hanya baca) ----------------------------------------
create or replace function public.admin_anggota_proyek_isi(p_id uuid)
returns table (id uuid, jenis text, nama text, isi jsonb, diubah timestamptz)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not public.adalah_admin() then
    raise exception 'Khusus pengelola' using errcode = '42501';
  end if;

  return query
  select y.id, y.jenis, y.nama, y.isi, y.diubah
    from public.proyek y
   where y.id = p_id;
end;
$$;

revoke all on function public.admin_anggota_daftar()            from public, anon;
revoke all on function public.admin_anggota_proyek(uuid)        from public, anon;
revoke all on function public.admin_anggota_proyek_isi(uuid)    from public, anon;
grant execute on function public.admin_anggota_daftar()         to authenticated;
grant execute on function public.admin_anggota_proyek(uuid)     to authenticated;
grant execute on function public.admin_anggota_proyek_isi(uuid) to authenticated;
