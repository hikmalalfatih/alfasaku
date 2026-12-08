/* AlfaSaku — portal login (UI + motion).
   Motion mengikuti referensi portal Oyenza yang dipelajari 8 Des 2026:
   spinner -> kartu swap instan, tanpa stagger/slide/fade/scale,
   hanya focus ring email yang fade ~130ms, error muncul instan,
   ganti mode instan, password berupa sheet akun terpisah.
   Backend auth belum aktif: submit valid menampilkan status setup. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var overlay = null;
  var mode = 'signin'; // signin | signup | password | password-signup

  function closePortal() {
    if (overlay) overlay.remove();
    overlay = null;
    document.body.classList.remove('auth-open');
  }

  function decorationsHtml() {
    return '<div class="auth-deco auth-deco-note" aria-hidden="true">Kopi 25rb</div>' +
      '<div class="auth-deco auth-deco-receipt" aria-hidden="true"><span></span><span></span><span></span></div>' +
      '<div class="auth-deco auth-deco-payday" aria-hidden="true">Gajian!</div>' +
      '<div class="auth-deco auth-deco-coin" aria-hidden="true">Rp</div>';
  }

  function portalHtml() {
    var signup = mode === 'signup';
    return '<div class="auth-top"><span class="auth-logo">AlfaSaku</span></div>' +
      decorationsHtml() +
      '<div class="auth-center" id="auth-center"><div class="auth-spinner" aria-label="Memuat"></div></div>';
  }

  function cardHtml() {
    var signup = mode === 'signup';
    return '<section class="auth-card" aria-label="' + (signup ? 'Buat akun' : 'Masuk') + '">' +
      '<button type="button" class="auth-back" id="auth-close" aria-label="Kembali ke AlfaSaku">‹</button>' +
      '<h1>' + (signup ? 'Buat akun' : 'Masuk ke AlfaSaku') + '</h1>' +
      '<p class="auth-sub">' + (signup
        ? 'Buat akun buat request patungan<br>ke teman beneran.'
        : 'Patungan, gajian, tagihan. Semua tercatat di sini.') + '</p>' +
      '<form id="auth-form" novalidate>' +
      '<label class="auth-label" for="auth-email">Email</label>' +
      '<input id="auth-email" class="auth-input" type="email" placeholder="nama@gmail.com" autocomplete="email" required>' +
      '<button type="submit" class="auth-primary">Kirim kode</button>' +
      (signup ? '' : '<button type="button" class="auth-secondary" id="auth-password-mode">Masuk dengan kata sandi</button>') +
      '</form>' +
      '<p class="auth-switch">' + (signup
        ? 'Sudah punya akun? <button type="button" id="auth-to-signin">Masuk</button>'
        : 'Belum punya akun? <button type="button" id="auth-to-signup">Buat akun</button>') + '</p>' +
      '<p class="auth-error" id="auth-error" hidden></p>' +
      '<p class="auth-terms">Dengan masuk, kamu menyetujui <a href="#" id="auth-terms">Ketentuan Layanan</a> dan <a href="#" id="auth-privacy">Kebijakan Privasi</a></p>' +
      '</section>';
  }

  function passwordSheetHtml() {
    var signup = mode === 'password-signup';
    return '<section class="auth-account-sheet" aria-label="Akun">' +
      '<button type="button" class="auth-back auth-sheet-close" id="auth-close" aria-label="Tutup">‹</button>' +
      '<h1>Akun</h1>' +
      '<div class="auth-seg" role="tablist">' +
      '<button type="button" id="auth-seg-signin" class="' + (!signup ? 'on' : '') + '">Masuk</button>' +
      '<button type="button" id="auth-seg-signup" class="' + (signup ? 'on' : '') + '">Buat akun</button>' +
      '</div>' +
      '<form id="auth-password-form" novalidate>' +
      '<label class="auth-label" for="auth-email">Email</label>' +
      '<input id="auth-email" class="auth-input" type="email" placeholder="nama@gmail.com" autocomplete="email">' +
      '<label class="auth-label" for="auth-pass">Kata sandi</label>' +
      '<input id="auth-pass" class="auth-input" type="password" placeholder="Kata sandi" autocomplete="' + (signup ? 'new-password' : 'current-password') + '">' +
      (signup
        ? '<label class="auth-label" for="auth-pass-confirm">Ulangi kata sandi</label>' +
          '<input id="auth-pass-confirm" class="auth-input" type="password" placeholder="Ulangi kata sandi" autocomplete="new-password">'
        : '<p class="auth-forgot"><a href="#" id="auth-forgot">Lupa kata sandi?</a></p>') +
      '<button type="submit" class="auth-primary" id="auth-password-submit" disabled>' + (signup ? 'Buat akun' : 'Masuk') + '</button>' +
      '</form>' +
      '<p class="auth-error" id="auth-error" hidden></p>' +
      '</section>';
  }

  function setError(msg) {
    var el = overlay && overlay.querySelector('#auth-error');
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
  }

  function bindCard() {
    var close = overlay.querySelector('#auth-close');
    if (close) close.addEventListener('click', closePortal);
    var toSignup = overlay.querySelector('#auth-to-signup');
    if (toSignup) toSignup.addEventListener('click', function () { mode = 'signup'; renderCard(); });
    var toSignin = overlay.querySelector('#auth-to-signin');
    if (toSignin) toSignin.addEventListener('click', function () { mode = 'signin'; renderCard(); });
    var passMode = overlay.querySelector('#auth-password-mode');
    if (passMode) passMode.addEventListener('click', function () { mode = 'password'; renderCard(); });
    ['auth-terms', 'auth-privacy'].forEach(function (id) {
      var a = overlay.querySelector('#' + id);
      if (a) a.addEventListener('click', function (e) {
        e.preventDefault();
        setError('Dokumen ini disiapkan bareng backend login.');
      });
    });
    var form = overlay.querySelector('#auth-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = overlay.querySelector('#auth-email').value;
      if (!validEmail(email)) { setError('Isi alamat email yang valid.'); return; }
      setError('Backend login belum aktif. Portal ini siap disambungkan ke Supabase.');
    });
    var segIn = overlay.querySelector('#auth-seg-signin');
    if (segIn) segIn.addEventListener('click', function () { mode = 'password'; renderCard(); });
    var segUp = overlay.querySelector('#auth-seg-signup');
    if (segUp) segUp.addEventListener('click', function () { mode = 'password-signup'; renderCard(); });
    var forgot = overlay.querySelector('#auth-forgot');
    if (forgot) forgot.addEventListener('click', function (e) {
      e.preventDefault();
      setError('Reset kata sandi aktif setelah backend login tersambung.');
    });
    var passForm = overlay.querySelector('#auth-password-form');
    if (passForm) {
      var emailEl = overlay.querySelector('#auth-email');
      var passEl = overlay.querySelector('#auth-pass');
      var confirmEl = overlay.querySelector('#auth-pass-confirm');
      var submit = overlay.querySelector('#auth-password-submit');
      function passwordsMatch() { return !confirmEl || passEl.value === confirmEl.value; }
      function sync() {
        submit.disabled = !(validEmail(emailEl.value) && passEl.value.length >= 6 && passwordsMatch());
        if (confirmEl && confirmEl.value && !passwordsMatch()) setError('Kata sandi tidak sama. Cek lagi.');
        else if (confirmEl) setError('');
      }
      emailEl.addEventListener('input', sync);
      passEl.addEventListener('input', sync);
      if (confirmEl) confirmEl.addEventListener('input', sync);
      sync();
      passForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (confirmEl && !passwordsMatch()) { setError('Kata sandi tidak sama. Cek lagi.'); return; }
        if (submit.disabled) return;
        setError('Backend login belum aktif. Portal ini siap disambungkan ke Supabase.');
      });
    }
    var email = overlay.querySelector('#auth-email');
    if (email) email.focus();
  }

  function renderCard() {
    if (!overlay) return;
    var center = overlay.querySelector('#auth-center');
    var isPassword = mode === 'password' || mode === 'password-signup';
    overlay.classList.toggle('auth-password-open', isPassword);
    center.innerHTML = isPassword ? passwordSheetHtml() : cardHtml();
    document.title = (mode === 'signup' || mode === 'password-signup' ? 'Buat akun' : 'Masuk') + ' · AlfaSaku';
    bindCard();
  }

  function openPortal() {
    closePortal();
    mode = 'signin';
    overlay = document.createElement('div');
    overlay.className = 'auth-overlay';
    overlay.innerHTML = portalHtml();
    document.body.appendChild(overlay);
    document.body.classList.add('auth-open');
    window.setTimeout(renderCard, 450);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('btn-open-login');
    if (btn) btn.addEventListener('click', openPortal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay) closePortal();
    });
  });

  window.AlfaAuth = { open: openPortal, close: closePortal };
})();
