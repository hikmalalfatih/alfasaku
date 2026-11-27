# Referensi Gerak — AlfaSaku

Sumber: rekaman layar oyenza.com/id/ (±36 detik) yang dikirim maley,
ditonton frame per frame, 27 Nov 2026.

**Yang ditiru: POLA GERAKNYA. Yang TIDAK ditiru: aset, teks, dan
maskot kucing Oyenza.** AlfaSaku tidak pakai maskot. Semua teks,
angka, dan contoh transaksi di AlfaSaku ditulis sendiri.

## Pola yang diterapkan

| # | Pola (Oyenza) | Penerapan di AlfaSaku |
|---|---|---|
| 1 | Sticky bottom bar: pil "Pasang di ponsel" + "Mulai gratis" nempel di bawah saat scroll | `.sticky-cta` di `index.html` — muncul setelah scroll > 500px, tombol install PWA (pakai `beforeinstallprompt`, fallback petunjuk manual) + "Mulai gratis" ke `/app`. Logika: `landing.js`. |
| 2 | Count-up angka saat masuk viewport (Rp 1.264.000, Rp 1.075.882, "0 ketikan", "0,5 detik", "3.000 baris", "8 detik") | Angka Rp mockup hero berhitung 0 → Rp 1.240.000 saat load; stats band ("Rp 0 biaya", "5 detik", "15 kategori", "100%") count-up saat masuk viewport; statistik tab ikut count-up tiap pindah tab. Helper `countUp()` di `landing.js` (rAF + ease-out). |
| 3 | Tab interaktif "Pilih caramu mencatat": Otomatis / Suara / Struk / Mutasi — konten mockup HP berganti + statistik count-up | Seksi `#cara` di `index.html`: tab Otomatis / Suara / Struk / Mutasi (metode AlfaSaku: Gmail otomatis / Suara / Foto Struk / Impor CSV). Tiap pindah tab: layar mockup berganti (animasi `tabIn`), judul/deskripsi berganti, 3 statistik count-up. Data tab di `TABS` (`landing.js`). |
| 4 | Mockup HP hidup: miring/melayang halus, isi bergerak — baris transaksi masuk satu per satu, batang grafik tumbuh, angka berubah | `.phone-mock` melayang (`floatY` 6 dtk; mockup tab 7 dtk). Mockup hero: transaksi baru masuk tiap 4,5 detik (slide-in + total Rp ikut naik), mini grafik 7 hari tumbuh (`barGrow`, stagger). |
| 5 | Seksi gelap selingan di tengah landing putih ("Kategorinya rapi sendiri") | Seksi privasi jadi `.dark-band` full-bleed hitam penuh dengan teks putih di tengah landing putih — cocok dengan palet Killa. |
| 6 | Scroll-reveal di semua seksi: fade + naik, stagger; grafik tumbuh saat masuk viewport | Kelas `.reveal` + `IntersectionObserver` (`landing.js`); kartu fitur stagger 90ms. Grafik harian aplikasi tumbuh (`drawDailyChart`, animasi rAF 450ms); batang kategori & anggaran tumbuh dari lebar 0 (transisi CSS). |
| 7 | Hero masuk bertahap (judul baris per baris) | Judul hero muncul baris per baris (`lineUp`), sub-teks + CTA menyusul (`fadeUp`, delay bertahap). |

## Aturan yang dijaga

- Tema TETAP light mode gaya Killa: putih bersih, teks hitam tebal
  rapat, Inter ExtraBold, palet putih + hitam + abu saja.
- Vanilla saja: CSS transitions/animations + IntersectionObserver +
  requestAnimationFrame. Tanpa library animasi.
- `prefers-reduced-motion`: semua animasi dimatikan (angka langsung
  tampil final, reveal langsung terlihat). Lihat blok media query di
  akhir `styles.css`, dan cek `reduced` / `reducedMotion` di
  `landing.js` dan `app.js`.
- Animasi tidak mengubah isi/fitur/copy — hanya motion + kedalaman
  (bayangan halus, transisi). Logika Gmail sync / parser / penyimpanan
  tidak disentuh.
