/* ============================================================
   AlfaSaku — logika gerak landing (vanilla JS, tanpa library)
   Pola gerak: referensi Oyenza, lihat MOTION-REFERENCE.md.
   Hormati prefers-reduced-motion.
   ============================================================ */
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $(s, el) { return (el || document).querySelector(s); }
  function $all(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function formatNum(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  /* ---------- count-up angka (rAF + ease-out) ---------- */
  function countUp(el, target, opts) {
    if (!el) return;
    opts = opts || {};
    var prefix = opts.prefix || '', suffix = opts.suffix || '', dur = opts.dur || 900;
    if (reduced || dur <= 0) {
      el.textContent = prefix + formatNum(target) + suffix;
      return;
    }
    if (el._raf) cancelAnimationFrame(el._raf);
    var start = null;
    function frame(now) {
      if (!start) start = now;
      var p = Math.min((now - start) / dur, 1);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = prefix + formatNum(target * e) + suffix;
      if (p < 1) el._raf = requestAnimationFrame(frame);
    }
    el._raf = requestAnimationFrame(frame);
  }

  /* ---------- toast kecil (untuk tombol Pasang di ponsel) ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  /* ---------- navbar + sticky bottom bar saat scroll ---------- */
  var nav = $('.landing-nav');
  var cta = $('#sticky-cta');
  function onScroll() {
    var y = window.scrollY || 0;
    if (nav) nav.classList.toggle('scrolled', y > 8);
    if (cta) cta.classList.toggle('show', y > 500);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- scroll-reveal (IntersectionObserver + stagger) ---------- */
  $all('.feat-grid').forEach(function (grid) {
    $all(':scope > *', grid).forEach(function (c, i) { c.dataset.delay = (i % 3) * 90; });
  });
  (function initReveal() {
    var els = $all('.reveal');
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        el.style.transitionDelay = (el.dataset.delay || 0) + 'ms';
        el.classList.add('in');
        io.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });
  })();

  /* ---------- angka hero mockup: count-up saat load ---------- */
  var mockTotalEl = $('#mock-total');
  var mockTotal = 1240000;
  if (mockTotalEl) countUp(mockTotalEl, mockTotal, { prefix: 'Rp ', dur: 900 });

  /* ---------- stats band: count-up saat masuk viewport ---------- */
  (function initStats() {
    var band = $('.stats-band');
    if (!band) return;
    function run() {
      $all('.stat-num', band).forEach(function (el) {
        countUp(el, parseInt(el.dataset.count || '0', 10), {
          prefix: el.dataset.prefix || '',
          suffix: el.dataset.suffix || '',
          dur: 1000
        });
      });
    }
    if (reduced || !('IntersectionObserver' in window)) { run(); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { run(); io.disconnect(); }
      });
    }, { threshold: 0.3 });
    io.observe(band);
  })();

  /* ---------- seksi "Satu angka": count-up + ketuk batang ---------- */
  (function initOneNum() {
    var totalEl = $('#one-num-total');
    if (totalEl) {
      var target = parseInt(totalEl.dataset.total || '1264000', 10);
      var run = function () {
        // countUp memakai prefix "Rp " polos; angka besar di sini pakai <small>Rp</small> di HTML,
        // jadi jalankan tanpa prefix lalu biarkan <small> tetap di depan.
        if (reduced) { totalEl.innerHTML = '<small>Rp&nbsp;</small>' + formatNum(target); return; }
        if (totalEl._raf) cancelAnimationFrame(totalEl._raf);
        var start = null;
        (function frame(now) {
          if (!start) start = now;
          var p = Math.min((now - start) / 900, 1);
          var e = 1 - Math.pow(1 - p, 3);
          totalEl.innerHTML = '<small>Rp&nbsp;</small>' + formatNum(target * e);
          if (p < 1) totalEl._raf = requestAnimationFrame(frame);
        })(performance.now());
      };
      if (reduced || !('IntersectionObserver' in window)) { run(); } else {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { run(); io.disconnect(); }
          });
        }, { threshold: 0.3 });
        io.observe(totalEl);
      }
    }
    var wealthEl = $('#wealth-total');
    if (wealthEl) {
      var wTarget = parseInt(wealthEl.dataset.total || '1912480000', 10);
      var wRun = function () {
        if (reduced) { wealthEl.innerHTML = '<small>Rp&nbsp;</small>' + formatNum(wTarget); return; }
        if (wealthEl._raf) cancelAnimationFrame(wealthEl._raf);
        var wStart = null;
        (function wFrame(now) {
          if (!wStart) wStart = now;
          var p = Math.min((now - wStart) / 1100, 1);
          var e = 1 - Math.pow(1 - p, 3);
          wealthEl.innerHTML = '<small>Rp&nbsp;</small>' + formatNum(wTarget * e);
          if (p < 1) wealthEl._raf = requestAnimationFrame(wFrame);
        })(performance.now());
      };
      if (reduced || !('IntersectionObserver' in window)) { wRun(); } else {
        var wIo = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { wRun(); wIo.disconnect(); }
          });
        }, { threshold: 0.3 });
        wIo.observe(wealthEl);
      }
    }
    var bars = $('#one-num-bars');
    var detail = $('#one-num-detail');
    var labels = $('#one-num-labels');
    if (bars && detail) {
      $all('button', bars).forEach(function (btn, i) {
        btn.style.setProperty('--idx', i);
        btn.addEventListener('click', function () {
          $all('button', bars).forEach(function (b) { b.classList.remove('on'); });
          btn.classList.add('on');
          if (labels) $all('span', labels).forEach(function (s, j) { s.classList.toggle('on', j === i); });
          detail.textContent = btn.dataset.day + ' · Rp ' + formatNum(parseInt(btn.dataset.amt || '0', 10)) + ' · rata-rata Rp203 rb/hari untuk 14 hari terakhir';
        });
      });
    }
  })();

  /* ---------- seksi "Tanya": demo chat interaktif (contoh) ---------- */
  (function initAskDemo() {
    var chat = $('#ask-demo-chat');
    if (!chat) return;
    var kopiHtml = chat.innerHTML;
    var langgananHtml =
      '<div class="ask-bubble ask-user chat-in">Langganan apa yang paling mahal?</div>' +
      '<div class="ask-bubble ask-ai chat-in">Yang paling mahal: <strong>Netflix — Rp 120.000 / bulan</strong>, tiap tanggal 18. Total semua langgananmu Rp 263.900 / bulan untuk 4 layanan.</div>' +
      '<div class="ask-bubble ask-ai chat-in"><div style="font-weight:800">🧾 Langgananmu</div>' +
      '<div class="small muted" style="margin-top:4px">Netflix Rp 120.000 · YouTube Premium Rp 69.000 · Spotify Rp 59.900 · iCloud+ Rp 15.000</div></div>';
    $all('.ask-demo').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $all('.ask-demo').forEach(function (b) { b.classList.remove('on'); });
        btn.classList.add('on');
        chat.innerHTML = btn.dataset.demo === 'langganan' ? langgananHtml : kopiHtml;
        $all('.ask-bubble', chat).forEach(function (b, i) {
          b.style.animationDelay = (i * 0.12) + 's';
          b.classList.add('chat-in');
        });
      });
    });
  })();

  /* ---------- mockup hero: transaksi baru masuk berkala ---------- */
  var MOCK_POOL = [
    { ico: '🍜', name: 'Mie ayam', sub: 'Makan & Minum · Tunai', amt: 13000 },
    { ico: '🅿️', name: 'Parkir', sub: 'Transport · Tunai', amt: 5000 },
    { ico: '🧋', name: 'Es teh', sub: 'Minuman · GoPay', amt: 8000 },
    { ico: '⛽', name: 'Bensin', sub: 'Transport · QRIS', amt: 30000 },
    { ico: '🛒', name: 'Belanja harian', sub: 'Belanja · QRIS', amt: 47000 }
  ];
  (function initMockSim() {
    var box = $('#mock-tx');
    if (!box || reduced) return;
    var idx = 0;
    setInterval(function () {
      if (document.hidden) return;
      var tx = MOCK_POOL[idx++ % MOCK_POOL.length];
      var row = document.createElement('div');
      row.className = 'tx mock-tx-new';
      row.innerHTML = '<div class="tx-ico">' + tx.ico + '</div>' +
        '<div class="tx-body"><div class="tx-name">' + tx.name + '</div>' +
        '<div class="tx-sub">' + tx.sub + '</div></div>' +
        '<div class="tx-amt out">−Rp ' + formatNum(tx.amt) + '</div>';
      box.insertBefore(row, box.firstChild);
      while (box.children.length > 4) box.removeChild(box.lastChild);
      mockTotal += tx.amt;
      countUp(mockTotalEl, mockTotal, { prefix: 'Rp ', dur: 400 });
    }, 4500);
  })();

  /* ---------- tab "Pilih caramu mencatat" ---------- */
  function waveHtml() {
    var h = [45, 70, 35, 85, 55, 95, 60, 80, 40, 90, 50, 75, 38, 65];
    return '<div class="wave" aria-hidden="true">' + h.map(function (v, i) {
      return '<i style="--h:' + v + '%;--d:' + (i * 0.06).toFixed(2) + 's"></i>';
    }).join('') + '</div>';
  }
  var TABS = {
    otomatis: {
      title: 'Gmail yang bekerja.',
      desc: 'Hubungkan Gmail, bukti bayar dari bank dan e-wallet tercatat sendiri. Hanya email pembayaran yang dibaca, token tidak pernah disimpan.',
      stats: [
        { n: 0, label: 'ketikan' },
        { n: 7, label: 'bank & e-wallet' },
        { n: 100, suffix: '%', label: 'seizinmu' }
      ],
      screen: '<div class="small muted">Tercatat otomatis · dari Gmail</div>' +
        '<div class="divider"></div>' +
        '<div class="tx"><div class="tx-ico">☕</div><div class="tx-body"><div class="tx-name">Kopi Senja</div><div class="tx-sub">Kopi · GoPay · dari Gmail</div></div><div class="tx-amt out">−Rp 25.000</div></div>' +
        '<div class="tx"><div class="tx-ico">🍜</div><div class="tx-body"><div class="tx-name">Nasi goreng</div><div class="tx-sub">Makan &amp; Minum · Tunai</div></div><div class="tx-amt out">−Rp 22.000</div></div>' +
        '<div style="margin-top:14px"><span class="badge badge-dark">0 ketikan</span></div>'
    },
    suara: {
      title: 'Ngomong, langsung tercatat.',
      desc: 'Tekan tombol suara, sebutkan catatanmu — misal "kopi dua puluh lima ribu" — nominal dan catatan terisi sendiri.',
      stats: [
        { n: 5, suffix: ' detik', label: 'satu transaksi' },
        { n: 1, label: 'kalimat saja' },
        { n: 0, label: 'ketikan' }
      ],
      screen: '<div class="small muted">Catat pakai suara</div>' +
        waveHtml() +
        '<div class="card card-soft" style="padding:14px;font-weight:700">“kopi dua puluh lima ribu”</div>' +
        '<div class="tx" style="margin-top:10px"><div class="tx-ico">☕</div><div class="tx-body"><div class="tx-name">Kopi</div><div class="tx-sub">Kopi · Tunai</div></div><div class="tx-amt out">−Rp 25.000</div></div>'
    },
    struk: {
      title: 'Foto struk, jadi catatan.',
      desc: 'Foto struk dari galeri atau Share langsung dari aplikasi lain. Struk masuk sebagai draft, kamu yang konfirmasi.',
      stats: [
        { n: 1, label: 'foto struk' },
        { n: 5, suffix: ' detik', label: 'jadi draft' },
        { n: 0, label: 'ketik manual' }
      ],
      screen: '<div class="small muted">Struk dikenali</div>' +
        '<div class="receipt" style="margin-top:12px">' +
        '<div class="r-row"><span>KOPI SENJA</span><span>25 Nov 2026</span></div>' +
        '<div class="r-row"><span>1x Kopi Susu</span><span>Rp 25.000</span></div>' +
        '<div class="r-row r-total"><span>TOTAL</span><span>Rp 25.000</span></div></div>' +
        '<div style="margin-top:14px"><span class="badge badge-dark">Jadi draft — tinggal konfirmasi</span></div>'
    },
    mutasi: {
      title: 'Pindahan dari aplikasi lama.',
      desc: 'Punya riwayat di tempat lain? Impor file CSV — ratusan transaksi masuk sekaligus, tanpa ketik ulang.',
      stats: [
        { n: 1, label: 'file CSV' },
        { n: 128, suffix: '+', label: 'transaksi sekaligus' },
        { n: 0, label: 'ketikan' }
      ],
      screen: '<div class="small muted">Impor CSV · riwayat lama</div>' +
        '<div class="divider"></div>' +
        '<div class="tx"><div class="tx-ico">💼</div><div class="tx-body"><div class="tx-name">Gaji</div><div class="tx-sub">Gaji · BCA · 25 Nov</div></div><div class="tx-amt in">+Rp 8.500.000</div></div>' +
        '<div class="tx"><div class="tx-ico">🛒</div><div class="tx-body"><div class="tx-name">Belanja harian</div><div class="tx-sub">Belanja · QRIS · 24 Nov</div></div><div class="tx-amt out">−Rp 47.000</div></div>' +
        '<div style="margin-top:14px"><span class="badge badge-dark">128 transaksi diimpor</span></div>'
    }
  };

  function renderTab(key, animate) {
    var t = TABS[key];
    if (!t) return;
    $all('.tabs-seg button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === key); });
    var screen = $('#tab-screen');
    if (screen) screen.innerHTML = '<div class="tab-screen">' + t.screen + '</div>';
    var title = $('#tab-title'), desc = $('#tab-desc');
    if (title) {
      title.textContent = t.title;
      title.classList.remove('tab-swap'); void title.offsetWidth; title.classList.add('tab-swap');
    }
    if (desc) {
      desc.textContent = t.desc;
      desc.classList.remove('tab-swap'); void desc.offsetWidth; desc.classList.add('tab-swap');
    }
    var stats = $('#tab-stats');
    if (stats) {
      stats.innerHTML = t.stats.map(function (s) {
        return '<div class="tstat"><div class="tstat-num" data-n="' + s.n + '" data-suffix="' + (s.suffix || '') + '">' +
          (s.prefix || '') + '0' + (s.suffix || '') + '</div>' +
          '<div class="tstat-label">' + s.label + '</div></div>';
      }).join('');
      $all('.tstat-num', stats).forEach(function (el) {
        if (animate) {
          countUp(el, parseInt(el.dataset.n, 10), { suffix: el.dataset.suffix || '', dur: 700 });
        } else {
          el.textContent = (el.dataset.prefix || '') + formatNum(parseInt(el.dataset.n, 10)) + (el.dataset.suffix || '');
        }
      });
    }
  }
  $all('.tabs-seg button').forEach(function (b) {
    b.addEventListener('click', function () { renderTab(b.dataset.tab, true); });
  });
  renderTab('otomatis', false);

  /* ---------- tombol "Pasang di ponsel" (PWA install) ---------- */
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
  });
  $all('[data-install]').forEach(function (installBtn) {
    installBtn.addEventListener('click', function () {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () { deferredPrompt = null; });
      } else {
        toast('Di Chrome Android: menu ⋮ → Instal aplikasi. Di iPhone: Bagikan → Tambah ke Layar Utama.');
      }
    });
  });
})();
