# Backend AlfaSaku — setup Supabase

Backend ini hanya untuk akun, profil, daftar teman, request patungan, dan chat antar pengguna.
Data transaksi tetap lokal di perangkat pengguna.

## 1. Buat project khusus

Buat project Supabase baru khusus AlfaSaku. Jangan campur dengan project
Mission Control.

## 2. Jalankan schema

Buka SQL Editor, paste isi `supabase/schema.sql`, lalu Run.
Schema membuat tabel `profiles`, `friendships`, `splits`,
`split_participants`, `messages`, mengaktifkan RLS, dan memberi grant Data API eksplisit.

Untuk project yang sudah jalan dan hanya perlu chat, jalankan isi
`supabase/chat.sql` saja di SQL Editor (idempoten, aman diulang).

## 3. Auth email kode

Di Authentication → Email Templates → Magic Link / Confirm signup,
pastikan isi email menampilkan kode enam digit `{{ .Token }}`, bukan hanya
link. Portal AlfaSaku meminta pengguna memasukkan kode itu.

Di Authentication → URL Configuration:

- Site URL: `https://alfasaku.my.id/app/`
- Redirect URL: `https://alfasaku.my.id/app/`

## 4. Isi config publik

Di Project Settings → API, salin Project URL dan anon/publishable key ke
`config.js`:

```js
SUPABASE_URL: 'https://PROJECT.supabase.co',
SUPABASE_ANON_KEY: 'sb_publishable_...'
```

Anon/publishable key memang dipakai browser dan dilindungi RLS.
Jangan pernah menaruh `service_role` key di repo atau chat.

## 5. Tes dua akun

1. Daftar akun A, isi username.
2. Daftar akun B di browser/perangkat lain, isi username.
3. A cari username B, tambah teman.
4. B terima permintaan teman.
5. A sinkronkan teman akun ke daftar patungan.
6. A buat patungan, pilih B, tekan Request.
7. B buka Pengaturan → Akun & patungan teman, request masuk ke inbox.
8. B tandai dibayar.
