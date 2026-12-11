// Halaman pengelola: daftar anggota, keaktifan, dan proyek mereka. Semuanya hanya baca.
// Pemeriksaan hak akses yang sebenarnya ada di database (fungsi admin_* memeriksa adalah_admin()).
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const akun = () => window.CodingSkanetraAkun;
  const el = (tag, kelas, teks) => { const e = document.createElement(tag); if (kelas) e.className = kelas; if (teks != null) e.textContent = teks; return e; };
  const POLA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const HARI = 86400000;
  const JENIS = { web: "Web", py: "Python", cpp: "C++", flowchart: "Flowchart" };

  function pesan(t, galat) { const p = $("tg-pesan"); p.textContent = t || ""; p.hidden = !t; p.classList.toggle("galat", Boolean(galat)); }
  function tamu(judul, teks, tautan) {
    pesan("");
    const t = $("tg-tamu"); t.hidden = false; t.textContent = "";
    t.append(el("h2", "", judul), el("p", "", teks));
    if (tautan) { const a = el("a", "btn", tautan[0]); a.href = tautan[1]; t.appendChild(a); }
  }

  const waktu = (iso) => (iso ? new Date(iso).getTime() : NaN);
  function tanggal(iso, dgJam) {
    const t = waktu(iso);
    if (Number.isNaN(t)) return "";
    const o = { day: "numeric", month: "short", year: "numeric" };
    if (dgJam) { o.hour = "2-digit"; o.minute = "2-digit"; }
    try { return new Date(t).toLocaleString("id-ID", o); } catch (e) { return ""; }
  }
  function lalu(iso) {
    const t = waktu(iso);
    if (Number.isNaN(t)) return "Belum pernah";
    const s = Math.max(0, Date.now() - t);
    if (s < 5 * 60000) return "Baru saja";
    if (s < 3600000) return Math.floor(s / 60000) + " menit lalu";
    if (s < HARI) return Math.floor(s / 3600000) + " jam lalu";
    if (s < 30 * HARI) return Math.floor(s / HARI) + " hari lalu";
    return tanggal(iso);
  }
  const hariSejak = (iso) => { const t = waktu(iso); return Number.isNaN(t) ? Infinity : (Date.now() - t) / HARI; };

  async function panggil(nama, isi) {
    const r = await akun().minta("/rest/v1/rpc/" + nama, { metode: "POST", body: isi || {} });
    if (r.status === 404) throw new Error("Fungsi belum ada. Jalankan supabase/anggota-admin.sql di Supabase.");
    if (r.status === 401 || r.status === 403) throw new Error("Akses ditolak. Masuk lagi sebagai pengelola.");
    if (!r.ok || !Array.isArray(r.data)) throw new Error("Data belum bisa dimuat (kode " + r.status + ").");
    return r.data;
  }

  let semua = [];

  function status(x) {
    if (x.admin) return "Pengelola";
    return x.anggota ? "Anggota" : "Akun biasa";
  }

  function gambarRingkas() {
    const d = $("ag-ringkas"); d.textContent = "";
    const angka = [
      ["Akun terdaftar", semua.length],
      ["Anggota", semua.filter((x) => x.anggota).length],
      ["Aktif 7 hari", semua.filter((x) => hariSejak(x.terakhir_aktif) <= 7).length],
      ["Belum pernah aktif", semua.filter((x) => !x.terakhir_aktif).length]
    ];
    angka.forEach(([label, n]) => { const w = el("div", "ag-stat"); w.append(el("dt", "", label), el("dd", "", String(n))); d.appendChild(w); });
  }

  function disaring() {
    const q = $("ag-cari").value.trim().toLowerCase();
    const f = $("ag-saring").value;
    return semua.filter((x) => {
      if (q && !((x.nama || "") + " " + x.username + " " + (x.kelas || "")).toLowerCase().includes(q)) return false;
      if (f === "anggota") return x.anggota;
      if (f === "7") return hariSejak(x.terakhir_aktif) <= 7;
      if (f === "30") return Boolean(x.terakhir_aktif) && hariSejak(x.terakhir_aktif) > 30;
      if (f === "belum") return !x.terakhir_aktif;
      return true;
    });
  }

  function gambarTabel() {
    const isi = $("ag-isi"); isi.textContent = "";
    const daftar = disaring();
    $("ag-kosong").hidden = daftar.length > 0;
    daftar.forEach((x) => {
      const tr = el("tr");
      const sel = el("td", "ag-orang");
      sel.append(el("strong", "", x.nama || "(nama belum diisi)"), el("small", "", "@" + x.username + (x.kelas ? " · " + x.kelas : "")));
      const st = el("td"); st.appendChild(el("span", "ag-status" + (x.anggota || x.admin ? " aktif" : ""), status(x)));
      const jam = el("td", hariSejak(x.terakhir_aktif) <= 7 ? "ag-baru" : "ag-lama", lalu(x.terakhir_aktif));
      if (x.terakhir_aktif) jam.title = tanggal(x.terakhir_aktif, true);
      const aksi = el("td"); const b = el("button", "ag-lihat", "Lihat"); b.type = "button";
      b.setAttribute("aria-label", "Lihat detail " + (x.nama || "@" + x.username));
      b.addEventListener("click", () => detail(x));
      aksi.appendChild(b);
      tr.append(sel, st, jam, el("td", "ag-angka", String(x.bab_selesai || 0)), el("td", "ag-angka", String(x.jumlah_proyek || 0)), aksi);
      isi.appendChild(tr);
    });
  }

  function tutupBaca() { $("ag-baca").hidden = true; $("ag-b-kode").textContent = ""; $("ag-b-tab").textContent = ""; }

  async function detail(x) {
    if (!POLA_ID.test(x.id)) return;
    const d = $("ag-detail"); d.hidden = false; tutupBaca();
    $("ag-d-judul").textContent = x.nama || "@" + x.username;
    $("ag-d-sub").textContent = "@" + x.username + " · " + status(x) + (x.kelas ? " · " + x.kelas : "") +
      " · bergabung " + tanggal(x.dibuat) + " · terakhir aktif " + (x.terakhir_aktif ? tanggal(x.terakhir_aktif, true) : "belum pernah");
    const p = $("ag-d-pesan"), ul = $("ag-d-proyek"); ul.textContent = ""; p.classList.remove("galat"); p.textContent = "Memuat proyek…";
    d.scrollIntoView({ block: "nearest" });
    try {
      const daftar = await panggil("admin_anggota_proyek", { p_user: x.id });
      p.textContent = daftar.length ? "" : "Belum ada proyek tersimpan.";
      daftar.forEach((pr) => {
        if (!POLA_ID.test(String(pr.id))) return;
        const li = el("li", "ag-p");
        const info = el("div", "ag-p-info");
        info.append(el("strong", "", String(pr.nama || "Tanpa nama")), el("small", "", (JENIS[pr.jenis] || "Proyek") + " · diubah " + lalu(pr.diubah)));
        const b = el("button", "ag-lihat", "Lihat kode"); b.type = "button";
        b.addEventListener("click", () => baca(pr, b));
        li.append(info, b); ul.appendChild(li);
      });
    } catch (e) { p.textContent = e.message; p.classList.add("galat"); }
  }

  // Bagian-bagian teks yang bisa dibaca dari isi proyek menurut jenisnya.
  function bagian(jenis, isi) {
    const s = (v) => (typeof v === "string" ? v : "");
    if (!isi || typeof isi !== "object") return [["Isi", "(kosong)"]];
    if (jenis === "web") return [["HTML", s(isi.h)], ["CSS", s(isi.c)], ["JavaScript", s(isi.s)]];
    if (jenis === "py") {
      const hasil = [];
      if (typeof isi.c === "string") hasil.push(["Console", isi.c]);
      if (typeof isi.v === "string") hasil.push(["Visual", isi.v]);
      if (!hasil.length && typeof isi.k === "string") hasil.push([isi.m === "visual" ? "Visual" : "Console", isi.k]);
      return hasil.length ? hasil : [["Python", "(kosong)"]];
    }
    if (jenis === "cpp") return [["C++", s(isi.k)]];
    if (jenis === "flowchart") {
      const n = Array.isArray(isi.nodes) ? isi.nodes : [], e = Array.isArray(isi.edges) ? isi.edges : [];
      const teks = n.map((x, i) => (i + 1) + ". [" + String((x && x.type) || "?") + "] " + String((x && x.text) || "").replace(/\s+/g, " ")).join("\n");
      return [["Ringkasan", n.length + " bentuk, " + e.length + " panah\n\n" + teks]];
    }
    return [["Isi", JSON.stringify(isi, null, 2)]];
  }

  async function baca(pr, tombol) {
    tombol.disabled = true;
    const p = $("ag-d-pesan"); p.classList.remove("galat"); p.textContent = "";
    try {
      const baris = (await panggil("admin_anggota_proyek_isi", { p_id: pr.id }))[0];
      if (!baris) { p.textContent = "Proyek tidak ditemukan."; return; }
      const bagi = bagian(baris.jenis, baris.isi);
      $("ag-b-judul").textContent = (JENIS[baris.jenis] || "Proyek") + ": " + (baris.nama || "Tanpa nama");
      const tab = $("ag-b-tab"); tab.textContent = "";
      const tampil = (i) => {
        $("ag-b-kode").textContent = bagi[i][1] || "(kosong)";
        [...tab.children].forEach((b, k) => b.setAttribute("aria-selected", k === i ? "true" : "false"));
      };
      bagi.forEach(([nama], i) => {
        const b = el("button", "ag-tab-b", nama); b.type = "button"; b.setAttribute("role", "tab");
        b.addEventListener("click", () => tampil(i)); tab.appendChild(b);
      });
      tab.hidden = bagi.length < 2;
      tampil(0);
      $("ag-baca").hidden = false;
      $("ag-baca").scrollIntoView({ block: "nearest" });
    } catch (e) { p.textContent = e.message; p.classList.add("galat"); }
    finally { tombol.disabled = false; }
  }

  async function mulai() {
    const a = akun();
    if (!a || !a.tersedia) { tamu("Fitur akun belum aktif", "Hubungi pengelola.", null); return; }
    try { await a.siap; } catch (e) { /* lanjut sebagai tamu */ }
    if (!a.pengguna()) { tamu("Masuk dulu", "Halaman ini khusus pengelola.", ["Masuk", "login.html?next=admin-anggota"]); return; }
    try {
      const r = await a.minta("/rest/v1/profil?select=admin&id=eq." + encodeURIComponent((a.pengguna() || {}).id || "") + "&limit=1");
      const p = r.ok && Array.isArray(r.data) ? r.data[0] : null;
      if (!p) { pesan("Akunmu belum bisa diperiksa. Muat ulang halaman ini.", true); return; }
      if (p.admin !== true) { tamu("Khusus pengelola", "Akunmu tidak punya akses ke halaman ini.", ["Kembali", "../index.html"]); return; }
    } catch (e) { pesan((e && e.message) || "Akunmu belum bisa diperiksa.", true); return; }
    $("ag-cari").addEventListener("input", gambarTabel);
    $("ag-saring").addEventListener("change", gambarTabel);
    $("ag-d-tutup").addEventListener("click", () => { $("ag-detail").hidden = true; tutupBaca(); });
    try {
      semua = await panggil("admin_anggota_daftar");
      pesan(""); $("tg-isi").hidden = false;
      gambarRingkas(); gambarTabel();
    } catch (e) { pesan(e.message, true); }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();
})();
