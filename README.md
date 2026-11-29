# AlfaSaku — Pencatat Keuangan Gratis (PWA)

Pencatat keuangan web app (PWA) gratis selamanya: tanpa akun, tanpa server, tanpa paywall, tanpa pelacak. Data 100% tersimpan di perangkat pengguna (IndexedDB). Dibangun dengan vanilla HTML + CSS + JS, tanpa build step.

## Dibuat oleh

AlfaSaku dibuat oleh **Hikmal Alfatih** — teknisi Apple & pembangun web di Bandung.

- Portofolio: https://hikmalalfatih.github.io/
- GitHub: https://github.com/hikmalalfatih
- Aplikasi: https://alfasaku.my.id/

## Nama aplikasi

Nama kerja sementara: **AlfaSaku** (netral, tanpa nama pribadi — aplikasi ini disiapkan untuk publik).

**Ganti nama = 3 tempat:**
1. `config.js` → konstanta `APP_NAME` (satu-satunya sumber nama di logika aplikasi; judul, logo, nama file CSV, dan pesan-pesan mengambil dari sini).
2. `manifest.webmanifest` → `name` dan `short_name` (file statis, tidak bisa membaca JS).
3. `<title>` di `index.html` dan `app/index.html` (file statis; JS menimpanya saat load dari `APP_NAME`).

## Struktur

| File | Peran |
|---|---|
| `index.html` | Landing generik (ringan, statis, SEO-friendly) |
| `app/index.html` | Aplikasi (dashboard, catat, transaksi, anggaran, pengaturan) |
| `styles.css` | Design token Killa light di `:root` + semua gaya |
| `app.js` | Logika aplikasi |
| `db.js` | IndexedDB (tx, wallets, cats, budgets, drafts, receipts, kv) |
| `gmail.js` | Sync Gmail client-side (GIS, gmail.readonly) + parser bank/e-wallet |
| `config.js` | `APP_NAME` + `GOOGLE_CLIENT_ID` (placeholder kosong) |
| `manifest.webmanifest` | PWA: standalone, portrait, ikon, shortcuts, share_target |
| `sw.js` | Service worker: app-shell cache, navigasi network-first + fallback offline, **penangkap share_target (POST /share → Draft, tanpa server)** |
| `share-lib.js` | Logika share_target (dipakai `sw.js`; murni, bisa diuji di Node) |
| `app.html` | Redirect statis ke `/app/` (untuk host tanpa redirect server, mis. GitHub Pages) |
| `fonts/` | Inter 400/600/700/800 (OFL, self-hosted, tanpa CDN) |
| `icons/` | Ikon 192/512 + maskable (putih-hitam, digambar sendiri) |
| `GOOGLE-SETUP.md` | Panduan tap-and-go mengaktifkan Sync Gmail |
| `qa/` | Screenshot + bukti QA |

## Fitur V1

1. **Dashboard** — pengeluaran bulan ini vs bulan lalu (rupiah, bukan persen), sisa aman per hari dari anggaran, grafik batang harian (ketuk batang = detail hari itu), grafik per kategori.
2. **Catat manual** — nominal, kategori, dompet, catatan, tanggal, foto struk (disimpan lokal). 15 kategori default, bisa ganti nama/ikon/tambah. Dompet bisa diedit.
3. **Anggaran bulanan** — sekali pasang, dibagi ke sisa hari.
4. **Daftar transaksi** — cari/filter/edit/hapus, lampiran struk.
5. **Ekspor CSV** (rentang tanggal) + **impor CSV**.
6. **PWA beneran** — manifest + service worker + share_target (Share → AlfaSaku dari aplikasi lain, struk jadi Draft) + shortcuts (Tambah / Catat Suara / Draft). Share ditangkap service worker (POST `/share`), file disimpan langsung ke IndexedDB — tanpa server, tanpa batas 4,5 MB, file tidak pernah keluar dari perangkat. (Syarat: service worker sudah terdaftar — terjadi otomatis saat pengguna pernah membuka situsnya.)
7. **Sync Gmail (opsional)** — GIS token client, scope `gmail.readonly`, parser BCA/BRI/Mandiri/GoPay/OVO/DANA/ShopeePay + fallback generik. Yang tidak yakin masuk Draft. Tanpa Client ID, aplikasi jalan penuh (bagian Gmail menampilkan status setup).

## Privasi

- Tidak ada akun, tidak ada server yang menyimpan data pengguna.
- Tidak ada analytics/tracker pihak ketiga (font self-hosted, tanpa Google Fonts CDN).
- Gmail: hanya email pembayaran yang dibaca; token hanya di memori, tidak pernah disimpan. Lihat `GOOGLE-SETUP.md` untuk batasan mode Testing Google (token 7 hari, layar "unverified app").

## Menjalankan lokal

```bash
cd ~/workspace/alfasaku
python3 -m http.server 8000
# buka http://localhost:8000
```

## Deploy (Vercel)

```bash
npm i -g vercel   # kalau CLI belum terpasang
node /usr/lib/node_modules/vercel/dist/vc.js whoami
cd ~/workspace/alfasaku
node /usr/lib/node_modules/vercel/dist/vc.js --prod --yes
```

Project Vercel: `alfasaku`.

## QA

Lihat `qa/` untuk screenshot desktop + mobile dan catatan hasil uji. Ringkasan uji ada di laporan pengiriman (bukan di README ini).
