// Animasi pembuka beranda: tampil sekali per sesi browser, bisa dilewati dengan ketuk atau tombol apa saja.
(() => {
  const html = document.documentElement;
  const el = document.getElementById("splash");
  if (!el || !html.classList.contains("splash-aktif")) return;
  let selesai = false;
  const tutup = () => {
    if (selesai) return; selesai = true;
    el.classList.add("selesai");
    html.classList.remove("splash-aktif");
    setTimeout(() => el.remove(), 600);
  };
  el.addEventListener("click", tutup);
  window.addEventListener("keydown", tutup, { once: true });
  setTimeout(tutup, 2100);
})();
