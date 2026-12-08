/* ============================================================
   ALFAKU — konfigurasi
   NAMA APLIKASI HANYA DI SINI (satu konstanta APP_NAME).
   Ganti nama = edit satu baris ini (+ nama di manifest.webmanifest
   dan <title> di index.html / app/index.html, karena file statis itu
   tidak bisa membaca konstanta JS).
   ============================================================ */
window.ALFA_CONFIG = {
  // Nama aplikasi (nama kerja sementara, netral, tanpa nama pribadi).
  APP_NAME: 'AlfaSaku',

  // Google Client ID untuk Sync Gmail — isi setelah mengikuti GOOGLE-SETUP.md.
  // Contoh: '123456789012-abcdefghijklmnopqrstuvwxyz123456.apps.googleusercontent.com'
  // Aplikasi jalan penuh tanpa Client ID (bagian Gmail hanya menampilkan
  // status setup, bukan error).
  GOOGLE_CLIENT_ID: '600787558596-aq173b1o4ofhh5asgvn9m22eapot59eo.apps.googleusercontent.com',

  // Backend akun/teman/request patungan (Supabase project khusus AlfaSaku).
  // Isi Project URL + anon/publishable key setelah mengikuti BACKEND-SETUP.md.
  // Jangan isi service_role key di sini.
  SUPABASE_URL: 'https://txkglllmremwaiuafjco.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_HQ7WkF_jg7Yn96iq3pWniw_8v5qrHND'
};
