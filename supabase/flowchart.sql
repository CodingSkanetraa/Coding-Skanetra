-- Menambah jenis proyek "flowchart" (Editor Flowchart) ke tabel proyek.
-- Jalankan sekali di Supabase (SQL Editor). Aman diulang. Tidak mengubah data yang sudah ada.
--
-- Isi proyek flowchart berupa JSON: { "v": 1, "nodes": [...], "edges": [...] }
-- Batas ukuran (100 KB) dan batas 40 proyek per akun sama dengan proyek lainnya.

alter table public.proyek drop constraint if exists proyek_jenis_check;
alter table public.proyek
  add constraint proyek_jenis_check check (jenis in ('web', 'py', 'cpp', 'flowchart'));
