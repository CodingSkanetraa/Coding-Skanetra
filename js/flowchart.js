// Editor Flowchart: kanvas SVG tanpa library.
// Model data: { nodes: [{id, type, x, y, w, h, text}], edges: [{id, from, fromPort, to, toPort, label}] }
// Aturan ukuran: posisi kelipatan 10, lebar dan tinggi kelipatan 20, sehingga titik tengah bentuk selalu jatuh di grid
// dan bentuk yang berbeda ukuran tetap lurus bila ditumpuk. Grid bisa dimatikan; tahan Alt untuk melepas sementara.
(() => {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const SNAP = 10;
  const FONT = '14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const LH = 18;
  const KUNCI = "flowchart";
  const KUNCI_GRID = "codingskanetra-flowchart-grid";
  const JENIS = {
    mulai: { w: 140, h: 40, teks: "Mulai", fill: "#d7f5e3" },
    proses: { w: 140, h: 60, teks: "Proses", fill: "#e3edff" },
    keputusan: { w: 160, h: 100, teks: "Kondisi?", fill: "#fff1c2" },
    io: { w: 160, h: 60, teks: "Input/Output", fill: "#fde2ec" },
    konektor: { w: 40, h: 40, teks: "A", fill: "#ececec" }
  };
  const PAL_EDITOR = { stroke: "#334155", teks: "#0f172a", garis: "var(--text)", latar: "var(--surface)" };
  const PAL_EKSPOR = { stroke: "#334155", teks: "#0f172a", garis: "#334155", latar: "#ffffff" };

  const $ = (id) => document.getElementById(id);
  const stage = $("fc-stage"), svg = $("fc-svg"), vp = $("fc-vp");
  const gEdge = $("fc-garis"), gNode = $("fc-bentuk"), gTemp = $("fc-sementara");
  const status = $("fc-status"), zoomTeks = $("fc-zoom"), kosong = $("fc-kosong"), tombolGrid = $("fc-grid");
  if (!svg) return;

  // ---------- Keadaan ----------
  let M = { nodes: [], edges: [] };
  let pilih = null; // { jenis: "n" | "e", id }
  let view = { x: 0, y: 0, k: 1 };
  let snapAktif = true;
  try { snapAktif = localStorage.getItem(KUNCI_GRID) !== "0"; } catch (e) { /* abaikan */ }
  let riwayat = [], posisiRiwayat = -1;
  let drag = null, editor = null, tapTerakhir = null, altTahan = false;
  const jari = new Map();
  let pinch = null;
  let simpanTimer = null;
  let modeContoh = false; // contoh dari materi: belum disimpan otomatis supaya diagram tersimpan milikmu tidak tertimpa
  const KUNCI_CONTOH = "codingskanetra-contoh-flow";

  // ---------- Util ----------
  const kunci = (n) => JSON.stringify(n);
  function el(tag, atribut, induk) {
    const e = document.createElementNS(NS, tag);
    if (atribut) for (const k in atribut) e.setAttribute(k, atribut[k]);
    if (induk) induk.appendChild(e);
    return e;
  }
  const klem = (v, a, b) => Math.max(a, Math.min(b, v));
  const lantai = (v) => (snapAktif !== altTahan ? Math.round(v / SNAP) * SNAP : Math.round(v));
  const ukuranLantai = (v) => (snapAktif !== altTahan ? Math.round(v / 20) * 20 : Math.round(v / 2) * 2);
  const cariNode = (id) => M.nodes.find((n) => n.id === id);
  const cariEdge = (id) => M.edges.find((e) => e.id === id);
  let hitungId = 1;
  const idBaru = (awalan) => awalan + hitungId++;
  function setelOlahId() {
    let maks = 0;
    for (const x of M.nodes.concat(M.edges)) { const m = /(\d+)$/.exec(x.id); if (m) maks = Math.max(maks, +m[1]); }
    hitungId = maks + 1;
  }
  let toastTimer = null;
  function pesan(teks) {
    if (!status) return;
    clearTimeout(toastTimer);
    if (!teks) { status.hidden = true; return; }
    status.textContent = teks;
    status.hidden = false;
    toastTimer = setTimeout(() => { status.hidden = true; }, teks.length > 70 ? 7000 : 3500);
  }

  // ---------- Ukur dan bungkus teks ----------
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = FONT;
  function bungkus(teks, lebar) {
    const baris = [];
    for (const para of String(teks).split("\n")) {
      let cur = "";
      for (const kata of para.split(/\s+/).filter(Boolean)) {
        let k = kata;
        const coba = cur ? cur + " " + k : k;
        if (ctx.measureText(coba).width <= lebar) { cur = coba; continue; }
        if (cur) { baris.push(cur); cur = ""; }
        while (k.length > 1 && ctx.measureText(k).width > lebar) {
          let i = k.length - 1;
          while (i > 1 && ctx.measureText(k.slice(0, i)).width > lebar) i--;
          baris.push(k.slice(0, i));
          k = k.slice(i);
        }
        cur = k;
      }
      baris.push(cur);
    }
    return baris;
  }
  function lebarTeks(n) {
    switch (n.type) {
      case "keputusan": return n.w * 0.56;
      case "io": return n.w - 60;
      case "mulai": return n.w - 32;
      case "konektor": return n.w - 10;
      default: return n.w - 20;
    }
  }
  const barisNode = (n) => bungkus(n.text, Math.max(10, lebarTeks(n)));
  function sesuaikanTinggi(n) {
    if (n.type === "konektor") return;
    const jml = barisNode(n).length;
    const butuh = n.type === "keputusan" ? (jml * LH) / 0.5 + 16 : jml * LH + 20;
    if (butuh > n.h) n.h = Math.ceil(butuh / 20) * 20;
  }

  // ---------- Geometri ----------
  const PORT = ["t", "r", "b", "l"];
  function titikPort(n, p) {
    const geser = n.type === "io" ? 10 : 0;
    switch (p) {
      case "t": return { x: n.x + n.w / 2, y: n.y, dx: 0, dy: -1 };
      case "b": return { x: n.x + n.w / 2, y: n.y + n.h, dx: 0, dy: 1 };
      case "l": return { x: n.x + geser, y: n.y + n.h / 2, dx: -1, dy: 0 };
      default: return { x: n.x + n.w - geser, y: n.y + n.h / 2, dx: 1, dy: 0 };
    }
  }
  function portTerdekat(n, x, y) {
    let terbaik = "t", jarak = Infinity;
    for (const p of PORT) {
      const t = titikPort(n, p);
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < jarak) { jarak = d; terbaik = p; }
    }
    return terbaik;
  }
  function rute(p0, p1) {
    const G = 24;
    const s = { x: p0.x + p0.dx * G, y: p0.y + p0.dy * G };
    const e = { x: p1.x + p1.dx * G, y: p1.y + p1.dy * G };
    const v0 = p0.dy !== 0, v1 = p1.dy !== 0;
    let t;
    if (!v0 && v1) {
      if ((p1.x - p0.x) * p0.dx > 0 && (p0.y - p1.y) * p1.dy > 0) t = [p0, { x: p1.x, y: p0.y }, p1];
      else t = [p0, s, { x: s.x, y: e.y }, e, p1];
    } else if (v0 && !v1) {
      if ((p1.y - p0.y) * p0.dy > 0 && (p0.x - p1.x) * p1.dx > 0) t = [p0, { x: p0.x, y: p1.y }, p1];
      else t = [p0, s, { x: e.x, y: s.y }, e, p1];
    } else if (v0 && v1) {
      if (p0.dy === p1.dy) {
        const ym = p0.dy > 0 ? Math.max(s.y, e.y) : Math.min(s.y, e.y);
        t = [p0, { x: p0.x, y: ym }, { x: p1.x, y: ym }, p1];
      } else if ((p1.y - p0.y) * p0.dy > 12) {
        const ym = (p0.y + p1.y) / 2;
        t = [p0, { x: p0.x, y: ym }, { x: p1.x, y: ym }, p1];
      } else {
        const xo = Math.max(s.x, e.x) + 80;
        t = [p0, s, { x: xo, y: s.y }, { x: xo, y: e.y }, e, p1];
      }
    } else {
      if (p0.dx === p1.dx) {
        const xm = p0.dx > 0 ? Math.max(s.x, e.x) : Math.min(s.x, e.x);
        t = [p0, { x: xm, y: p0.y }, { x: xm, y: p1.y }, p1];
      } else if ((p1.x - p0.x) * p0.dx > 12) {
        const xm = (p0.x + p1.x) / 2;
        t = [p0, { x: xm, y: p0.y }, { x: xm, y: p1.y }, p1];
      } else {
        const yo = Math.max(s.y, e.y) + 80;
        t = [p0, s, { x: s.x, y: yo }, { x: e.x, y: yo }, e, p1];
      }
    }
    return rapikan(t);
  }
  function rapikan(t) {
    const a = [];
    for (const p of t) {
      const q = a[a.length - 1];
      if (q && Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) < 0.01) continue;
      a.push({ x: p.x, y: p.y });
    }
    const b = [a[0]];
    for (let i = 1; i < a.length - 1; i++) {
      const p = b[b.length - 1], c = a[i], n = a[i + 1];
      const lurus = (Math.abs(p.x - c.x) < 0.01 && Math.abs(c.x - n.x) < 0.01) || (Math.abs(p.y - c.y) < 0.01 && Math.abs(c.y - n.y) < 0.01);
      if (!lurus) b.push(c);
    }
    if (a.length > 1) b.push(a[a.length - 1]);
    return b;
  }
  function dPath(pts, r) {
    let d = "M" + pts[0].x + " " + pts[0].y;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      d += " L" + (b.x + ((a.x - b.x) / l1) * rr) + " " + (b.y + ((a.y - b.y) / l1) * rr);
      d += " Q" + b.x + " " + b.y + " " + (b.x + ((c.x - b.x) / l2) * rr) + " " + (b.y + ((c.y - b.y) / l2) * rr);
    }
    const z = pts[pts.length - 1];
    return d + " L" + z.x + " " + z.y;
  }
  function ruteEdge(e) {
    const a = cariNode(e.from), b = cariNode(e.to);
    if (!a || !b) return null;
    return rute(titikPort(a, e.fromPort), titikPort(b, e.toPort));
  }
  function titikLabel(pts) {
    let terbaik = 0, panjang = -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      if (l > panjang) { panjang = l; terbaik = i; }
    }
    const a = pts[terbaik], b = pts[terbaik + 1];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  // ---------- Menggambar ----------
  function bangunNode(n, P, interaktif) {
    const g = el("g", { "class": "fc-node" + (interaktif && pilih && pilih.jenis === "n" && pilih.id === n.id ? " sel" : ""), "data-kind": "n", "data-id": n.id });
    const f = JENIS[n.type] || JENIS.proses;
    const dasar = { "class": "fc-bentuk", fill: f.fill, stroke: P.stroke, "stroke-width": 2, "stroke-linejoin": "round" };
    const { x, y, w, h } = n;
    if (n.type === "mulai") el("rect", Object.assign({ x, y, width: w, height: h, rx: h / 2 }, dasar), g);
    else if (n.type === "keputusan") el("polygon", Object.assign({ points: [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]].join(" ") }, dasar), g);
    else if (n.type === "io") el("polygon", Object.assign({ points: [[x + 20, y], [x + w, y], [x + w - 20, y + h], [x, y + h]].join(" ") }, dasar), g);
    else if (n.type === "konektor") el("ellipse", Object.assign({ cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 }, dasar), g);
    else el("rect", Object.assign({ x, y, width: w, height: h, rx: 4 }, dasar), g);

    const baris = barisNode(n);
    const t = el("text", { x: x + w / 2, "text-anchor": "middle", fill: P.teks, "pointer-events": "none" }, g);
    t.style.font = FONT;
    const y0 = y + h / 2 - ((baris.length - 1) * LH) / 2;
    baris.forEach((b, i) => {
      const ts = el("tspan", { x: x + w / 2, y: y0 + i * LH, "dominant-baseline": "central" }, t);
      ts.textContent = b;
    });
    if (interaktif) {
      for (const p of PORT) {
        const q = titikPort(n, p);
        el("circle", { "class": "fc-port", "data-kind": "p", "data-id": n.id, "data-port": p, cx: q.x, cy: q.y, r: 7 }, g);
      }
      if (pilih && pilih.jenis === "n" && pilih.id === n.id) {
        el("rect", { "class": "fc-ukur", "data-kind": "r", "data-id": n.id, x: x + w - 5, y: y + h - 5, width: 10, height: 10, rx: 2 }, g);
      }
    }
    return g;
  }
  function bangunEdge(e, P, interaktif) {
    const pts = ruteEdge(e);
    if (!pts) return null;
    const dipilih = interaktif && pilih && pilih.jenis === "e" && pilih.id === e.id;
    const g = el("g", { "class": "fc-edge" + (dipilih ? " sel" : ""), "data-kind": "e", "data-id": e.id });
    const d = dPath(pts, 8);
    if (interaktif) el("path", { "class": "fc-hit", d }, g);
    el("path", { "class": "fc-garis-nampak", d, fill: "none", stroke: P.garis, "stroke-width": 2, "stroke-linecap": "round" }, g);
    const z = pts[pts.length - 1], a = pts[pts.length - 2];
    const L = Math.hypot(z.x - a.x, z.y - a.y) || 1;
    const ux = (z.x - a.x) / L, uy = (z.y - a.y) / L;
    const bx = z.x - ux * 11, by = z.y - uy * 11;
    el("polygon", { "class": "fc-panah", points: [[z.x, z.y], [bx - uy * 5.5, by + ux * 5.5], [bx + uy * 5.5, by - ux * 5.5]].join(" "), fill: P.garis, stroke: P.garis, "stroke-width": 1, "stroke-linejoin": "round" }, g);
    if (e.label) {
      const m = titikLabel(pts);
      const t = el("text", { x: m.x, y: m.y, "text-anchor": "middle", "dominant-baseline": "central", fill: P.garis, stroke: P.latar, "stroke-width": 6, "paint-order": "stroke", "stroke-linejoin": "round", "pointer-events": interaktif ? "auto" : "none" }, g);
      t.style.font = "600 13px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
      t.textContent = e.label;
    }
    return g;
  }
  function gambar() {
    gEdge.replaceChildren();
    gNode.replaceChildren();
    for (const e of M.edges) { const g = bangunEdge(e, PAL_EDITOR, true); if (g) gEdge.appendChild(g); }
    for (const n of M.nodes) gNode.appendChild(bangunNode(n, PAL_EDITOR, true));
    kosong.hidden = M.nodes.length > 0;
    perbaruiAlat();
  }
  function terapkanView() {
    vp.setAttribute("transform", "translate(" + view.x + " " + view.y + ") scale(" + view.k + ")");
    stage.style.backgroundSize = 20 * view.k + "px " + 20 * view.k + "px";
    stage.style.backgroundPosition = view.x + "px " + view.y + "px";
    zoomTeks.textContent = Math.round(view.k * 100) + "%";
    posisiGelembung();
  }
  function perbaruiAlat() {
    const adaPilih = !!pilih;
    const q = (a) => document.querySelector('[data-aksi="' + a + '"]');
    q("edit").disabled = !adaPilih;
    q("hapus").disabled = !adaPilih;
    q("duplikat").disabled = !(pilih && pilih.jenis === "n");
    q("urungkan").disabled = posisiRiwayat <= 0;
    q("ulangi").disabled = posisiRiwayat >= riwayat.length - 1;
    stage.classList.toggle("fc-grid-on", snapAktif);
    tombolGrid.setAttribute("aria-pressed", String(snapAktif));
    const dup = document.querySelector('#fc-gelembung [data-aksi="duplikat"]');
    if (dup) dup.hidden = !(pilih && pilih.jenis === "n");
    posisiGelembung();
  }
  // Gelembung aksi melayang di dekat bentuk atau panah yang dipilih.
  const gelembung = $("fc-gelembung");
  function posisiGelembung() {
    if (!gelembung) return;
    const elPilih = pilih && !editor ? (gNode.querySelector(".fc-node.sel") || gEdge.querySelector(".fc-edge.sel")) : null;
    if (!elPilih) { gelembung.hidden = true; return; }
    gelembung.hidden = false;
    const r = stage.getBoundingClientRect(), t = elPilih.getBoundingClientRect();
    const lebar = gelembung.offsetWidth, tinggi = gelembung.offsetHeight;
    let x = t.left + t.width / 2 - r.left;
    x = Math.max(lebar / 2 + 8, Math.min(r.width - lebar / 2 - 8, x));
    let y = t.top - r.top - tinggi - 12;
    if (y < 52) y = t.bottom - r.top + 12;
    y = Math.max(8, Math.min(r.height - tinggi - 90, y));
    gelembung.style.left = x + "px";
    gelembung.style.top = y + "px";
  }

  // ---------- Riwayat dan simpan ----------
  function catat() {
    const s = kunci(M);
    if (riwayat[posisiRiwayat] === s) return;
    riwayat = riwayat.slice(0, posisiRiwayat + 1);
    riwayat.push(s);
    if (riwayat.length > 100) riwayat.shift();
    posisiRiwayat = riwayat.length - 1;
    jadwalSimpan();
    perbaruiAlat();
  }
  function pulihkan(i) {
    posisiRiwayat = i;
    M = JSON.parse(riwayat[i]);
    if (pilih && !(pilih.jenis === "n" ? cariNode(pilih.id) : cariEdge(pilih.id))) pilih = null;
    gambar();
    jadwalSimpan();
  }
  // Bila sebuah proyek di akun sedang terbuka, js/proyek.js yang menyimpannya (ke database); salinan di browser tidak diubah.
  const proyekAktif = () => document.documentElement.classList.contains("proyek-aktif");
  function simpanEksplisit() { modeContoh = false; simpan(true); }
  function jadwalSimpan() {
    if (proyekAktif()) return;
    if (modeContoh) { pesan("Contoh dari materi, belum tersimpan. Tekan Simpan untuk menyimpannya."); return; }
    clearTimeout(simpanTimer);
    simpanTimer = setTimeout(() => simpan(false), 1000);
  }
  function simpan(tampil) {
    clearTimeout(simpanTimer);
    if (proyekAktif()) return;
    if (!window.CodeStorage) { pesan("Penyimpanan tidak tersedia"); return; }
    const r = window.CodeStorage.write(KUNCI, { v: 1, nodes: M.nodes, edges: M.edges });
    if (!r.ok) pesan("Gagal menyimpan: " + r.reason);
    else if (tampil === true) pesan("Tersimpan di browser ini");
  }
  // Mengisi model dari data tersimpan (salinan browser atau proyek di akun); data yang tidak cocok diabaikan.
  function isiModel(d) {
    if (!d || !Array.isArray(d.nodes) || !Array.isArray(d.edges)) return false;
    const nodes = d.nodes
      .filter((n) => n && JENIS[n.type] && typeof n.id === "string" && [n.x, n.y, n.w, n.h].every((v) => typeof v === "number" && isFinite(v)))
      .map((n) => ({ id: n.id, type: n.type, x: n.x, y: n.y, w: Math.max(40, n.w), h: Math.max(40, n.h), text: String(n.text == null ? "" : n.text).slice(0, 300) }));
    const ada = new Set(nodes.map((n) => n.id));
    const edges = d.edges
      .filter((e) => e && typeof e.id === "string" && ada.has(e.from) && ada.has(e.to) && PORT.includes(e.fromPort) && PORT.includes(e.toPort))
      .map((e) => ({ id: e.id, from: e.from, fromPort: e.fromPort, to: e.to, toPort: e.toPort, label: String(e.label || "").slice(0, 60) }));
    M = { nodes, edges };
    return true;
  }
  function muat() {
    // Dibuka dari daftar proyek (?p= atau ?baru=): isinya datang dari proyek, jadi jangan tampilkan salinan browser dulu.
    const dariProyek = /[?&](p|baru)=/.test(location.search);
    // Contoh dari materi (?contoh=1): diagram dikirim lewat sessionStorage oleh js/materi-bab.js.
    let contoh = null;
    if (/[?&]contoh=1/.test(location.search)) {
      try { contoh = JSON.parse(sessionStorage.getItem(KUNCI_CONTOH) || "null"); sessionStorage.removeItem(KUNCI_CONTOH); } catch (e) { contoh = null; }
    }
    if (contoh && isiModel(contoh)) {
      modeContoh = true;
      pesan("Contoh dari \"" + String(contoh.dari || "materi").slice(0, 60) + "\" dimuat. Belum tersimpan: tekan Simpan kalau mau menyimpannya.");
      try { history.replaceState(null, "", location.pathname + "?bebas=1"); } catch (e) { /* abaikan */ }
    } else {
      try {
        const item = !dariProyek && window.CodeStorage && window.CodeStorage.read(KUNCI);
        if (item) isiModel(item.data);
      } catch (e) { /* mulai kosong */ }
    }
    setelOlahId();
    riwayat = [kunci(M)];
    posisiRiwayat = 0;
    gambar();
    pas();
  }

  // ---------- Aksi pada diagram ----------
  function pusatLayar() {
    const r = svg.getBoundingClientRect();
    return { x: (r.width / 2 - view.x) / view.k, y: ((r.height - 40) / 2 - view.y) / view.k };
  }
  function bentrok(x, y, w, h, kecuali) {
    return M.nodes.some((n) => n.id !== kecuali && x < n.x + n.w + 20 && x + w + 20 > n.x && y < n.y + n.h + 20 && y + h + 20 > n.y);
  }
  function tambah(jenis, titik) {
    const f = JENIS[jenis];
    const n = { id: idBaru("n"), type: jenis, x: 0, y: 0, w: f.w, h: f.h, text: f.teks };
    const asal = !titik && pilih && pilih.jenis === "n" ? cariNode(pilih.id) : null;
    let sambung = null;
    if (asal) {
      const bawah = { x: Math.round((asal.x + (asal.w - n.w) / 2) / SNAP) * SNAP, y: asal.y + asal.h + 60, dari: "b", ke: "t" };
      const kanan = { x: asal.x + asal.w + 60, y: Math.round((asal.y + (asal.h - n.h) / 2) / SNAP) * SNAP, dari: "r", ke: "l" };
      for (const c of [bawah, kanan]) {
        const dipakai = M.edges.some((e) => e.from === asal.id && e.fromPort === c.dari);
        if (!dipakai && !bentrok(c.x, c.y, n.w, n.h)) { n.x = c.x; n.y = c.y; sambung = c; break; }
      }
    }
    if (!sambung) {
      const c = titik || pusatLayar();
      n.x = Math.round((c.x - n.w / 2) / SNAP) * SNAP;
      n.y = Math.round((c.y - n.h / 2) / SNAP) * SNAP;
      while (bentrok(n.x, n.y, n.w, n.h)) { n.x += 20; n.y += 20; }
    }
    tandaiBantuan();
    M.nodes.push(n);
    if (sambung) {
      let label = "";
      if (asal.type === "keputusan") label = M.edges.some((e) => e.from === asal.id && e.label === "Ya") ? "Tidak" : "Ya";
      M.edges.push({ id: idBaru("e"), from: asal.id, fromPort: sambung.dari, to: n.id, toPort: sambung.ke, label });
    }
    pilih = { jenis: "n", id: n.id };
    catat();
    gambar();
    pastikanTerlihat(n);
    if (window.matchMedia("(pointer: fine)").matches) mulaiEdit();
  }
  function pastikanTerlihat(n) {
    const r = svg.getBoundingClientRect();
    const kiri = n.x * view.k + view.x, atas = n.y * view.k + view.y;
    const kanan = (n.x + n.w) * view.k + view.x, bawah = (n.y + n.h) * view.k + view.y;
    let dx = 0, dy = 0;
    if (kiri < 20) dx = 20 - kiri; else if (kanan > r.width - 20) dx = r.width - 20 - kanan;
    if (atas < 64) dy = 64 - atas; else if (bawah > r.height - 100) dy = r.height - 100 - bawah;
    if (dx || dy) { view.x += dx; view.y += dy; terapkanView(); }
  }
  function hapusPilihan() {
    if (!pilih) return;
    if (pilih.jenis === "n") {
      M.nodes = M.nodes.filter((n) => n.id !== pilih.id);
      M.edges = M.edges.filter((e) => e.from !== pilih.id && e.to !== pilih.id);
    } else {
      M.edges = M.edges.filter((e) => e.id !== pilih.id);
    }
    pilih = null;
    catat();
    gambar();
  }
  function duplikat() {
    if (!pilih || pilih.jenis !== "n") return;
    const a = cariNode(pilih.id);
    const n = Object.assign({}, a, { id: idBaru("n"), x: a.x + 20, y: a.y + 20 });
    M.nodes.push(n);
    pilih = { jenis: "n", id: n.id };
    catat();
    gambar();
  }
  function ubahSkala(faktor, px, py) {
    const r = svg.getBoundingClientRect();
    if (px === undefined) { px = r.width / 2; py = r.height / 2; }
    const k = klem(view.k * faktor, 0.25, 3);
    const wx = (px - view.x) / view.k, wy = (py - view.y) / view.k;
    view.k = k;
    view.x = px - wx * k;
    view.y = py - wy * k;
    terapkanView();
  }
  function kotakIsi() {
    if (!M.nodes.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of M.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); }
    for (const e of M.edges) {
      const p = ruteEdge(e);
      if (p) for (const t of p) { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x); y1 = Math.max(y1, t.y); }
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function pas() {
    const r = svg.getBoundingClientRect();
    const b = kotakIsi();
    if (!b || !r.width) { view = { x: r.width ? r.width / 2 : 200, y: 80, k: 1 }; terapkanView(); return; }
    const atas = 56, bawah = 92;
    const k = klem(Math.min((r.width - 60) / b.w, (r.height - atas - bawah - 20) / b.h), 0.25, 1);
    view.k = k;
    view.x = (r.width - b.w * k) / 2 - b.x * k;
    view.y = atas + (r.height - atas - bawah - b.h * k) / 2 - b.y * k;
    terapkanView();
  }
  function contoh() {
    if (M.nodes.length && !confirm("Contoh akan menggantikan isi kanvas saat ini. Lanjutkan? (Kamu masih bisa menekan Urungkan.)")) return;
    const N = (id, type, x, y, text, w, h) => ({ id, type, x, y, w: w || JENIS[type].w, h: h || JENIS[type].h, text });
    const E = (id, from, fromPort, to, toPort, label) => ({ id, from, fromPort, to, toPort, label: label || "" });
    M = {
      nodes: [
        N("n1", "mulai", 240, 40, "Mulai"),
        N("n2", "io", 230, 120, "Masukkan angka n"),
        N("n3", "keputusan", 230, 220, "n habis dibagi 2?"),
        N("n4", "io", 30, 380, "Tampilkan: genap"),
        N("n5", "io", 430, 380, "Tampilkan: ganjil"),
        N("n6", "mulai", 240, 500, "Selesai")
      ],
      edges: [E("e1", "n1", "b", "n2", "t"), E("e2", "n2", "b", "n3", "t"), E("e3", "n3", "l", "n4", "t", "Ya"),
        E("e4", "n3", "r", "n5", "t", "Tidak"), E("e5", "n4", "b", "n6", "l"), E("e6", "n5", "b", "n6", "r")]
    };
    setelOlahId();
    pilih = null;
    catat();
    gambar();
    pas();
  }
  function baru() {
    if (M.nodes.length && !confirm("Kosongkan kanvas? (Kamu masih bisa menekan Urungkan.)")) return;
    M = { nodes: [], edges: [] };
    pilih = null;
    catat();
    gambar();
    pas();
  }

  // ---------- Edit teks ----------
  function mulaiEdit() {
    if (!pilih || editor) return;
    let kotak, nilai, awal;
    if (pilih.jenis === "n") {
      const n = cariNode(pilih.id);
      const lebar = Math.max(n.w * view.k, 150), tinggi = Math.max(n.h * view.k, 60);
      kotak = { x: view.x + (n.x + n.w / 2) * view.k - lebar / 2, y: view.y + (n.y + n.h / 2) * view.k - tinggi / 2, w: lebar, h: tinggi };
      nilai = n.text;
    } else {
      const e = cariEdge(pilih.id), pts = ruteEdge(e);
      if (!pts) return;
      const m = titikLabel(pts);
      kotak = { x: view.x + m.x * view.k - 60, y: view.y + m.y * view.k - 17, w: 120, h: 34 };
      nilai = e.label || "";
    }
    awal = nilai;
    const ta = document.createElement("textarea");
    ta.className = "fc-edit";
    ta.value = nilai;
    ta.setAttribute("aria-label", "Teks bentuk");
    ta.style.left = kotak.x + "px"; ta.style.top = kotak.y + "px"; ta.style.width = kotak.w + "px"; ta.style.height = kotak.h + "px";
    stage.appendChild(ta);
    editor = { ta, awal, jenis: pilih.jenis, id: pilih.id };
    posisiGelembung();
    ta.focus();
    ta.select();
    ta.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); selesaiEdit(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); selesaiEdit(false); }
    });
    ta.addEventListener("blur", () => selesaiEdit(true));
  }
  function selesaiEdit(simpanTeks) {
    if (!editor) return;
    const { ta, jenis, id } = editor;
    editor = null;
    const nilai = ta.value.trim();
    ta.remove();
    if (!simpanTeks) { posisiGelembung(); return; }
    if (jenis === "n") {
      const n = cariNode(id);
      if (n) { n.text = nilai || n.text; sesuaikanTinggi(n); }
    } else {
      const e = cariEdge(id);
      if (e) e.label = nilai;
    }
    catat();
    gambar();
  }

  // ---------- Pointer ----------
  function dunia(ev) {
    const r = svg.getBoundingClientRect();
    return { x: (ev.clientX - r.left - view.x) / view.k, y: (ev.clientY - r.top - view.y) / view.k };
  }
  function pilihItem(jenis, id) {
    pilih = jenis ? { jenis, id } : null;
    gambar();
  }
  svg.addEventListener("pointerdown", (ev) => {
    if (editor) selesaiEdit(true);
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.preventDefault();
    altTahan = ev.altKey;
    jari.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* abaikan */ }
    if (jari.size === 2) {
      drag = null;
      const [a, b] = [...jari.values()];
      const r = svg.getBoundingClientRect();
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, v: Object.assign({}, view) };
      return;
    }
    const t = ev.target.closest && ev.target.closest("[data-kind]");
    const kind = t ? t.dataset.kind : null;
    const w = dunia(ev);
    if (kind === "p") {
      const n = cariNode(t.dataset.id);
      if (!pilih || pilih.id !== n.id) pilihItem("n", n.id);
      svg.classList.add("fc-menghubung");
      drag = { mode: "hubung", dari: n.id, port: t.dataset.port, w };
    } else if (kind === "r") {
      const n = cariNode(t.dataset.id);
      drag = { mode: "ukur", id: n.id, w0: w, lebar0: n.w, tinggi0: n.h, gerak: false };
    } else if (kind === "n") {
      const n = cariNode(t.dataset.id);
      const sudah = pilih && pilih.jenis === "n" && pilih.id === n.id;
      if (!sudah) pilihItem("n", n.id);
      drag = { mode: "geser", id: n.id, w0: w, x0: n.x, y0: n.y, gerak: false, tap: true };
    } else if (kind === "e") {
      const sudah = pilih && pilih.jenis === "e" && pilih.id === t.dataset.id;
      if (!sudah) pilihItem("e", t.dataset.id);
      drag = { mode: "tap", jenis: "e", id: t.dataset.id };
    } else {
      if (pilih) pilihItem(null);
      svg.classList.add("fc-geser");
      drag = { mode: "kanvas", sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y };
    }
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!jari.has(ev.pointerId)) return;
    jari.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    altTahan = ev.altKey;
    if (pinch && jari.size >= 2) {
      const [a, b] = [...jari.values()];
      const r = svg.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const k = klem(pinch.v.k * (d / pinch.d), 0.25, 3);
      const wx = (pinch.cx - pinch.v.x) / pinch.v.k, wy = (pinch.cy - pinch.v.y) / pinch.v.k;
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      view.k = k; view.x = cx - wx * k; view.y = cy - wy * k;
      terapkanView();
      return;
    }
    if (!drag) return;
    if (drag.mode === "kanvas") {
      view.x = drag.vx + (ev.clientX - drag.sx);
      view.y = drag.vy + (ev.clientY - drag.sy);
      terapkanView();
    } else if (drag.mode === "geser") {
      const n = cariNode(drag.id);
      const w = dunia(ev);
      const dx = w.x - drag.w0.x, dy = w.y - drag.w0.y;
      if (!drag.gerak && Math.hypot(dx, dy) * view.k < 4) return;
      drag.gerak = true;
      n.x = lantai(drag.x0 + dx);
      n.y = lantai(drag.y0 + dy);
      gambar();
    } else if (drag.mode === "ukur") {
      const n = cariNode(drag.id);
      const w = dunia(ev);
      drag.gerak = true;
      let lebar = Math.max(40, ukuranLantai(drag.lebar0 + (w.x - drag.w0.x)));
      let tinggi = Math.max(40, ukuranLantai(drag.tinggi0 + (w.y - drag.w0.y)));
      if (n.type === "konektor") lebar = tinggi = Math.max(lebar, tinggi);
      n.w = lebar; n.h = tinggi;
      gambar();
    } else if (drag.mode === "hubung") {
      const n = cariNode(drag.dari);
      const p = titikPort(n, drag.port);
      const w = dunia(ev);
      gTemp.replaceChildren();
      el("path", { "class": "fc-sementara-garis", d: "M" + p.x + " " + p.y + " L" + w.x + " " + w.y }, gTemp);
      const di = document.elementFromPoint(ev.clientX, ev.clientY);
      const tn = di && di.closest ? di.closest("[data-kind='n'],[data-kind='p']") : null;
      gNode.querySelectorAll(".target").forEach((x) => x.classList.remove("target"));
      if (tn && tn.dataset.id !== drag.dari) { const g = gNode.querySelector('.fc-node[data-id="' + tn.dataset.id + '"]'); if (g) g.classList.add("target"); }
    }
  });
  function lepas(ev) {
    jari.delete(ev.pointerId);
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) { /* abaikan */ }
    if (pinch) { if (jari.size < 2) pinch = null; drag = null; return; }
    svg.classList.remove("fc-geser", "fc-menghubung");
    const d = drag;
    drag = null;
    if (!d || ev.type === "pointercancel") { gTemp.replaceChildren(); if (d && d.mode !== "kanvas") gambar(); return; }
    if (d.mode === "geser" || d.mode === "ukur") {
      if (d.mode === "ukur") { const n = cariNode(d.id); if (n) sesuaikanTinggi(n); }
      if (d.gerak) { catat(); gambar(); }
      else if (d.tap) cekKetukDua("n", d.id);
    } else if (d.mode === "tap") {
      cekKetukDua(d.jenis, d.id);
    } else if (d.mode === "hubung") {
      gTemp.replaceChildren();
      const di = document.elementFromPoint(ev.clientX, ev.clientY);
      const tn = di && di.closest ? di.closest("[data-kind='n'],[data-kind='p']") : null;
      if (tn && tn.dataset.id !== d.dari) {
        const tujuan = cariNode(tn.dataset.id);
        let portTujuan = tn.dataset.kind === "p" ? tn.dataset.port : portTerdekat(tujuan, dunia(ev).x, dunia(ev).y);
        const kembar = M.edges.some((e) => e.from === d.dari && e.fromPort === d.port && e.to === tujuan.id && e.toPort === portTujuan);
        if (!kembar) {
          const asal = cariNode(d.dari);
          let label = "";
          if (asal.type === "keputusan") label = M.edges.some((e) => e.from === asal.id && e.label === "Ya") ? "Tidak" : "Ya";
          const e = { id: idBaru("e"), from: d.dari, fromPort: d.port, to: tujuan.id, toPort: portTujuan, label };
          M.edges.push(e);
          pilih = { jenis: "e", id: e.id };
          catat();
        }
      }
      gambar();
    }
  }
  svg.addEventListener("pointerup", lepas);
  svg.addEventListener("pointercancel", lepas);
  function cekKetukDua(jenis, id) {
    const kini = Date.now();
    if (tapTerakhir && tapTerakhir.id === id && kini - tapTerakhir.t < 400) { tapTerakhir = null; mulaiEdit(); return; }
    tapTerakhir = { id, t: kini };
  }
  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const r = svg.getBoundingClientRect();
    ubahSkala(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });

  // ---------- Ekspor ----------
  function bangunEkspor() {
    const b = kotakIsi();
    if (!b) return null;
    const m = 30;
    const w = Math.ceil(b.w + m * 2), h = Math.ceil(b.h + m * 2);
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("xmlns", NS);
    s.setAttribute("width", w); s.setAttribute("height", h);
    s.setAttribute("viewBox", [b.x - m, b.y - m, w, h].join(" "));
    el("rect", { x: b.x - m, y: b.y - m, width: w, height: h, fill: PAL_EKSPOR.latar }, s);
    for (const e of M.edges) { const g = bangunEdge(e, PAL_EKSPOR, false); if (g) s.appendChild(g); }
    for (const n of M.nodes) s.appendChild(bangunNode(n, PAL_EKSPOR, false));
    return { svg: s, w, h };
  }
  function unduh(blob, nama) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nama;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function ekspor(jenis) {
    const hasil = bangunEkspor();
    if (!hasil) { pesan("Belum ada diagram untuk diunduh"); return; }
    const teks = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(hasil.svg);
    if (jenis === "svg") { unduh(new Blob([teks], { type: "image/svg+xml;charset=utf-8" }), "flowchart.svg"); pesan("SVG diunduh"); return; }
    const skala = 2;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = hasil.w * skala; c.height = hasil.h * skala;
      const x = c.getContext("2d");
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { if (b) { unduh(b, "flowchart.png"); pesan("PNG diunduh"); } else pesan("Gagal membuat PNG"); }, "image/png");
    };
    img.onerror = () => pesan("Gagal membuat PNG");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(teks);
  }

  // ---------- Alat melayang: dock, menu, fokus, seret bentuk ----------
  const dock = $("fc-dock"), tombolBuka = $("fc-buka"), bantuan = $("fc-bantuan");
  const menu = $("fc-menu"), tombolBerkas = $("fc-berkas"), tombolFokus = $("fc-fokus");
  const KUNCI_DOCK = "cs-fc-dock-min", KUNCI_BANTUAN = "cs-fc-bantuan";
  let seretSelesai = 0;

  function aturDock(kecil, ingat) {
    dock.classList.toggle("fc-tutup", kecil);
    dock.inert = kecil;
    tombolBuka.hidden = !kecil;
    if (ingat) { try { localStorage.setItem(KUNCI_DOCK, kecil ? "1" : "0"); } catch (e) { /* abaikan */ } }
  }
  let dockKecil = false;
  try { dockKecil = localStorage.getItem(KUNCI_DOCK) === "1"; } catch (e) { /* abaikan */ }
  aturDock(dockKecil, false);
  $("fc-min").addEventListener("click", () => aturDock(true, true));
  tombolBuka.addEventListener("click", () => aturDock(false, true));

  const menuBuka = () => !menu.hidden;
  function tutupMenu() { menu.hidden = true; tombolBerkas.setAttribute("aria-expanded", "false"); }
  tombolBerkas.addEventListener("click", () => {
    menu.hidden = !menu.hidden;
    tombolBerkas.setAttribute("aria-expanded", String(!menu.hidden));
  });
  menu.addEventListener("click", tutupMenu);
  document.addEventListener("pointerdown", (ev) => {
    if (menuBuka() && !ev.target.closest(".fc-menu-bungkus")) tutupMenu();
  });

  tombolFokus.addEventListener("click", () => {
    const aktif = document.documentElement.classList.toggle("fc-fokus");
    tombolFokus.setAttribute("aria-pressed", String(aktif));
    tombolFokus.title = aktif ? "Keluar dari mode fokus" : "Mode fokus: sembunyikan menu situs";
    const label = tombolFokus.querySelector("span");
    if (label) label.textContent = aktif ? "Keluar" : "Fokus";
    requestAnimationFrame(posisiGelembung);
  });
  window.addEventListener("resize", posisiGelembung);

  // Petunjuk singkat hanya tampil di awal, lalu hilang untuk seterusnya.
  function tandaiBantuan() {
    if (bantuan) bantuan.hidden = true;
    try { localStorage.setItem(KUNCI_BANTUAN, "1"); } catch (e) { /* abaikan */ }
  }
  (function () {
    let lihat = false;
    try { lihat = localStorage.getItem(KUNCI_BANTUAN) === "1"; } catch (e) { /* abaikan */ }
    if (lihat) { if (bantuan) bantuan.hidden = true; } else setTimeout(tandaiBantuan, 15000);
  })();

  // Gelembung disembunyikan selama kanvas disentuh/diseret, lalu muncul lagi di posisi baru.
  svg.addEventListener("pointerdown", () => { stage.classList.add("fc-seret"); });
  const akhirSentuh = () => { stage.classList.remove("fc-seret"); posisiGelembung(); };
  window.addEventListener("pointerup", akhirSentuh);
  window.addEventListener("pointercancel", akhirSentuh);

  // Seret bentuk dari dock ke kanvas. Ketuk biasa tetap menambah bentuk seperti sebelumnya.
  let seret = null;
  dock.addEventListener("pointerdown", (ev) => {
    const b = ev.target.closest(".fc-bentuk-btn");
    if (!b || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    seret = { jenis: b.dataset.jenis, id: ev.pointerId, x: ev.clientX, y: ev.clientY, hantu: null, tipe: ev.pointerType };
  });
  function bersihSeret() { if (seret && seret.hantu) seret.hantu.remove(); seret = null; }
  window.addEventListener("pointermove", (ev) => {
    if (!seret || ev.pointerId !== seret.id) return;
    const dx = ev.clientX - seret.x, dy = ev.clientY - seret.y;
    if (!seret.hantu) {
      if (Math.hypot(dx, dy) < 10) return;
      // Di layar sentuh, geseran mendatar dipakai untuk menggulir dock; hanya geseran ke atas yang menyeret bentuk.
      if (seret.tipe !== "mouse" && !(dy < -8 && Math.abs(dy) > Math.abs(dx))) { if (Math.abs(dx) > 10) seret = null; return; }
      const h = document.createElement("div");
      h.className = "fc-hantu";
      h.dataset.jenis = seret.jenis;
      const sumber = dock.querySelector('.fc-bentuk-btn[data-jenis="' + seret.jenis + '"] svg');
      if (sumber) h.appendChild(sumber.cloneNode(true));
      document.body.appendChild(h);
      seret.hantu = h;
      pilihItem(null);
    }
    seret.hantu.style.left = ev.clientX + "px";
    seret.hantu.style.top = ev.clientY + "px";
    if (ev.cancelable) ev.preventDefault();
  }, { passive: false });
  window.addEventListener("pointerup", (ev) => {
    if (!seret || ev.pointerId !== seret.id) return;
    const aktif = !!seret.hantu, jenis = seret.jenis;
    bersihSeret();
    if (!aktif) return;
    seretSelesai = Date.now();
    const r = svg.getBoundingClientRect(), d = dock.getBoundingClientRect();
    const dalamDock = ev.clientX >= d.left && ev.clientX <= d.right && ev.clientY >= d.top && ev.clientY <= d.bottom;
    if (dalamDock || ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    tambah(jenis, { x: (ev.clientX - r.left - view.x) / view.k, y: (ev.clientY - r.top - view.y) / view.k });
  });
  window.addEventListener("pointercancel", bersihSeret);

  // ---------- Tombol dan papan ketik ----------
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest && ev.target.closest("[data-jenis],[data-aksi]");
    if (!b || b.disabled) return;
    if (b.dataset.jenis) { if (Date.now() - seretSelesai < 400) return; tambah(b.dataset.jenis); return; }
    switch (b.dataset.aksi) {
      case "edit": mulaiEdit(); break;
      case "duplikat": duplikat(); break;
      case "hapus": hapusPilihan(); break;
      case "urungkan": if (posisiRiwayat > 0) pulihkan(posisiRiwayat - 1); break;
      case "ulangi": if (posisiRiwayat < riwayat.length - 1) pulihkan(posisiRiwayat + 1); break;
      case "kecil": ubahSkala(1 / 1.25); break;
      case "besar": ubahSkala(1.25); break;
      case "seratus": ubahSkala(1 / view.k); break;
      case "pas": pas(); break;
      case "contoh": contoh(); break;
      case "baru": baru(); break;
      case "simpan": simpanEksplisit(); break;
      case "png": ekspor("png"); break;
      case "svg": ekspor("svg"); break;
      default: break;
    }
  });
  tombolGrid.addEventListener("click", () => {
    snapAktif = !snapAktif;
    try { localStorage.setItem(KUNCI_GRID, snapAktif ? "1" : "0"); } catch (e) { /* abaikan */ }
    perbaruiAlat();
    pesan(snapAktif ? "Grid aktif: bentuk menempel ke grid" : "Grid mati: bentuk bebas diletakkan");
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Alt") altTahan = true;
    const ketik = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || "");
    const ctrl = ev.ctrlKey || ev.metaKey;
    if (ctrl && ev.key.toLowerCase() === "s") { ev.preventDefault(); simpanEksplisit(); return; }
    if (ketik) return;
    if (ctrl && ev.key.toLowerCase() === "z") { ev.preventDefault(); if (ev.shiftKey) { if (posisiRiwayat < riwayat.length - 1) pulihkan(posisiRiwayat + 1); } else if (posisiRiwayat > 0) pulihkan(posisiRiwayat - 1); return; }
    if (ctrl && ev.key.toLowerCase() === "y") { ev.preventDefault(); if (posisiRiwayat < riwayat.length - 1) pulihkan(posisiRiwayat + 1); return; }
    if (ctrl && ev.key.toLowerCase() === "d") { ev.preventDefault(); duplikat(); return; }
    if (ev.key === "Delete" || ev.key === "Backspace") { if (pilih) { ev.preventDefault(); hapusPilihan(); } return; }
    if (ev.key === "Enter" || ev.key === "F2") { if (pilih) { ev.preventDefault(); mulaiEdit(); } return; }
    if (ev.key === "Escape") { if (menuBuka()) { tutupMenu(); return; } if (pilih) pilihItem(null); return; }
    if (pilih && pilih.jenis === "n" && /^Arrow/.test(ev.key)) {
      ev.preventDefault();
      const n = cariNode(pilih.id);
      const langkah = ev.shiftKey ? 1 : snapAktif ? SNAP : 2;
      if (ev.key === "ArrowLeft") n.x -= langkah; else if (ev.key === "ArrowRight") n.x += langkah;
      else if (ev.key === "ArrowUp") n.y -= langkah; else n.y += langkah;
      catat();
      gambar();
    }
  });
  document.addEventListener("keyup", (ev) => { if (ev.key === "Alt") altTahan = false; });
  window.addEventListener("beforeunload", () => { if (simpanTimer) simpan(); });
  window.addEventListener("resize", () => { if (editor) selesaiEdit(true); });

  // ---------- Mulai ----------
  // Penghubung ke sistem proyek di akun (js/proyek.js): daftar proyek, simpan otomatis ke database.
  const adapter = {
    jenis: "flowchart",
    ambil: () => ({ v: 1, nodes: M.nodes.map((n) => Object.assign({}, n)), edges: M.edges.map((e) => Object.assign({}, e)) }),
    terapkan: (data) => {
      selesaiEdit(false);
      if (!isiModel(data)) M = { nodes: [], edges: [] };
      setelOlahId();
      pilih = null;
      riwayat = [kunci(M)];
      posisiRiwayat = 0;
      gambar();
      pas();
    },
    awal: () => ({ v: 1, nodes: [], edges: [] }),
    imporLama: () => {
      const item = window.CodeStorage && window.CodeStorage.read(KUNCI);
      const d = item && item.data;
      return d && Array.isArray(d.nodes) && d.nodes.length ? { v: 1, nodes: d.nodes, edges: Array.isArray(d.edges) ? d.edges : [] } : null;
    },
    beritahu: (teks) => pesan(teks),
    tombolSimpan: document.querySelector('[data-aksi="simpan"]')
  };
  const mulai = () => {
    terapkanView(); muat();
    if (window.CodingSkanetraProyek) window.CodingSkanetraProyek.pasang(adapter);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai);
  else mulai();

  // Membuat SVG (berlatar putih, seperti hasil unduhan) dari data diagram tanpa mengubah kanvas.
  // Dipakai untuk menyiapkan gambar di materi. Mengembalikan { svg, model } (model sesudah tinggi bentuk disesuaikan).
  function svgDari(data) {
    const simpanM = M, simpanPilih = pilih;
    try {
      if (!isiModel(data)) return null;
      M.nodes.forEach(sesuaikanTinggi);
      const h = bangunEkspor();
      return h ? { svg: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(h.svg), model: { v: 1, nodes: M.nodes, edges: M.edges }, w: h.w, h: h.h } : null;
    } finally { M = simpanM; pilih = simpanPilih; }
  }
  // Untuk pengujian dan penyiapan materi.
  window.CodingSkanetraFlowchart = { model: () => M, tambah, pas, ekspor, svgDari };
})();
