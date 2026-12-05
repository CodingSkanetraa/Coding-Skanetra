// Halaman jalur dan bab materi:
//   * tombol "Coba di editor" (membuka Editor Web dengan contoh kode dari bab),
//   * soal pemahaman pilihan ganda,
//   * penanda bab selesai (disimpan lewat CodeStorage, sehingga ikut ke akun bila sudah masuk),
//   * progres di halaman jalur dan tanda ✓ di daftar bab.
(() => {
  "use strict";
  const KUNCI_CONTOH = "codingskanetra-contoh";
  const kunciBab = (id) => "materi-" + id;

  function sudahSelesai(id) {
    try {
      const d = window.CodeStorage && window.CodeStorage.read(kunciBab(id));
      return Boolean(d && d.data && d.data.selesai);
    } catch (e) { return false; }
  }
  function catatSelesai(id, ya) {
    if (!window.CodeStorage) return false;
    if (ya) return window.CodeStorage.write(kunciBab(id), { selesai: true }).ok;
    window.CodeStorage.remove(kunciBab(id));
    return true;
  }

  // ---------- Coba di editor ----------
  function pasangCoba() {
    document.querySelectorAll("[data-coba]").forEach((tombol) => {
      tombol.addEventListener("click", () => {
        const ambil = (sel) => {
          if (!sel) return "";
          const e = document.querySelector(sel);
          return e ? e.textContent.replace(/\n$/, "") : "";
        };
        const isi = { html: ambil(tombol.dataset.html), css: ambil(tombol.dataset.css), js: ambil(tombol.dataset.js), dari: document.title.replace(/\s*\|.*$/, "") };
        try { sessionStorage.setItem(KUNCI_CONTOH, JSON.stringify(isi)); } catch (e) { /* tetap buka editor */ }
        location.href = "editor-html.html?bebas=1&contoh=1"; // ?bebas=1: lewati daftar proyek, editor terbuka langsung dengan contoh
      });
    });
  }

  // Diagram flowchart: "Coba di Editor Flowchart" mengirim data diagram (JSON di halaman) ke editor.
  function pasangCobaFlow() {
    document.querySelectorAll("[data-flow]").forEach((tombol) => {
      tombol.addEventListener("click", () => {
        const sumber = document.querySelector(tombol.dataset.flow);
        let isi = null;
        try { isi = JSON.parse(sumber ? sumber.textContent : "null"); } catch (e) { isi = null; }
        if (!isi) return;
        isi.dari = document.title.replace(/\s*\|.*$/, "");
        try { sessionStorage.setItem("codingskanetra-contoh-flow", JSON.stringify(isi)); } catch (e) { /* tetap buka editor */ }
        location.href = "editor-flowchart.html?bebas=1&contoh=1";
      });
    });
  }

  // Kode Python / C++: "Coba di editor" mengirim kode ke editor Python atau C++.
  function pasangCobaKode() {
    document.querySelectorAll("[data-kode-editor]").forEach((tombol) => {
      tombol.addEventListener("click", () => {
        const sumber = document.querySelector(tombol.dataset.kode);
        const kode = sumber ? sumber.textContent.replace(/\n$/, "") : "";
        if (!kode) return;
        const editor = tombol.dataset.kodeEditor === "cpp" ? "cpp" : "python";
        const isi = { kode: kode, mode: tombol.dataset.mode || "console", dari: document.title.replace(/\s*\|.*$/, "") };
        try { sessionStorage.setItem("codingskanetra-contoh-" + editor, JSON.stringify(isi)); } catch (e) { /* tetap buka editor */ }
        location.href = "editor-" + editor + ".html?bebas=1&contoh=1";
      });
    });
  }

  // ---------- Soal pemahaman ----------
  function pasangKuis() {
    document.querySelectorAll(".kuis").forEach((kotak, i) => {
      const benar = Number(kotak.dataset.benar);
      const nama = "kuis-" + i;
      kotak.querySelectorAll("input[type=radio]").forEach((r) => { r.name = nama; });
      const hasil = kotak.querySelector(".kuis-hasil");
      kotak.querySelector(".kuis-periksa").addEventListener("click", () => {
        const dipilih = kotak.querySelector("input:checked");
        kotak.querySelectorAll("label").forEach((l) => l.classList.remove("benar", "salah"));
        hasil.className = "kuis-hasil";
        if (!dipilih) { hasil.textContent = "Pilih satu jawaban dulu."; return; }
        const ok = Number(dipilih.value) === benar;
        dipilih.closest("label").classList.add(ok ? "benar" : "salah");
        if (!ok) {
          const lurus = kotak.querySelector('input[value="' + benar + '"]');
          if (lurus) lurus.closest("label").classList.add("benar");
        }
        hasil.classList.add(ok ? "benar" : "salah");
        hasil.textContent = (ok ? "Benar! " : "Belum tepat. ") + (kotak.dataset.penjelasan || "");
      });
    });
  }

  // ---------- Penanda selesai ----------
  function pasangSelesai() {
    const kotak = document.querySelector(".bab-selesai");
    if (!kotak) return;
    const id = kotak.dataset.bab;
    const tombol = kotak.querySelector(".selesai-tombol");
    const teks = kotak.querySelector("p");
    const gambar = () => {
      const s = sudahSelesai(id);
      kotak.classList.toggle("sudah", s);
      tombol.textContent = s ? "✓ Selesai (klik untuk membatalkan)" : "Tandai bab ini selesai";
      teks.textContent = s ? "Bab ini sudah kamu selesaikan. Lanjut ke bab berikutnya." : "Sudah paham? Tandai selesai supaya kemajuanmu tercatat.";
    };
    tombol.addEventListener("click", () => {
      const ok = catatSelesai(id, !sudahSelesai(id));
      if (!ok) teks.textContent = "Browser menolak menyimpan. Coba tutup mode privat.";
      else gambar();
    });
    gambar();
    window.addEventListener("cs:akun", gambar);
  }

  // ---------- Daftar bab dan progres ----------
  function pasangDaftar() {
    const daftar = document.querySelectorAll("[data-bab-id]");
    if (!daftar.length) return;
    const gambar = () => {
      let selesai = 0, total = 0;
      daftar.forEach((el) => {
        const id = el.dataset.babId;
        const s = sudahSelesai(id);
        if (el.dataset.babAktif !== "tidak") total++;
        if (s && el.dataset.babAktif !== "tidak") selesai++;
        const li = el.closest("li");
        if (li) li.classList.toggle("selesai", s);
        else el.classList.toggle("tuntas", s);
      });
      const teks = document.getElementById("jalur-teks");
      const bar = document.querySelector(".jalur-bar > span");
      if (teks) teks.textContent = selesai + " dari " + total + " bab selesai";
      if (bar) bar.style.width = (total ? Math.round(selesai * 100 / total) : 0) + "%";
    };
    gambar();
    window.addEventListener("cs:akun", gambar);
    window.addEventListener("storage", gambar);
  }

  function mulai() { pasangCoba(); pasangCobaFlow(); pasangCobaKode(); pasangKuis(); pasangSelesai(); pasangDaftar(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();
})();
