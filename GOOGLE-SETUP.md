# Mengaktifkan Sync Gmail di AlfaSaku

Sync Gmail itu **opsional**. AlfaSaku jalan penuh tanpa ini — catat manual, anggaran, grafik, ekspor CSV semuanya bisa dipakai. Panduan ini hanya untuk yang mau bukti bayar dari bank/e-wallet tercatat otomatis.

**Yang penting dulu:**
- Yang dibaca **hanya email pembayaran** (query dibatasi kata pembayaran + pengirim bank/e-wallet).
- Aplikasi **tidak pernah** meminta PIN atau kata sandi bank.
- Token akses Google hanya hidup di memori browser saat sync ditekan. Tidak pernah disimpan di perangkat atau server.
- Yang tidak yakin masuk **Draft** — tidak pernah disimpan otomatis tanpa konfirmasi kamu.

---

## Langkah tap-and-go (sekitar 10 menit)

### 1. Buat project di Google Cloud Console
1. Buka https://console.cloud.google.com/ di browser laptop/HP.
2. Login dengan akun Google yang sama dengan Gmail yang mau dibaca.
3. Klik pemilih project di kiri atas → **New Project** → beri nama misal `AlfaSaku` → **Create**.
4. Tunggu project selesai dibuat, pastikan project itu yang aktif.

### 2. Aktifkan Gmail API
1. Di menu kiri, buka **APIs & Services → Library**.
2. Cari `Gmail API` → klik → **Enable**.

### 3. Atur OAuth consent screen
1. Buka **APIs & Services → OAuth consent screen**.
2. Pilih **External** → **Create**.
3. Isi yang wajib saja:
   - **App name:** `AlfaSaku`
   - **User support email:** email kamu
   - **Developer contact information:** email kamu
4. **Save and Continue** sampai selesai (bagian Scopes dan Test users bisa dilewati dulu).
5. Setelah selesai, buka tab **Audience** (atau **Test users** di tampilan lama):
   - Klik **Add users** → masukkan **email kamu sendiri** → **Save**.
   - Ini wajib: dalam mode Testing, hanya test user yang bisa login.

### 4. Tambahkan scope gmail.readonly
1. Masih di OAuth consent screen, buka **Data Access** (atau **Scopes**).
2. **Add or remove scopes** → cari dan centang `https://www.googleapis.com/auth/gmail.readonly` → **Update** → **Save**.

### 4b. Tambahkan scope drive.file (untuk Backup ke Drive)
1. Masih di **Data Access / Scopes**, klik lagi **Add or remove scopes**.
2. Cari dan centang `https://www.googleapis.com/auth/drive.file` → **Update** → **Save**.
3. Scope ini artinya: aplikasi hanya bisa melihat file Drive yang dibuatnya sendiri (`AlfaSaku-backup.json`) — **tidak bisa** membaca file Drive kamu yang lain.
4. Pertama kali tekan **Backup ke Drive**, Google menampilkan popup persetujuan scope baru ("See, edit, create, and delete only the specific Google Drive files you use with this app"). Setujui sekali, setelah itu backup jalan tanpa popup lagi.

### 5. Buat OAuth Client ID
1. Buka **APIs & Services → Credentials**.
2. **+ Create Credentials → OAuth client ID**.
3. **Application type:** pilih **Web application**.
4. **Name:** `AlfaSaku Web`.
5. Di **Authorized JavaScript origins**, klik **Add URI** dan isi alamat aplikasi kamu (tambahkan SEMUA origin tempat aplikasi di-host):
   - `https://alfasaku.vercel.app`
   - `https://hikmalalfatih.github.io`
   - (Kalau masih uji lokal: `http://localhost:8000`)
6. **Authorized redirect URIs: tidak perlu diisi** — aplikasi ini memakai GIS token client (popup, tanpa redirect).
7. Klik **Create**. Akan muncul **Client ID** yang berakhiran `.apps.googleusercontent.com` — salin itu.

### 6. Tempel ke aplikasi
1. Buka file `config.js` di folder proyek.
2. Isi baris ini dengan Client ID tadi:
   ```js
   GOOGLE_CLIENT_ID: 'XXXX.apps.googleusercontent.com'
   ```
3. Deploy ulang (atau refresh kalau uji lokal).
4. Buka aplikasi → **Pengaturan → Sync Gmail** → tekan **Sync Gmail**.
5. Popup Google muncul → pilih akun Gmail kamu → izinkan akses **"View your email messages" (read-only)**.
6. Selesai. Email pembayaran terbaru akan dicek; yang yakin langsung tercatat, yang tidak yakin masuk **Draft**.

---

## Batasan jujur — mode Testing Google (bukan bug aplikasi)

Karena aplikasi ini belum diverifikasi Google (proses verifikasi butuh review dan biaya), OAuth berjalan dalam **mode Testing**. Konsekuensinya:

1. **Layar peringatan "Google hasn't verified this app"** akan muncul saat login. Itu normal untuk aplikasi Testing. Tekan **Advanced → Go to AlfaSaku (unsafe)** untuk lanjut. Aplikasi ini hanya meminta scope `gmail.readonly` — tidak bisa mengirim email atau mengubah apa pun di akunmu.
2. **Token kedaluwarsa tiap 7 hari.** Di mode Testing, Google mencabut izin (refresh token) setelah 7 hari. Praktiknya di aplikasi ini: token tidak disimpan sama sekali, jadi setiap kali tekan **Sync Gmail** kamu akan diminta login ulang oleh Google bila sesi sudah kedaluwarsa. Ini batasan Google, bukan bug.
3. **Maksimal 100 test user.** Hanya email yang kamu daftarkan di langkah 3 yang bisa login. Kalau aplikasi nanti dibuka ke publik, setiap pengguna harus membuat Client ID sendiri (langkah di atas) — atau aplikasi harus melewati verifikasi Google (proses terpisah, di luar aplikasi ini).
4. **Kuota Gmail API gratis** (10.000 unit/hari untuk project baru) lebih dari cukup untuk pemakaian pribadi — satu sync ±50 email hanya memakai ratusan unit.

## Kalau sync gagal

| Pesan | Artinya | Perbaiki |
|---|---|---|
| `Client ID belum diisi` | `config.js` masih kosong | Isi `GOOGLE_CLIENT_ID` (langkah 6) |
| `access_blocked` / `Error 403` | Akunmu bukan test user | Daftarkan emailmu di OAuth consent screen → Audience (langkah 3.5) |
| `redirect_uri_mismatch` | Origin aplikasi belum didaftarkan | Tambahkan origin di Credentials → Authorized JavaScript origins (langkah 5.5) |
| `GIS tidak bisa dimuat` | Tidak ada internet / pemblokir | Matikan pemblokir iklan untuk situs ini, coba lagi |
| Sync 0 email | Tidak ada email pembayaran baru | Normal — coba ubah rentang (sync pertama membaca 30 hari terakhir) |
| `Google menolak akses Drive` / `invalid_scope` | Scope `drive.file` belum ditambahkan di consent screen | Ikuti langkah 4b di atas, lalu coba backup lagi |
| `Belum ada cadangan di Drive` | Belum pernah backup dari perangkat ini | Tekan **Backup ke Drive** sekali dulu |

## Backup ke Google Drive

**Pengaturan → Backup & Pulihkan.** Satu file `AlfaSaku-backup.json` di Google Drive kamu berisi semua transaksi, dompet, kategori, anggaran, aset, langganan, draft, dan pengaturan. Foto struk **tidak ikut** dicadangkan.

- **Backup ke Drive:** simpan/ubah file cadangan sekarang. Setelah backup pertama berhasil, **backup otomatis tiap hari aktif** — aplikasi membackup sendiri diam-diam saat dibuka (bila terakhir backup sudah > 24 jam).
- **Pulihkan dari Drive:** unduh cadangan lalu ganti seluruh data perangkat ini dengan isinya (selalu minta konfirmasi dulu). Di perangkat baru pun bisa: aplikasi mencari file cadangan berdasarkan nama, jadi tidak butuh file ID lama.
- **Unduh cadangan (file) / Pulihkan dari file:** cadangan lokal tanpa Google — unduh JSON-nya, simpan di mana saja, pulihkan dari file yang sama.

## Mencabut akses kapan saja

Buka https://myaccount.google.com/permissions → cari **AlfaSaku** → **Remove Access**. Semua data yang sudah tercatat tetap ada di perangkatmu (tidak ikut terhapus, karena memang tersimpan lokal).
