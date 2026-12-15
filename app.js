/* ============================================================
   DOMPET MALEY — logika aplikasi (vanilla JS, tanpa framework)
   ============================================================ */
(function () {
  'use strict';

  /* ---------- nama aplikasi (satu sumber: config.js) ---------- */
  function appName() {
    return (window.ALFA_CONFIG && window.ALFA_CONFIG.APP_NAME) || 'AlfaSaku';
  }
  function appSlug() {
    return appName().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'alfasaku';
  }
  function applyAppName() {
    document.title = appName() + ' — Catat uangmu. Gratis selamanya.';
    $all('[data-app-name]').forEach(function (el) { el.textContent = appName(); });
  }

  /* ---------- util ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $all(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function fmtRp(n) {
    n = Math.round(n || 0);
    return 'Rp ' + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function fmtShort(n) {
    if (n >= 1e9) return 'Rp ' + (n / 1e9).toFixed(1).replace('.', ',') + ' M';
    if (n >= 1e6) return 'Rp ' + (n / 1e6).toFixed(1).replace('.', ',') + ' jt';
    if (n >= 1e3) return 'Rp ' + Math.round(n / 1e3) + ' rb';
    return fmtRp(n);
  }
  function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function todayKey() { var d = new Date(); return d.toISOString().slice(0, 10); }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  /* ---------- gerak: hormati prefers-reduced-motion ---------- */
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* Transisi angka dashboard (count-up halus, bukan ganti mendadak). */
  function animateNumber(el, to, fmt) {
    if (!el) return;
    if (reducedMotion) { el.textContent = fmt(to); el._val = to; return; }
    var from = (typeof el._val === 'number') ? el._val : 0;
    if (el._raf) cancelAnimationFrame(el._raf);
    if (from === to) { el.textContent = fmt(to); el._val = to; return; }
    var start = null, dur = 500;
    (function tick(now) {
      if (!start) start = now;
      var p = Math.min((now - start) / dur, 1);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if (p < 1) el._raf = requestAnimationFrame(tick);
      else el._val = to;
    })(performance.now());
  }
  var chartAnim = { raf: 0 };

  var state = {
    view: 'dashboard',
    month: monthKey(new Date()),
    selectedDay: null,
    addType: 'out',
    addCat: null,
    addWallet: null,
    txFilter: '',
    txType: 'all',
    cats: [],
    wallets: [],
    txs: [],
    assets: [],
    subs: [],
    splits: [],
    splitFriends: []
  };

  /* ---------- init ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    applyAppName();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('../sw.js').then(function (reg) {
        if (reg.update) reg.update();
      }).catch(function () { /* offline tetap jalan */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (sessionStorage.getItem('alfasaku-sw-reloaded')) return;
        sessionStorage.setItem('alfasaku-sw-reloaded', '1');
        window.location.reload();
      });
      /* Struk masuk lewat share_target: SW memberitahu app yang sedang terbuka. */
      navigator.serviceWorker.addEventListener('message', function (e) {
        if (e.data && e.data.type === 'alfasaku-share') {
          loadAll().then(function () {
            renderAll();
            toast((e.data.count || 1) + ' struk masuk Draft.');
          });
        }
      });
    }
    AlfaDB.ready().then(loadAll).then(function () {
      bindNav();
      bindAdd();
      bindVoice();
      bindTx();
      bindBudget();
      bindSettings();
      bindDrafts();
      bindAsk();
      route();
      showView('dashboard');
      autoChargeSubs().then(function (charged) {
        renderAll();
        if (charged.length) toast('Langganan tercatat otomatis: ' + charged.join(', ') + '.');
        if (window.DriveBackup) DriveBackup.maybeAutoBackup();
        if (window.MarketPrices) refreshMarketPrices(false).then(function (changed) { if (changed) renderAll(); });
      });
    }).catch(function (e) {
      document.body.innerHTML = '<div style="padding:40px 20px;font-family:sans-serif"><h1>' + esc(appName()) + '</h1><p>Browser ini tidak mendukung IndexedDB. Coba Chrome atau Safari terbaru.</p><p style="color:#666">' + esc(e && e.message || e) + '</p></div>';
    });
  });

  function loadAll() {
    return Promise.all([
      AlfaDB.allCats().then(function (c) { state.cats = c; }),
      AlfaDB.allWallets().then(function (w) { state.wallets = w; return migrateWalletKinds(); }),
      AlfaDB.allTx().then(function (t) { state.txs = t; }),
      (AlfaDB.allAssets ? AlfaDB.allAssets() : Promise.resolve([])).then(function (a) { state.assets = a; }),
      (AlfaDB.allSubs ? AlfaDB.allSubs() : Promise.resolve([])).then(function (s) { state.subs = s; }),
      AlfaDB.kvGet('splits-v1').then(function (s) { state.splits = Array.isArray(s) ? s : []; }),
      AlfaDB.kvGet('split-friends-v1').then(function (s) { state.splitFriends = Array.isArray(s) ? s : []; })
    ]).then(function () { return cleanupGmailDrafts(); });
  }

  function route() {
    // dukung #add, #drafts, #budget dari shortcut / share_target
    var h = location.hash.replace('#', '');
    if (h === 'add') showView('add');
    else if (h === 'drafts') { showView('tx'); switchTxTab('drafts'); }
    else if (h === 'budget') showView('budget');
    window.addEventListener('hashchange', route);
  }

  function showView(name) {
    state.view = name;
    $all('.view').forEach(function (v) { v.classList.toggle('on', v.id === 'view-' + name); });
    $all('.bottomnav button[data-view]').forEach(function (b) { b.classList.toggle('on', b.dataset.view === name); });
    window.scrollTo(0, 0);
    if (name === 'add' && state.voiceAuto && (window.SpeechRecognition || window.webkitSpeechRecognition)) {
      setTimeout(function () { if (state.view === 'add') startVoiceRec(); }, 400);
    }
    if (name === 'dashboard') { renderDashboard(); if (window.AlfaAuth && window.AlfaAuth.syncServerSplits) window.AlfaAuth.syncServerSplits(false); }
    if (name === 'tx') { renderTxList(); setTimeout(function () { state._flashTx = null; }, 900); }
    if (name === 'budget') renderBudget();
    if (name === 'settings') renderSettings();
    if (name === 'chat' && window.AlfaChat) window.AlfaChat.render();
    if (name === 'bisnis' && window.AlfaBisnis) window.AlfaBisnis.render();
  }

  function bindNav() {
    $all('.bottomnav button[data-view]').forEach(function (b) {
      b.addEventListener('click', function () { showView(b.dataset.view); });
    });
    $('#fab-add').addEventListener('click', function () { showView('add'); });
    $all('[data-goto]').forEach(function (el) {
      el.addEventListener('click', function () { showView(el.dataset.goto); });
    });
  }

  function renderAll() {
    renderDashboard();
    renderTxList();
    renderBudget();
    renderSettings();
    updateDraftBadge();
  }

  function monthTx(month) {
    return state.txs.filter(function (t) { return (t.date || '').slice(0, 7) === month; });
  }
  function sumBy(list, type) {
    return list.filter(function (t) { return t.type === type; })
      .reduce(function (a, t) { return a + (Number(t.amount) || 0); }, 0);
  }
  function catOf(id) {
    var c = state.cats.find(function (x) { return x.id === id; });
    return c || { id: id, name: id, icon: '📦', type: 'out' };
  }
  function walletOf(id) {
    var w = state.wallets.find(function (x) { return x.id === id; });
    return w || { id: id, name: id };
  }

  // Jenis dompet: bank | ewallet | tunai | lain.
  // BUG 28 Nov 2026: tambah dompet dulu cuma tanya nama lewat prompt() lalu
  // hardcode kind 'lain' — DANA dll selalu tersimpan sebagai "lain" dan tidak
  // bisa diubah karena baris dompet cuma punya tombol Hapus. Perbaikan:
  // tambah/ubah dompet sekarang pakai sheet dgn pilihan kategori + tebakan
  // otomatis dari nama, dan baris dompet punya tombol Ubah.
  var WALLET_KINDS = [
    { id: 'bank', label: 'Bank' },
    { id: 'ewallet', label: 'E-wallet' },
    { id: 'tunai', label: 'Tunai' },
    { id: 'lain', label: 'Lain' }
  ];
  function guessWalletKind(name) {
    var n = (name || '').trim().toLowerCase();
    if (!n) return 'lain';
    if (['dana', 'ovo', 'gopay', 'go-pay', 'shopeepay', 'shopee pay', 'linkaja'].indexOf(n) > -1) return 'ewallet';
    if (['bca', 'bri', 'mandiri', 'livin', 'bni', 'cimb', 'danamon', 'permata', 'btn', 'mega', 'bsi', 'jago', 'blu', 'seabank'].indexOf(n) > -1) return 'bank';
    if (n === 'tunai' || n === 'cash') return 'tunai';
    return 'lain';
  }
  function kindLabel(kind) {
    var k = WALLET_KINDS.filter(function (x) { return x.id === kind; })[0];
    return k ? k.label : (kind || 'Lain');
  }
  // Migrasi sekali jalan: dompet yang dulu tersimpan paksa 'lain' padahal
  // namanya merek yang jelas (mis. DANA) diperbaiki kategorinya otomatis.
  // Hanya menyentuh kind 'lain'/kosong; pilihan user yang sengaja tidak diubah.
  function migrateWalletKinds() {
    return AlfaDB.kvGet('wallet-kind-fix-v1').then(function (done) {
      if (done) return;
      var fixes = state.wallets.filter(function (w) {
        return (!w.kind || w.kind === 'lain') && guessWalletKind(w.name) !== 'lain';
      });
      var saves = fixes.map(function (w) {
        w.kind = guessWalletKind(w.name);
        return AlfaDB.saveWallet(w);
      });
      return Promise.all(saves).then(function () { return AlfaDB.kvSet('wallet-kind-fix-v1', '1'); });
    });
  }
  // Bersih-bersih sekali jalan (28 Nov 2026): sync Gmail pertama menarik
  // 23 draft sampah (newsletter, lamaran kerja, promo) karena query Gmail
  // mengandung "berhasil" dan parser belum punya gerbang pembayaran.
  // Hapus draft Gmail lama yang tidak lolos gerbang: tanpa nominal dan
  // tanpa pengirim/kata pembayaran. Draft suara/share tidak disentuh.
  function cleanupGmailDrafts() {
    if (!window.GmailSync || !GmailSync.isKnownSender || !GmailSync.hasPaymentWord) return Promise.resolve();
    return AlfaDB.kvGet('gmail-draft-cleanup-v1').then(function (done) {
      if (done) return;
      return AlfaDB.allDrafts().then(function (ds) {
        var junk = ds.filter(function (d) {
          if (d.source !== 'gmail') return false;
          var text = (d.raw || '') + ' ' + (d.merchant || '') + ' ' + (d.note || '');
          if (GmailSync.isKnownSender(text)) return false;
          if (d.amount > 0 && GmailSync.hasPaymentWord(text)) return false;
          return true;
        });
        var dels = junk.map(function (d) { return AlfaDB.deleteDraft(d.id); });
        return Promise.all(dels).then(function () { return AlfaDB.kvSet('gmail-draft-cleanup-v1', '1'); });
      });
    });
  }

  /* ---------- dashboard ---------- */
  function renderDashboard() {
    var now = new Date();
    var m = state.month;
    var y = parseInt(m.slice(0, 4), 10), mo = parseInt(m.slice(5, 7), 10) - 1;
    var prev = monthKey(new Date(y, mo - 1, 1));
    var list = monthTx(m), prevList = monthTx(prev);
    var out = sumBy(list, 'out'), inn = sumBy(list, 'in');
    var outPrev = sumBy(prevList, 'out');

    $('#dash-month').textContent = monthName(m);
    animateNumber($('#dash-out'), out, fmtRp);
    animateNumber($('#dash-in'), inn, function (v) { return '+' + fmtRp(v); });
    var diff = out - outPrev;
    var diffEl = $('#dash-diff');
    if (outPrev === 0 && out === 0) { diffEl.textContent = 'Belum ada pengeluaran bulan ini.'; }
    else if (outPrev === 0) { diffEl.textContent = 'Bulan lalu ' + fmtRp(0) + ' — ini pengeluaran pertama yang tercatat.'; }
    else if (diff > 0) { diffEl.textContent = 'Lebih banyak ' + fmtRp(diff) + ' dibanding bulan lalu (' + fmtRp(outPrev) + ').'; }
    else if (diff < 0) { diffEl.textContent = 'Lebih hemat ' + fmtRp(-diff) + ' dibanding bulan lalu (' + fmtRp(outPrev) + ').'; }
    else { diffEl.textContent = 'Sama persis dengan bulan lalu (' + fmtRp(outPrev) + ').'; }
    /* pill banding bulan lalu + rata-rata per hari ("Satu angka") */
    var pill = $('#dash-compare-pill');
    if (pill) {
      if (outPrev === 0 && out === 0) { pill.hidden = true; }
      else if (outPrev > 0 && Math.abs(diff) <= 0.05 * outPrev) { pill.hidden = false; pill.textContent = '＝ Hampir sama dengan bulan lalu'; }
      else if (diff > 0) { pill.hidden = false; pill.textContent = '↑ Lebih banyak ' + fmtShort(diff); }
      else if (diff < 0) { pill.hidden = false; pill.textContent = '↓ Lebih hemat ' + fmtShort(-diff); }
      else { pill.hidden = false; pill.textContent = '＝ Sama dengan bulan lalu'; }
    }
    var dim0 = daysInMonth(y, mo);
    var isCur0 = m === monthKey(now);
    var elapsed = isCur0 ? now.getDate() : dim0;
    var avg = out > 0 ? Math.round(out / Math.max(elapsed, 1)) : 0;
    var avgEl = $('#dash-avg'); if (avgEl) avgEl.textContent = fmtRp(avg) + ' / hari';
    var avgEl2 = $('#dash-daily-avg'); if (avgEl2) avgEl2.textContent = fmtRp(avg) + ' / hari';
    var sumEl = $('#dash-daily-summary');
    if (sumEl) sumEl.textContent = out > 0
      ? fmtRp(avg) + ' /hari untuk ' + elapsed + ' hari · ketuk satu batang untuk melihat transaksi hari itu.'
      : 'Ketuk satu batang untuk melihat transaksi hari itu.';

    // anggaran + sisa aman per hari
    AlfaDB.getBudget(m).then(function (b) {
      var box = $('#dash-budget');
      var safeEl = $('#dash-safe');
      if (!b || !b.amount) {
        if (safeEl) safeEl.textContent = 'Belum ada anggaran';
        box.innerHTML = '<div class="muted small" style="margin-bottom:8px">Belum ada anggaran bulan ini.</div>' +
          '<button class="btn btn-ghost btn-sm" data-goto="budget">Pasang anggaran</button>';
        bindGoto(box);
        return;
      }
      var dim = daysInMonth(y, mo);
      var today = now.getDate();
      var isCurrent = m === monthKey(now);
      var daysLeft = isCurrent ? Math.max(dim - today + 1, 1) : 1;
      var remain = b.amount - out;
      var perDay = Math.max(Math.floor(remain / daysLeft), 0);
      if (safeEl) safeEl.textContent = fmtRp(perDay) + ' / hari';
      var pct = Math.min(Math.round(out / b.amount * 100), 100);
      box.innerHTML =
        '<div class="row"><div><div class="small muted">Anggaran ' + monthName(m) + '</div>' +
        '<div style="font-weight:800;font-size:19px;letter-spacing:-0.02em">' + fmtRp(b.amount) + '</div></div>' +
        '<span class="badge">' + pct + '% terpakai</span></div>' +
        '<div class="bar-track" style="margin:12px 0 10px"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="row"><div><div class="small muted">Sisa aman per hari</div>' +
        '<div style="font-weight:800;font-size:22px;letter-spacing:-0.02em">' + fmtRp(perDay) + ' / hari</div></div>' +
        '<div style="text-align:right"><div class="small muted">Sisa anggaran</div>' +
        '<div style="font-weight:800">' + fmtRp(remain) + '</div></div></div>' +
        (remain < 0 ? '<div class="small" style="margin-top:8px;font-weight:700">Anggaran terlampaui ' + fmtRp(-remain) + '.</div>' : '');
      var bfill = box.querySelector('.bar-fill');
      if (bfill) {
        var bw = bfill.style.width;
        bfill.style.width = '0%';
        requestAnimationFrame(function () { requestAnimationFrame(function () { bfill.style.width = bw; }); });
      }
    });

    drawDailyChart(list, y, mo);
    renderCatBars(list);
    renderDayDetail();
    renderSplits();
    renderWealth();
    renderSubs();
  }

  function bindGoto(scope) {
    $all('[data-goto]', scope).forEach(function (el) {
      el.addEventListener('click', function () { showView(el.dataset.goto); });
    });
  }

  function monthName(m) {
    var months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return months[parseInt(m.slice(5, 7), 10) - 1] + ' ' + m.slice(0, 4);
  }

  function drawDailyChart(list, y, mo) {
    var cv = $('#chart-daily');
    if (!cv) return;
    var dim = daysInMonth(y, mo);
    var perDay = new Array(dim + 1).fill(0);
    list.forEach(function (t) {
      if (t.type === 'out') {
        var d = parseInt((t.date || '').slice(8, 10), 10);
        if (d >= 1 && d <= dim) perDay[d] += Number(t.amount) || 0;
      }
    });
    var max = Math.max.apply(null, perDay.concat([1]));
    var dpr = window.devicePixelRatio || 1;
    var W = cv.clientWidth || 600, H = 170;
    cv.width = W * dpr; cv.height = H * dpr;
    var ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    var gap = 3, bw = (W - gap * (dim - 1)) / dim;
    var today = new Date();
    var isCurrent = (y === today.getFullYear() && mo === today.getMonth());
    cv._bars = [];
    /* Batang tumbuh dari 0 (animasi) — posisi x/w tetap, hanya tinggi yang diskala. */
    function drawFrame(prog) {
      ctx.clearRect(0, 0, W, H);
      cv._bars = [];
      for (var d = 1; d <= dim; d++) {
        var hFull = Math.max(perDay[d] / max * (H - 28), perDay[d] > 0 ? 3 : 0);
        var h = hFull * prog;
        var x = (d - 1) * (bw + gap);
        var isSel = state.selectedDay === d;
        var isToday = isCurrent && d === today.getDate();
        ctx.fillStyle = isSel || isToday ? '#0A0A0A' : (perDay[d] > 0 ? '#A1A1A6' : '#EBEBEF');
        ctx.beginPath();
        var r = Math.min(4, bw / 2);
        ctx.roundRect(x, H - 24 - h, bw, Math.max(h, 0), [r, r, 0, 0]);
        ctx.fill();
        if (d === 1 || d % 5 === 0 || d === dim) {
          ctx.fillStyle = '#6E6E73';
          ctx.font = '11px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(d), x + bw / 2, H - 8);
        }
        cv._bars.push({ x: x, w: bw, day: d });
      }
    }
    if (chartAnim.raf) cancelAnimationFrame(chartAnim.raf);
    if (reducedMotion) { drawFrame(1); }
    else {
      var cStart = null, cDur = 450;
      (function cTick(now) {
        if (!cStart) cStart = now;
        var p = Math.min((now - cStart) / cDur, 1);
        var e = 1 - Math.pow(1 - p, 3);
        drawFrame(e);
        if (p < 1) chartAnim.raf = requestAnimationFrame(cTick);
      })(performance.now());
    }
    cv.onclick = function (e) {
      var rect = cv.getBoundingClientRect();
      var px = e.clientX - rect.left;
      var hit = (cv._bars || []).find(function (b) { return px >= b.x && px <= b.x + b.w + 3; });
      if (hit) {
        state.selectedDay = state.selectedDay === hit.day ? null : hit.day;
        drawDailyChart(list, y, mo);
        renderDayDetail();
      }
    };
  }

  function renderCatBars(list) {
    var box = $('#cat-bars');
    var byCat = {};
    list.forEach(function (t) {
      if (t.type !== 'out') return;
      byCat[t.cat] = (byCat[t.cat] || 0) + (Number(t.amount) || 0);
    });
    var rows = Object.keys(byCat).map(function (k) { return { cat: k, amt: byCat[k] }; })
      .sort(function (a, b) { return b.amt - a.amt; }).slice(0, 6);
    if (!rows.length) { box.innerHTML = '<div class="muted small">Belum ada pengeluaran bulan ini.</div>'; return; }
    var max = rows[0].amt;
    box.innerHTML = rows.map(function (r) {
      var c = catOf(r.cat);
      var w = Math.round(r.amt / max * 100);
      return '<div class="bar-row"><div class="bar-label">' + esc(c.icon + ' ' + c.name) + '</div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:0%" data-w="' + w + '%"></div></div>' +
        '<div class="bar-val">' + fmtShort(r.amt) + '</div></div>';
    }).join('');
    /* Batang kategori tumbuh dari 0 (transisi width di CSS). */
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        $all('.bar-fill', box).forEach(function (f) { f.style.width = f.dataset.w; });
      });
    });
  }

  function renderDayDetail() {
    var box = $('#day-detail');
    if (!box) return;
    if (!state.selectedDay) { box.innerHTML = ''; return; }
    var m = state.month;
    var key = m + '-' + String(state.selectedDay).padStart(2, '0');
    var list = state.txs.filter(function (t) { return t.date === key; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var out = sumBy(list, 'out'), inn = sumBy(list, 'in');
    box.innerHTML = '<div class="card card-soft" style="margin-top:12px">' +
      '<div class="row"><div style="font-weight:800">' + state.selectedDay + ' ' + monthName(m) + '</div>' +
      '<button class="btn btn-ghost btn-sm" id="day-close">Tutup</button></div>' +
      '<div class="row" style="margin-top:8px"><span class="muted small">Keluar ' + fmtRp(out) + '</span><span class="muted small">Masuk +' + fmtRp(inn) + '</span></div>' +
      (list.length ? list.map(txRow).join('') : '<div class="muted small" style="margin-top:8px">Tidak ada transaksi hari ini.</div>') +
      '</div>';
    $('#day-close').addEventListener('click', function () {
      state.selectedDay = null;
      renderDashboard();
    });
    bindTxRows(box);
  }

  function txRow(t) {
    var c = catOf(t.cat);
    var sign = t.type === 'in' ? '+' : '−';
    return '<div class="tx" data-txid="' + esc(t.id) + '">' +
      '<div class="tx-ico">' + esc(c.icon) + '</div>' +
      '<div class="tx-body"><div class="tx-name">' + esc(t.note || c.name) + '</div>' +
      '<div class="tx-sub">' + esc(c.name) + ' · ' + esc(walletOf(t.wallet).name) + ' · ' + esc(t.date || '') + '</div></div>' +
      '<div class="tx-amt ' + t.type + '">' + sign + fmtRp(t.amount) + '</div></div>';
  }

  function bindTxRows(scope) {
    $all('.tx[data-txid]', scope).forEach(function (el) {
      el.addEventListener('click', function () { openEditTx(el.dataset.txid); });
    });
  }

  /* ---------- kekayaan ---------- */
  var ASSET_KINDS = { kas: 'Kas', investasi: 'Investasi', kripto: 'Kripto', emas: 'Emas', properti: 'Properti & aset', utang: 'Utang' };
  var ASSET_COLORS = { kas: '#0A0A0A', investasi: '#6E6E73', kripto: '#A1A1A6', emas: '#D1D1D6', properti: '#EBEBEF' };
  function assetNet() {
    return state.assets.reduce(function (a, x) { return a + (x.kind === 'utang' ? -(Number(x.amount) || 0) : (Number(x.amount) || 0)); }, 0);
  }
  // Nilai aset berkode (BTC/ETH/...) dihitung ulang dari harga pasar;
  // hasil hitung disimpan ke amount supaya assetNet() tetap jalan offline.
  function refreshMarketPrices(force) {
    if (!window.MarketPrices) return Promise.resolve(false);
    var linked = state.assets.filter(function (x) { return x.symbol && Number(x.qty) > 0; });
    if (!linked.length) return Promise.resolve(false);
    return MarketPrices.getPrices({ force: !!force }).then(function (res) {
      state.pricesAt = res.at;
      state.pricesStale = !!res.stale;
      var jobs = [];
      linked.forEach(function (x) {
        var p = res.prices[x.symbol];
        if (!p || !p.idr) return;
        var val = Math.round((Number(x.qty) || 0) * p.idr);
        if (val !== (Number(x.amount) || 0)) { x.amount = val; jobs.push(AlfaDB.saveAsset(x)); }
      });
      return Promise.all(jobs).then(function () { return jobs.length > 0; });
    }).catch(function () { return false; });
  }
  function assetSub(x) {
    var base = esc(ASSET_KINDS[x.kind] || x.kind);
    if (x.symbol && Number(x.qty) > 0) {
      var qtyTxt = (window.MarketPrices ? MarketPrices.fmtQty(x.qty) : String(x.qty)) + ' ' + esc(x.symbol);
      if (window.MarketPrices) {
        var p = MarketPrices.priceFor(x.symbol);
        var unit = p ? fmtRp(p.idr) : fmtRp(Math.round((Number(x.amount) || 0) / Number(x.qty)));
        var chg = (p && p.chg !== null && p.chg !== undefined)
          ? ' · ' + (p.chg >= 0 ? '▲ ' : '▼ ') + Math.abs(p.chg).toFixed(1).replace('.', ',') + '% (24j)' : '';
        return base + ' · ' + qtyTxt + ' × ' + unit + chg;
      }
      return base + ' · ' + qtyTxt;
    }
    return base;
  }
  function renderWealth() {
    var box = $('#wealth-box');
    if (!box) return;
    if (!state.assets.length) {
      box.innerHTML = '<div class="small muted" style="margin-bottom:4px">Kekayaan bersih</div>' +
        '<div style="font-weight:800;font-size:26px;letter-spacing:-0.02em">Rp 0</div>' +
        '<div class="muted small" style="margin:8px 0 12px">Belum ada aset. Catat tabungan, investasi, kripto, emas, properti — dan utang, kalau ada.</div>' +
        '<button class="btn btn-ghost btn-sm" data-add-asset>+ Tambah aset</button>';
    } else {
      var gross = state.assets.reduce(function (a, x) { return a + (x.kind === 'utang' ? 0 : (Number(x.amount) || 0)); }, 0);
      var byKind = {};
      state.assets.forEach(function (x) {
        if (x.kind === 'utang') return;
        byKind[x.kind] = (byKind[x.kind] || 0) + (Number(x.amount) || 0);
      });
      var segs = Object.keys(byKind).map(function (k) {
        var pct = gross > 0 ? Math.round(byKind[k] / gross * 100) : 0;
        return '<i style="width:' + pct + '%;background:' + (ASSET_COLORS[k] || '#6E6E73') + '"></i>';
      }).join('');
      var legend = Object.keys(byKind).map(function (k) {
        var pct = gross > 0 ? Math.round(byKind[k] / gross * 100) : 0;
        return '<span><i class="alloc-dot" style="background:' + (ASSET_COLORS[k] || '#6E6E73') + '"></i>' + esc(ASSET_KINDS[k] || k) + ' ' + pct + '%</span>';
      }).join('');
      var rows = state.assets.map(function (x) {
        var amt = Number(x.amount) || 0;
        return '<div class="set-row"><div><div class="t">' + esc(x.name || ASSET_KINDS[x.kind] || 'Aset') + '</div>' +
          '<div class="d">' + assetSub(x) + '</div></div>' +
          '<div style="display:flex;gap:8px;align-items:center"><strong>' + (x.kind === 'utang' ? '−' : '') + fmtRp(amt) + '</strong>' +
          '<button class="btn btn-ghost btn-sm" data-del-asset="' + esc(x.id) + '">Hapus</button></div></div>';
      }).join('');
      var linked = state.assets.filter(function (x) { return x.symbol && Number(x.qty) > 0; });
      var priceNote;
      if (linked.length) {
        var at = window.MarketPrices && MarketPrices.cacheAt();
        priceNote = 'Harga live CoinGecko' + (at ? ' · diperbarui ' + new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB' : ' · belum diperbarui') + (state.pricesStale ? ' (harga terakhir tersimpan)' : '') + '.';
      } else {
        priceNote = 'Tambah aset kripto/emas dengan kode BTC, ETH, SOL, USDT, atau PAXG supaya nilainya ikut harga pasar.';
      }
      box.innerHTML = '<div class="small muted">Kekayaan bersih</div>' +
        '<div style="font-weight:800;font-size:26px;letter-spacing:-0.02em;margin-top:2px">' + fmtRp(assetNet()) + '</div>' +
        '<div class="small muted">' + state.assets.length + ' aset · ' + esc(priceNote) + '</div>' +
        (gross > 0 ? '<div class="alloc-bar">' + segs + '</div><div class="alloc-legend">' + legend + '</div>' : '') +
        '<div style="margin-top:8px">' + rows + '</div>' +
        '<button class="btn btn-ghost btn-sm" data-add-asset style="margin-top:12px">+ Tambah aset</button>' +
        (linked.length ? '<button class="btn btn-ghost btn-sm" data-refresh-prices style="margin-top:12px;margin-left:8px">Perbarui harga</button>' : '');
    }
    $all('[data-add-asset]', box).forEach(function (b) { b.addEventListener('click', addAsset); });
    $all('[data-refresh-prices]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        b.textContent = 'Memperbarui…';
        refreshMarketPrices(true).then(loadAll).then(function () { renderAll(); toast('Harga diperbarui.'); })
          .catch(function () { renderAll(); toast('Harga belum bisa diambil. Periksa internet.'); });
      });
    });
    $all('[data-del-asset]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm('Hapus aset ini?')) return;
        AlfaDB.deleteAsset(b.dataset.delAsset).then(loadAll).then(function () { renderAll(); toast('Aset dihapus.'); });
      });
    });
  }
  function addAsset() {
    var name = prompt('Nama aset (misal: Tabungan BCA, Saham BBCA, Emas 5gr):');
    if (!name || !name.trim()) return;
    var kind = (prompt('Jenis aset — ketik salah satu: kas / investasi / kripto / emas / properti / utang', 'kas') || 'kas').trim().toLowerCase();
    if (!ASSET_KINDS[kind]) kind = 'kas';
    // Aset kripto/emas bisa ikut harga pasar: minta kode + jumlah, bukan nominal.
    var symbol = '';
    if ((kind === 'kripto' || kind === 'emas') && window.MarketPrices) {
      var code = (prompt('Harga pasar? Ketik kode (BTC / ETH / SOL / USDT / PAXG) atau kosongkan untuk harga manual:', '') || '').trim().toUpperCase();
      if (code && MarketPrices.SYMBOLS[code]) symbol = code;
      else if (code) toast('Kode ' + code + ' belum didukung. Pakai harga manual.');
    }
    if (symbol) {
      var qtyRaw = (prompt('Jumlah ' + symbol + ' (misal: 0,05):', '') || '').trim().replace(',', '.');
      var qty = parseFloat(qtyRaw);
      if (!qty || qty <= 0) { toast('Isi jumlah aset dulu.'); return; }
      MarketPrices.getPrices({}).then(function (res) {
        var p = res.prices[symbol];
        var amt = p ? Math.round(qty * p.idr) : 0;
        return AlfaDB.saveAsset({ name: name.trim(), kind: kind, symbol: symbol, qty: qty, amount: amt });
      }).then(loadAll).then(function () {
        renderAll();
        toast('Aset ditambah. Nilainya ikut harga pasar.');
      }).catch(function () {
        // Offline: simpan dulu dengan nilai 0, terisi saat harga tersedia.
        AlfaDB.saveAsset({ name: name.trim(), kind: kind, symbol: symbol, qty: qty, amount: 0 }).then(loadAll).then(function () {
          renderAll();
          toast('Aset ditambah. Harga belum bisa diambil — nilainya terisi saat online.');
        });
      });
      return;
    }
    var amt = parseAmount(prompt('Nilai saat ini (Rp):', ''));
    if (!amt || amt <= 0) { toast('Isi nilai aset dulu.'); return; }
    AlfaDB.saveAsset({ name: name.trim(), kind: kind, amount: amt }).then(loadAll).then(function () { renderAll(); toast('Aset ditambah.'); });
  }

  /* ---------- langganan ---------- */
  var PRESET_SUBS = [
    { name: 'Spotify', amount: 59900, day: 12 },
    { name: 'Netflix', amount: 120000, day: 18 },
    { name: 'iCloud+', amount: 15000, day: 21 },
    { name: 'YouTube Premium', amount: 69000, day: 28 }
  ];
  function nextBillDate(sub) {
    var now = new Date();
    var y = now.getFullYear(), mo = now.getMonth();
    var dim = daysInMonth(y, mo);
    var d = Math.min(Number(sub.day) || 1, dim);
    var dt = new Date(y, mo, d);
    if (dt < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      var nm = mo + 1, ny = y;
      if (nm > 11) { nm = 0; ny++; }
      d = Math.min(Number(sub.day) || 1, daysInMonth(ny, nm));
      dt = new Date(ny, nm, d);
    }
    return dt;
  }
  /* Logo asli layanan (file lokal icons/brands/) — langganan yang tidak
     dikenal tetap pakai huruf pertama seperti dulu. */
  var BRAND_LOGOS = {
    'spotify': '../icons/brands/spotify.svg',
    'netflix': '../icons/brands/netflix.svg',
    'icloud': '../icons/brands/icloud.svg',
    'icloud+': '../icons/brands/icloud.svg',
    'youtube': '../icons/brands/youtube.svg',
    'youtube premium': '../icons/brands/youtube.svg'
  };
  function brandLogo(name) { return BRAND_LOGOS[(name || '').toLowerCase().trim()] || null; }
  function subIco(s) {
    var l = brandLogo(s.name);
    if (l) return '<div class="sub-ico"><img src="' + l + '" alt="' + esc(s.name) + '"></div>';
    return '<div class="sub-ico">' + esc((s.name || '?').charAt(0).toUpperCase()) + '</div>';
  }
  /* ---------- Langganan auto-catat: tiap tanggal tagihan, catat sekali/bulan ---------- */
  function subDueDate(sub, y, mo) {
    var d = Math.min(Number(sub.day) || 1, daysInMonth(y, mo));
    return new Date(y, mo, d);
  }
  function autoChargeSubs() {
    var now = new Date();
    var y = now.getFullYear(), mo = now.getMonth();
    var cur = monthKey(now);
    var today = new Date(y, mo, now.getDate());
    var jobs = [];
    var charged = [];
    state.subs.forEach(function (s) {
      if (s.auto === false) return; // dimatikan manual
      if (s.lastCharged === cur) return; // sudah tercatat bulan ini
      var due = subDueDate(s, y, mo);
      if (due > today) return; // belum jatuh tempo
      var dueStr = due.getFullYear() + '-' + ('0' + (due.getMonth() + 1)).slice(-2) + '-' + ('0' + due.getDate()).slice(-2);
      var amt = Number(s.amount) || 0;
      if (!amt) return;
      var dupe = state.txs.some(function (t) {
        return t.type === 'out' && (t.date || '').slice(0, 7) === cur && Number(t.amount) === amt && t.cat === 'tagihan' &&
          (((t.note || '').toLowerCase().indexOf((s.name || '').toLowerCase()) > -1) || t.date === dueStr);
      });
      var ns = {}; for (var k in s) ns[k] = s[k];
      ns.lastCharged = cur;
      s.lastCharged = cur;
      if (dupe) { jobs.push(AlfaDB.saveSub(ns)); return; } // sudah ada catatan manual bulan ini — tandai saja
      var wId = s.wallet || (state.wallets[0] && state.wallets[0].id) || 'tunai';
      var tx = { type: 'out', cat: 'tagihan', wallet: wId, amount: amt, note: s.name + ' (langganan)', date: dueStr };
      jobs.push(AlfaDB.addTx(tx).then(function (saved) {
        state.txs.push(saved);
        charged.push(s.name + ' ' + fmtRp(amt));
        return AlfaDB.saveSub(ns);
      }));
    });
    return Promise.all(jobs).then(function () { return charged; });
  }
  function renderSubs() {
    var box = $('#subs-box');
    if (!box) return;
    var total = state.subs.reduce(function (a, s) { return a + (Number(s.amount) || 0); }, 0);
    var sorted = state.subs.slice().sort(function (a, b) { return nextBillDate(a) - nextBillDate(b); });
    var rows = sorted.map(function (s) {
      var nb = nextBillDate(s);
      var label = nb.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][nb.getMonth()];
      var wName = s.wallet ? walletOf(s.wallet).name : (state.wallets[0] ? state.wallets[0].name : 'Tunai');
      var autoOn = s.auto !== false;
      var subInfo = 'Tiap tanggal ' + (Number(s.day) || 1) + ' · berikutnya ' + label +
        (autoOn ? ' · Auto via ' + wName : ' · Auto mati') +
        (s.lastCharged ? ' · tercatat ' + monthShort(s.lastCharged) : '');
      return '<div class="sub-row">' + subIco(s) +
        '<div class="sub-body"><div class="sub-name">' + esc(s.name) + '</div>' +
        '<div class="sub-sub">' + esc(subInfo) + '</div></div>' +
        '<div style="display:flex;gap:8px;align-items:center"><div class="sub-amt">' + fmtRp(s.amount) + '</div>' +
        '<button class="btn btn-ghost btn-sm" data-sub-wallet="' + esc(s.id) + '">Dompet</button>' +
        '<button class="btn btn-ghost btn-sm" data-sub-auto="' + esc(s.id) + '">' + (autoOn ? 'Auto ✓' : 'Auto ✗') + '</button>' +
        '<button class="btn btn-ghost btn-sm" data-del-sub="' + esc(s.id) + '">Hapus</button></div></div>';
    }).join('');
    var presets = PRESET_SUBS.map(function (p, i) {
      var exists = state.subs.some(function (s) { return (s.name || '').toLowerCase() === p.name.toLowerCase(); });
      var pl = brandLogo(p.name);
      return '<button type="button" class="chip" data-preset-sub="' + i + '"' + (exists ? ' disabled style="opacity:.45"' : '') + '>' + (pl ? '<img class="sub-logo-sm" src="' + pl + '" alt="">' : '') + esc(p.name) + ' · ' + fmtShort(p.amount) + '</button>';
    }).join('');
    box.innerHTML = (state.subs.length
      ? rows + '<div class="row" style="margin-top:14px"><span style="font-weight:800">Total</span><span style="font-weight:800">' + fmtRp(total) + ' / bulan</span></div>'
      : '<div class="muted small" style="margin-bottom:8px">Belum ada langganan. Tambah dari layanan siap pakai di bawah, atau langganan lain.</div>') +
      '<div class="sub-presets">' + presets + '</div>' +
      '<button class="btn btn-ghost btn-sm" data-add-sub style="margin-top:12px">+ Langganan lain</button>';
    $all('[data-preset-sub]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var p = PRESET_SUBS[parseInt(b.dataset.presetSub, 10)];
        if (!p) return;
        AlfaDB.saveSub({ name: p.name, amount: p.amount, day: p.day }).then(loadAll).then(function () { renderAll(); toast(p.name + ' ditambah: ' + fmtRp(p.amount) + '/bulan.'); });
      });
    });
    $all('[data-add-sub]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var name = prompt('Nama langganan (misal: Disney+ Hotstar):');
        if (!name || !name.trim()) return;
        var amt = parseAmount(prompt('Biaya per bulan (Rp):', ''));
        if (!amt || amt <= 0) { toast('Isi biaya dulu.'); return; }
        var day = parseInt(prompt('Tanggal tagihan tiap bulan (1-31):', '1') || '1', 10);
        if (!(day >= 1 && day <= 31)) day = 1;
        AlfaDB.saveSub({ name: name.trim(), amount: amt, day: day }).then(loadAll).then(function () { renderAll(); toast('Langganan ditambah.'); });
      });
    });
    $all('[data-del-sub]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm('Hapus langganan ini?')) return;
        AlfaDB.deleteSub(b.dataset.delSub).then(loadAll).then(function () { renderAll(); toast('Langganan dihapus.'); });
      });
    });
    $all('[data-sub-auto]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var s = state.subs.filter(function (x) { return x.id === b.dataset.subAuto; })[0];
        if (!s) return;
        var ns = {}; for (var k in s) ns[k] = s[k];
        ns.auto = s.auto === false ? true : false;
        AlfaDB.saveSub(ns).then(loadAll).then(function () { renderAll(); toast(s.name + ': auto-catat ' + (ns.auto ? 'aktif.' : 'mati.')); });
      });
    });
    $all('[data-sub-wallet]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var s = state.subs.filter(function (x) { return x.id === b.dataset.subWallet; })[0];
        if (!s) return;
        var names = state.wallets.map(function (w) { return w.name; }).join(', ');
        var cur = s.wallet ? walletOf(s.wallet).name : (state.wallets[0] ? state.wallets[0].name : 'Tunai');
        var ans = prompt('Dompet untuk tagihan ' + s.name + ' — ketik salah satu: ' + names, cur);
        if (!ans) return;
        var w = state.wallets.filter(function (x) { return x.name.toLowerCase() === ans.trim().toLowerCase(); })[0];
        if (!w) { toast('Dompet tidak ketemu.'); return; }
        var ns = {}; for (var k in s) ns[k] = s[k];
        ns.wallet = w.id;
        AlfaDB.saveSub(ns).then(loadAll).then(function () { renderAll(); toast(s.name + ' ditagih via ' + w.name + '.'); });
      });
    });
  }

  /* ---------- patungan / split bill ----------
     Terinspirasi demo split bill: gelembung tagihan membelah saat teman
     ditambahkan. Data patungan disimpan lokal di kv (ikut backup), tanpa
     server dan tanpa kontak eksternal. */
  function splitShares(total, n) {
    total = Math.max(Math.round(Number(total) || 0), 0);
    n = Math.max(parseInt(n, 10) || 1, 1);
    var base = Math.floor(total / n);
    var rem = total - base * n;
    var out = [];
    for (var i = 0; i < n; i++) out.push(base + (i < rem ? 1 : 0));
    return out;
  }
  function splitUnpaid(split) {
    // Patungan masuk dari teman: yang belum lunas adalah bagianku sendiri.
    if (split.incoming) {
      var me = (split.people || []).filter(function (p) { return p.self; })[0];
      return me && !me.paid ? (Number(me.share) || 0) : 0;
    }
    return (split.people || []).reduce(function (a, p) {
      return a + (!p.self && !p.paid ? (Number(p.share) || 0) : 0);
    }, 0);
  }
  function saveSplits() {
    return AlfaDB.kvSet('splits-v1', state.splits.slice(0, 100));
  }
  function upsertSplit(split) {
    var i = state.splits.findIndex(function (s) { return s.id === split.id; });
    if (i >= 0) state.splits[i] = split;
    else state.splits.unshift(split);
    state.splits = state.splits.slice(0, 100);
    return saveSplits();
  }
  function splitInitial(name) {
    var s = String(name || '?').trim();
    return (s.charAt(0) || '?').toUpperCase();
  }
  function saveSplitFriends() {
    return AlfaDB.kvSet('split-friends-v1', state.splitFriends.slice(0, 100));
  }
  function splitAvatarInner(person) {
    if (person && person.photo) return '<img src="' + esc(person.photo) + '" alt="">';
    return esc(splitInitial(person && person.self ? 'Kamu' : (person && person.name)));
  }
  function resizePhotoBlob(blob) {
    return new Promise(function (resolve, reject) {
      if (!blob) { resolve(null); return; }
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        try {
          var size = 160;
          var canvas = document.createElement('canvas');
          canvas.width = size; canvas.height = size;
          var ctx = canvas.getContext('2d');
          var side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          var sx = ((img.naturalWidth || img.width) - side) / 2;
          var sy = ((img.naturalHeight || img.height) - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Foto tidak bisa dibaca.')); };
      img.src = url;
    });
  }
  function splitBubbleLayout(n) {
    if (n <= 1) return [{ x: 50, y: 52, s: 190, cls: 'big' }];
    if (n === 2) return [{ x: 32, y: 52, s: 154, cls: 'mid' }, { x: 68, y: 52, s: 154, cls: 'mid' }];
    if (n === 3) return [
      { x: 50, y: 31, s: 134, cls: 'mid' },
      { x: 31, y: 71, s: 134, cls: 'mid' },
      { x: 69, y: 71, s: 134, cls: 'mid' }
    ];
    if (n === 4) return [
      { x: 33, y: 34, s: 124, cls: 'small' }, { x: 67, y: 34, s: 124, cls: 'small' },
      { x: 33, y: 71, s: 124, cls: 'small' }, { x: 67, y: 71, s: 124, cls: 'small' }
    ];
    if (n === 5) return [
      { x: 50, y: 53, s: 112, cls: 'small' },
      { x: 24, y: 26, s: 100, cls: 'small' }, { x: 76, y: 26, s: 100, cls: 'small' },
      { x: 24, y: 80, s: 100, cls: 'small' }, { x: 76, y: 80, s: 100, cls: 'small' }
    ];
    var cols = Math.ceil(Math.sqrt(n));
    var rows = Math.ceil(n / cols);
    var size = n > 8 ? 80 : 92;
    var out = [];
    for (var i = 0; i < n; i++) {
      var col = i % cols;
      var row = Math.floor(i / cols);
      out.push({
        x: cols === 1 ? 50 : 20 + col * (60 / Math.max(cols - 1, 1)),
        y: rows === 1 ? 53 : 24 + row * (58 / Math.max(rows - 1, 1)),
        s: size,
        cls: 'small'
      });
    }
    return out;
  }
  function splitStageHtml(title, total, people) {
    var layout = splitBubbleLayout(people.length);
    var goo = people.map(function (p, i) {
      var b = layout[i];
      return '<div class="split-goo-dot" style="--x:' + b.x + '%;--y:' + b.y + '%;--s:' + b.s + 'px"></div>';
    }).join('');
    var labels = people.map(function (p, i) {
      var b = layout[i];
      return '<div class="split-bubble ' + b.cls + '" style="--x:' + b.x + '%;--y:' + b.y + '%;--s:' + b.s + 'px">' +
        '<div class="split-bubble-avatar">' + splitAvatarInner(p) + '</div>' +
        '<div class="share">' + esc(fmtRp(p.share)) + '</div>' +
        '<div class="who">' + esc(p.self ? 'Kamu' : p.name) + '</div></div>';
    }).join('');
    return '<div class="split-stage" id="split-stage">' +
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
      '<filter id="split-goo" x="-20%" y="-20%" width="140%" height="140%">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur"></feGaussianBlur>' +
      '<feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6"></feColorMatrix>' +
      '</filter></defs></svg>' +
      '<div class="split-bubble-field"><div class="split-goo-layer">' + goo + '</div>' +
      '<div class="split-label-layer">' + labels + '</div></div></div>';
  }
  function splitText(split) {
    var people = split.people || [];
    var self = people.filter(function (p) { return p.self; })[0] || { share: 0 };
    var lines = [
      'Patungan ' + (split.title || 'tagihan'),
      'Total ' + fmtRp(split.total) + ' dibagi ' + people.length + ' orang.'
    ];
    people.filter(function (p) { return !p.self; }).forEach(function (p) {
      lines.push(p.name + ': ' + fmtRp(p.share) + (p.paid ? ' (lunas)' : ''));
    });
    lines.push('Bagianku: ' + fmtRp(self.share));
    lines.push('Makasih ya.');
    return lines.join('\n');
  }
  function shareSplitText(split) {
    var text = splitText(split);
    if (navigator.share) {
      return navigator.share({ title: 'Patungan ' + (split.title || ''), text: text })
        .then(function () { toast('Patungan dibagikan.'); })
        .catch(function (e) {
          if (e && e.name === 'AbortError') return;
          return copySplitText(text);
        });
    }
    return copySplitText(text);
  }
  function copySplitText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text)
        .then(function () { toast('Teks patungan disalin.'); })
        .catch(function () { prompt('Salin teks patungan:', text); });
    }
    prompt('Salin teks patungan:', text);
    return Promise.resolve();
  }
  function renderSplits() {
    var box = $('#split-box');
    if (!box) return;
    var unpaid = state.splits.reduce(function (a, s) { return a + splitUnpaid(s); }, 0);
    var active = state.splits.filter(function (s) { return splitUnpaid(s) > 0; }).length;
    var recent = state.splits.slice(0, 3).map(function (s) {
      var left = splitUnpaid(s);
      return '<button type="button" class="split-row" data-split-id="' + esc(s.id) + '">' +
        '<span><span class="t">' + esc(s.title || 'Patungan') + '</span>' +
        '<span class="d" style="display:block">' + esc(s.date || '') + (s.incoming ? ' · request masuk' : '') + ' · ' + (s.people || []).length + ' orang · total ' + esc(fmtRp(s.total)) + '</span></span>' +
        '<span class="amt">' + (left > 0 ? esc(fmtRp(left)) + ' belum' : 'Lunas') + '</span></button>';
    }).join('');
    box.innerHTML =
      '<div class="split-summary"><div><div class="small muted">Belum dibayar teman</div>' +
      '<div class="split-total">' + esc(fmtRp(unpaid)) + '</div>' +
      '<div class="small muted" style="margin-top:4px">' + (state.splits.length
        ? active + ' patungan aktif dari ' + state.splits.length + ' tersimpan.'
        : 'Bagi tagihan makan, kos, atau jalan bareng tanpa hitung manual.') + '</div></div>' +
      '<button type="button" class="btn btn-sm" id="btn-new-split">+ Patungan</button></div>' + recent;
    var add = $('#btn-new-split', box);
    if (add) add.addEventListener('click', function () { openSplitSheet({}); });
    $all('[data-split-id]', box).forEach(function (b) {
      b.addEventListener('click', function () { openSplitDetail(b.dataset.splitId); });
    });
  }
  function openSplitSheet(prefill) {
    prefill = prefill || {};
    var outCats = state.cats.filter(function (c) { return c.type === 'out'; });
    var draft = {
      id: AlfaDB.uid('sp'),
      title: prefill.title || '',
      total: Number(prefill.total) || 0,
      date: prefill.date || todayKey(),
      sourceTxId: prefill.sourceTxId || null,
      recordedTxId: null,
      cat: prefill.cat || (outCats.some(function (c) { return c.id === 'makan'; }) ? 'makan' : (outCats[0] && outCats[0].id)),
      wallet: prefill.wallet || (state.wallets[0] && state.wallets[0].id) || 'tunai',
      friends: state.splitFriends.map(function (f) {
        return { id: f.id, userId: f.userId || null, name: f.name, photo: f.photo || null, included: false };
      })
    };
    var pendingPhoto = null;
    function includedFriends() { return draft.friends.filter(function (f) { return f.included; }); }
    function people() {
      var names = [{ name: 'Kamu', self: true, paid: true, photo: null }].concat(includedFriends().map(function (f) {
        return { id: f.id, userId: f.userId || null, name: f.name, self: false, paid: false, photo: f.photo || null };
      }));
      var shares = splitShares(draft.total, names.length);
      return names.map(function (p, i) {
        return { id: p.id || null, userId: p.userId || null, name: p.name, self: !!p.self, paid: !!p.paid, photo: p.photo || null, share: shares[i] || 0 };
      });
    }
    function currentSplit() {
      return {
        id: draft.id,
        title: draft.title.trim() || 'Patungan',
        total: draft.total,
        date: draft.date,
        createdAt: Date.now(),
        sourceTxId: draft.sourceTxId,
        recordedTxId: draft.recordedTxId,
        cat: $('#split-cat') ? $('#split-cat').value : draft.cat,
        wallet: $('#split-wallet') ? $('#split-wallet').value : draft.wallet,
        people: people()
      };
    }
    function validate() {
      if (!draft.total || draft.total <= 0) { toast('Isi total tagihan dulu.'); return false; }
      if (!includedFriends().length) { toast('Tambah minimal satu teman.'); return false; }
      return true;
    }
    function renderStage() {
      var ppl = people();
      var requested = ppl.reduce(function (a, p) { return a + (!p.self ? p.share : 0); }, 0);
      $('#split-stage-wrap').innerHTML = splitStageHtml(draft.title.trim() || 'Patungan', draft.total, ppl);
      $('#split-head-title').textContent = 'Split ' + fmtRp(draft.total);
      $('#split-head-sub').textContent = (draft.title.trim() ? draft.title.trim() + ' · ' : '') + 'Seret teman ke tagihan';
      $('#split-requested').textContent = fmtRp(requested);
      $('#split-own').textContent = fmtRp(ppl[0] ? ppl[0].share : 0);
      var note = $('#split-server-note');
      if (note) {
        var inc = includedFriends();
        var akun = inc.filter(function (f) { return f.userId; });
        var lokal = inc.filter(function (f) { return !f.userId; });
        if (!inc.length) note.textContent = 'Teman bertanda \u2713 sudah terhubung akun: request-nya muncul di akun mereka. Teman tanpa tanda \u2713 hanya tersimpan di perangkat ini.';
        else if (lokal.length && !akun.length) note.innerHTML = '<strong>Belum terhubung akun.</strong> Patungan ini hanya tersimpan di perangkat ini dan <strong>tidak muncul</strong> di akun ' + esc(lokal.map(function (f) { return f.name; }).join(', ')) + '. Tambah teman dulu lewat Pengaturan \u2192 Cari teman (username/email), tunggu diterima, lalu pilih teman bertanda \u2713.';
        else if (lokal.length) note.innerHTML = 'Request terkirim ke akun ' + esc(akun.map(function (f) { return f.name; }).join(', ')) + '. ' + esc(lokal.map(function (f) { return f.name; }).join(', ')) + ' belum terhubung akun, jadi tidak ikut menerima request.';
        else note.textContent = 'Request akan terkirim dan muncul di daftar patungan akun ' + akun.map(function (f) { return f.name; }).join(', ') + '.';
      }
    }
    function renderFriends() {
      var box = $('#split-friends');
      if (!draft.friends.length) {
        box.innerHTML = '<div class="split-empty-friends">Belum ada teman tersimpan. Ambil dari kontak HP atau tambah nama + foto di bawah.</div>';
        return;
      }
      box.innerHTML = draft.friends.map(function (f, i) {
        return '<div class="split-friend' + (f.included ? ' on' : '') + '" data-friend="' + i + '" tabindex="0" role="button" aria-pressed="' + (f.included ? 'true' : 'false') + '" title="Ketuk/seret untuk patungan. Tahan untuk hapus teman.">' +
          '<span class="split-avatar">' + splitAvatarInner(f) + '</span>' +
          '<span class="split-friend-name">' + esc(f.name) + (f.userId ? ' ✓' : '') + '</span></div>';
      }).join('');
      $all('.split-friend', box).forEach(function (chip) {
        var idx = parseInt(chip.dataset.friend, 10);
        chip.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            draft.friends[idx].included = !draft.friends[idx].included;
            renderFriends(); renderStage();
          }
        });
        chip.addEventListener('pointerdown', function (e) {
          var startX = e.clientX, startY = e.clientY, moved = false, longPressed = false;
          try { chip.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
          var longTimer = setTimeout(function () {
            if (moved) return;
            longPressed = true;
            var f = draft.friends[idx];
            if (f && confirm('Hapus ' + f.name + ' dari teman tersimpan?')) {
              draft.friends.splice(idx, 1);
              state.splitFriends = state.splitFriends.filter(function (x) { return x.id !== f.id; });
              saveSplitFriends();
              renderFriends(); renderStage();
            }
          }, 650);
          function move(ev) {
            var dx = ev.clientX - startX, dy = ev.clientY - startY;
            if (Math.abs(dx) + Math.abs(dy) > 7) { moved = true; clearTimeout(longTimer); }
            if (moved) {
              chip.classList.add('dragging');
              chip.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.04)';
            }
          }
          function up(ev) {
            clearTimeout(longTimer);
            chip.removeEventListener('pointermove', move);
            chip.removeEventListener('pointerup', up);
            chip.removeEventListener('pointercancel', up);
            chip.classList.remove('dragging');
            chip.style.transform = '';
            if (longPressed) return;
            if (moved) {
              var stage = $('#split-stage');
              var r = stage ? stage.getBoundingClientRect() : null;
              var over = r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
              draft.friends[idx].included = !!over;
            } else {
              draft.friends[idx].included = !draft.friends[idx].included;
            }
            renderFriends(); renderStage();
          }
          chip.addEventListener('pointermove', move);
          chip.addEventListener('pointerup', up);
          chip.addEventListener('pointercancel', up);
        });
      });
    }
    function rememberFriend(friend) {
      var i = state.splitFriends.findIndex(function (f) { return f.id === friend.id; });
      var saved = { id: friend.id, userId: friend.userId || null, name: friend.name, photo: friend.photo || null };
      if (i >= 0) state.splitFriends[i] = saved;
      else state.splitFriends.push(saved);
      return saveSplitFriends();
    }
    function addFriend() {
      var input = $('#split-friend-name');
      var name = input.value.trim().slice(0, 24);
      if (!name) { toast('Isi nama teman dulu.'); return; }
      var existing = draft.friends.filter(function (f) { return f.name.toLowerCase() === name.toLowerCase(); })[0];
      if (existing) {
        existing.included = true;
        if (pendingPhoto) existing.photo = pendingPhoto;
        rememberFriend(existing);
      } else {
        var friend = { id: AlfaDB.uid('fr'), name: name, photo: pendingPhoto, included: true };
        draft.friends.push(friend);
        rememberFriend(friend);
      }
      pendingPhoto = null;
      var photoBtn = $('#split-photo-btn');
      if (photoBtn) photoBtn.textContent = 'Foto';
      input.value = '';
      renderFriends(); renderStage();
      input.focus();
    }
    function pickContacts() {
      if (!navigator.contacts || !navigator.contacts.select) {
        toast('Browser ini belum mendukung ambil kontak. Tambah manual + foto saja.');
        return;
      }
      navigator.contacts.select(['name', 'icon'], { multiple: true }).then(function (contacts) {
        var jobs = (contacts || []).map(function (c) {
          var name = c && c.name && c.name[0] ? String(c.name[0]).trim().slice(0, 24) : '';
          if (!name) return Promise.resolve(null);
          var icon = c.icon && c.icon[0] ? c.icon[0] : null;
          return resizePhotoBlob(icon).catch(function () { return null; }).then(function (photo) {
            return { name: name, photo: photo };
          });
        });
        return Promise.all(jobs);
      }).then(function (picked) {
        var added = 0;
        (picked || []).filter(Boolean).forEach(function (p) {
          var existing = draft.friends.filter(function (f) { return f.name.toLowerCase() === p.name.toLowerCase(); })[0];
          if (existing) {
            if (p.photo && !existing.photo) existing.photo = p.photo;
            rememberFriend(existing);
          } else {
            var friend = { id: AlfaDB.uid('fr'), name: p.name, photo: p.photo, included: false };
            draft.friends.push(friend);
            rememberFriend(friend);
            added++;
          }
        });
        renderFriends(); renderStage();
        toast(added ? added + ' teman masuk. Ketuk avatarnya satu-satu.' : 'Kontak sudah ada di daftar teman.');
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return;
        toast('Ambil kontak gagal: ' + (e && e.message || e));
      });
    }
    function saveDraft() {
      var split = currentSplit();
      return upsertSplit(split).then(function () { return split; });
    }
    var catOptions = outCats.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === draft.cat ? ' selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
    }).join('');
    var walletOptions = state.wallets.map(function (w) {
      return '<option value="' + esc(w.id) + '"' + (w.id === draft.wallet ? ' selected' : '') + '>' + esc(w.name) + '</option>';
    }).join('');
    openSheet(
      '<div class="split-sheet">' +
      '<div class="split-top"><div><div class="split-head-title" id="split-head-title">Split ' + esc(fmtRp(draft.total)) + '</div>' +
      '<div class="split-head-sub" id="split-head-sub">Seret teman ke tagihan</div></div>' +
      '<button type="button" class="split-close" id="split-close" aria-label="Tutup">×</button></div>' +
      '<div class="split-edit-row">' +
      '<input id="split-title" class="input" placeholder="Judul patungan" maxlength="60" value="' + esc(draft.title) + '" aria-label="Judul patungan">' +
      '<input id="split-total" class="input" inputmode="numeric" placeholder="Total Rp" value="' + (draft.total || '') + '" aria-label="Total tagihan rupiah"></div>' +
      '<div id="split-stage-wrap"></div>' +
      '<div class="split-friends" id="split-friends"></div>' +
      '<div class="split-friend-hint">Ketuk/seret avatar buat masukin. Tahan avatar buat hapus teman.</div>' +
      '<div class="split-add-row"><input id="split-friend-name" class="input" placeholder="Nama teman" maxlength="24" autocomplete="off">' +
      '<button type="button" class="split-add-btn" id="split-photo-btn">Foto</button>' +
      '<input type="file" id="split-friend-photo" accept="image/*" hidden>' +
      '<button type="button" class="split-add-btn" id="split-add-friend">+ Teman</button></div>' +
      (navigator.contacts && navigator.contacts.select
        ? '<div style="text-align:center;margin-top:10px"><button type="button" class="split-link-btn" id="split-contacts">Ambil dari kontak HP</button></div>'
        : '') +
      '<button type="button" class="split-request" id="split-share">Request <span id="split-requested">Rp 0</span></button>' +
      '<div class="split-meta">Bagianku <strong id="split-own">Rp 0</strong></div>' +
      '<p class="split-meta" id="split-server-note" style="line-height:1.45"></p>' +
      '<div class="split-secondary"><button type="button" class="split-link-btn" id="split-save">Simpan saja</button>' +
      (draft.sourceTxId ? '' : '<button type="button" class="split-link-btn" id="split-record">Catat bagianku</button>') +
      '</div>' +
      '<div class="split-options">' +
      '<div><label>Kategori bagianku</label><select id="split-cat" class="input">' + catOptions + '</select></div>' +
      '<div><label>Dompet</label><select id="split-wallet" class="input">' + walletOptions + '</select></div></div>' +
      '<p class="split-meta">' + (draft.sourceTxId
        ? 'Total tagihan sudah tercatat sebagai transaksi, jadi bagianku tidak dicatat lagi.'
        : 'Catat bagianku hanya kalau total tagihan belum tercatat, supaya tidak dobel.') + '</p>' +
      '</div>'
    );
    $('#split-close').addEventListener('click', closeSheet);
    $('#split-title').addEventListener('input', function () { draft.title = this.value; renderStage(); });
    $('#split-total').addEventListener('input', function () { draft.total = parseAmount(this.value); renderStage(); });
    $('#split-total').addEventListener('blur', function () {
      this.value = draft.total ? draft.total.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
    });
    $('#split-add-friend').addEventListener('click', addFriend);
    $('#split-photo-btn').addEventListener('click', function () { $('#split-friend-photo').click(); });
    $('#split-friend-photo').addEventListener('change', function () {
      var file = this.files && this.files[0];
      if (!file) return;
      resizePhotoBlob(file).then(function (photo) {
        pendingPhoto = photo;
        $('#split-photo-btn').textContent = 'Foto ✓';
        toast('Foto teman siap. Tinggal isi nama lalu + Teman.');
      }).catch(function (e) { toast(e && e.message || 'Foto tidak bisa dibaca.'); });
      this.value = '';
    });
    var contactsBtn = $('#split-contacts');
    if (contactsBtn) contactsBtn.addEventListener('click', pickContacts);
    $('#split-friend-name').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addFriend(); }
    });
    $('#split-save').addEventListener('click', function () {
      if (!validate()) return;
      saveDraft().then(function () { renderAll(); closeSheet(); toast('Patungan disimpan di perangkat ini saja. Tekan Request supaya muncul di akun teman.'); });
    });
    $('#split-share').addEventListener('click', function () {
      if (!validate()) return;
      saveDraft().then(function (split) {
        renderAll();
        var serverPeople = (split.people || []).filter(function (p) { return !p.self && p.userId; });
        var localPeople = (split.people || []).filter(function (p) { return !p.self && !p.userId; });
        if (serverPeople.length && window.AlfaAuth && window.AlfaAuth.sendSplitRequest) {
          return window.AlfaAuth.sendSplitRequest(split).then(function (res) {
            split.serverId = res.splitId;
            return upsertSplit(split).then(function () {
              renderAll();
              toast('Request patungan terkirim ke ' + res.count + ' teman akun.' +
                (localPeople.length ? ' ' + localPeople.map(function (p) { return p.name; }).join(', ') + ' belum berakun, tidak ikut menerima.' : ''));
              return null;
            });
          }).catch(function (e) {
            toast('Request GAGAL terkirim: ' + (e && e.message || e) + ' Patungan hanya tersimpan di perangkat ini, belum muncul di akun teman.');
            return null;
          });
        }
        toast('Teman belum terhubung akun: patungan hanya tersimpan di perangkat ini, tidak muncul di akun teman. Teks patungan dibuka buat dikirim manual.');
        return shareSplitText(split);
      }).then(function () { closeSheet(); });
    });
    var recordBtn = $('#split-record');
    if (recordBtn) recordBtn.addEventListener('click', function () {
      if (!validate()) return;
      recordBtn.disabled = true;
      saveDraft().then(function (split) {
        return recordOwnShare(split).then(function () { return split; });
      }).then(function () {
        return loadAll();
      }).then(function () {
        renderAll(); closeSheet(); toast('Bagianku tercatat. Patungan disimpan.');
      }).catch(function (e) {
        recordBtn.disabled = false;
        toast('Gagal mencatat: ' + (e && e.message || e));
      });
    });
    renderFriends();
    renderStage();
  }
  function recordOwnShare(split) {
    if (split.recordedTxId || split.sourceTxId) return Promise.resolve(split);
    var self = (split.people || []).filter(function (p) { return p.self; })[0];
    if (!self || !self.share) return Promise.resolve(split);
    return AlfaDB.addTx({
      amount: self.share,
      type: 'out',
      cat: split.cat || 'makan',
      wallet: split.wallet || (state.wallets[0] && state.wallets[0].id) || 'tunai',
      note: 'Patungan: ' + (split.title || 'tagihan'),
      date: split.date || todayKey(),
      source: 'patungan'
    }).then(function (saved) {
      split.recordedTxId = saved.id;
      return upsertSplit(split).then(function () { return split; });
    });
  }
  function openSplitDetail(id) {
    var split = state.splits.filter(function (s) { return s.id === id; })[0];
    if (!split) return;
    var rows = (split.people || []).map(function (p, i) {
      return '<div class="split-person-row"><div class="split-person-main">' +
        '<span class="split-avatar">' + splitAvatarInner(p) + '</span>' +
        '<span><span class="split-person-name">' + esc(p.self ? 'Kamu' : p.name) + '</span>' +
        '<span class="split-person-sub" style="display:block">' + (p.self ? 'Bagianku' : (p.paid ? 'Lunas' : 'Belum bayar')) + '</span></span></div>' +
        '<div style="display:flex;gap:8px;align-items:center"><strong>' + esc(fmtRp(p.share)) + '</strong>' +
        ((!p.self && p.userId) ? '<button type="button" class="btn btn-ghost btn-sm" data-split-chat="' + i + '">Chat</button>' : '') +
        ((p.self && !split.incoming) ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-split-paid="' + i + '">' + (p.paid ? 'Belum' : 'Lunas') + '</button>') +
        '</div></div>';
    }).join('');
    openSheet(
      '<div class="split-sheet">' +
      '<div class="split-top"><div><div class="split-head-title">Split ' + esc(fmtRp(split.total)) + '</div>' +
      '<div class="split-head-sub">' + esc(split.title || 'Patungan') + ' · ' + esc(split.date || '') + ' · belum dibayar ' + esc(fmtRp(splitUnpaid(split))) + '</div></div>' +
      '<button type="button" class="split-close" id="split-detail-close" aria-label="Tutup">×</button></div>' +
      splitStageHtml(split.title || 'Patungan', split.total, split.people || []) +
      '<div>' + rows + '</div>' +
      '<button type="button" class="split-request" id="split-detail-share">Request ' + esc(fmtRp(splitUnpaid(split))) + '</button>' +
      '<div class="split-secondary">' +
      (!split.sourceTxId && !split.recordedTxId ? '<button type="button" class="split-link-btn" id="split-detail-record">Catat bagianku</button>' : '') +
      (split.incoming ? '' : '<button type="button" class="split-link-btn" id="split-detail-delete">Hapus patungan</button>') +
      '</div></div>'
    );
    $('#split-detail-close').addEventListener('click', closeSheet);
    $all('[data-split-chat]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = split.people[parseInt(b.dataset.splitChat, 10)];
        if (!p || !p.userId || !window.AlfaChat) return;
        closeSheet();
        window.AlfaChat.openWith(p.userId, p.name, p.photo,
          'Halo ' + p.name + ', soal patungan "' + (split.title || 'tagihan') + '" bagianmu ' + fmtRp(p.share) + (p.paid ? ' sudah lunas ya.' : ', belum dibayar ya.'));
      });
    });
    $all('[data-split-paid]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = split.people[parseInt(b.dataset.splitPaid, 10)];
        if (!p) return;
        var next = !p.paid;
        p.paid = next;
        saveSplits().then(function () { renderAll(); openSplitDetail(id); });
        if (split.serverId && window.AlfaAuth && window.AlfaAuth.setParticipantPaid) {
          window.AlfaAuth.setParticipantPaid(split.serverId, p.self ? null : p.userId, next)
            .then(function () { return loadAll(); }).then(function () { renderAll(); })
            .catch(function (e) {
              p.paid = !next;
              saveSplits().then(function () { renderAll(); openSplitDetail(id); });
              toast('Status lunas gagal tersinkron: ' + (e && e.message || e));
            });
        }
      });
    });
    $('#split-detail-share').addEventListener('click', function () {
      var serverPeople = (split.people || []).filter(function (p) { return !p.self && p.userId; });
      if (!split.incoming && !split.serverId && serverPeople.length && window.AlfaAuth && window.AlfaAuth.sendSplitRequest) {
        window.AlfaAuth.sendSplitRequest(split).then(function (res) {
          split.serverId = res.splitId;
          return upsertSplit(split);
        }).then(function () {
          renderAll(); toast('Request patungan terkirim ke akun teman.');
        }).catch(function (e) {
          toast('Request GAGAL terkirim: ' + (e && e.message || e) + ' Belum muncul di akun teman.');
        });
        return;
      }
      if (!split.serverId && !serverPeople.length) {
        toast('Teman belum terhubung akun: patungan ini hanya ada di perangkat ini. Teks patungan dibuka buat dikirim manual.');
      }
      shareSplitText(split);
    });
    var rec = $('#split-detail-record');
    if (rec) rec.addEventListener('click', function () {
      rec.disabled = true;
      recordOwnShare(split).then(loadAll).then(function () {
        renderAll(); closeSheet(); toast('Bagianku tercatat.');
      }).catch(function (e) {
        rec.disabled = false;
        toast('Gagal mencatat: ' + (e && e.message || e));
      });
    });
    var delBtn = $('#split-detail-delete');
    if (delBtn) delBtn.addEventListener('click', function () {
      if (!confirm('Hapus patungan ini? Transaksi yang sudah tercatat tidak ikut terhapus.')) return;
      state.splits = state.splits.filter(function (s) { return s.id !== id; });
      saveSplits().then(function () { renderAll(); closeSheet(); toast('Patungan dihapus.'); });
    });
  }

  /* ---------- Tanya AlfaSaku: jawab dari data sendiri, lokal ---------- */
  function monthShort(m) {
    return ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][parseInt(m.slice(5, 7), 10) - 1] + ' ' + m.slice(0, 4);
  }
  function askAnswer(q) {
    var ql = (q || '').toLowerCase();
    var now = new Date();
    var cur = monthKey(now);
    var prev = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    var prev2 = monthKey(new Date(now.getFullYear(), now.getMonth() - 2, 1));
    var ym = q.match(/(20\d\d)/);
    function txInMonth(m, fn) {
      return state.txs.filter(function (t) { return (t.date || '').slice(0, 7) === m && (!fn || fn(t)); });
    }
    function sumOut(list) { return sumBy(list, 'out'); }
    if (ql.indexOf('kopi') > -1) {
      var isKopi = function (t) { return catOf(t.cat).name.toLowerCase().indexOf('kopi') > -1 || (t.note || '').toLowerCase().indexOf('kopi') > -1; };
      var a = txInMonth(prev, isKopi), b = txInMonth(prev2, isKopi);
      var sa = sumOut(a), sb = sumOut(b);
      var counts = {};
      a.forEach(function (t) { var k = t.note || catOf(t.cat).name; counts[k] = (counts[k] || 0) + 1; });
      var top = Object.keys(counts).sort(function (x, y) { return counts[y] - counts[x]; })[0];
      var pct = sb > 0 ? Math.round((sa - sb) / sb * 100) : 0;
      var months3 = [prev2, prev, cur].map(function (m) { return { m: m, amt: sumOut(txInMonth(m, isKopi)) }; });
      var max3 = Math.max.apply(null, months3.map(function (x) { return x.amt; }).concat([1]));
      var bars = months3.map(function (x) {
        return '<div class="bar-row"><div class="bar-label">' + monthShort(x.m) + '</div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round(x.amt / max3 * 100) + '%"></div></div>' +
          '<div class="bar-val">' + fmtShort(x.amt) + '</div></div>';
      }).join('');
      return '<strong>' + fmtRp(sa) + '</strong> dari <strong>' + a.length + ' kali</strong> beli kopi di ' + monthShort(prev) + '.' +
        (sb > 0 ? ' Itu <strong>' + Math.abs(pct) + '% ' + (pct >= 0 ? 'lebih banyak' : 'lebih hemat') + '</strong> dari ' + monthShort(prev2) + '.' : '') +
        (top ? ' Paling sering di <strong>' + esc(top) + '</strong>, ' + counts[top] + ' kali.' : '') + bars;
    }
    if (ql.indexOf('langganan') > -1 && (ql.indexOf('mahal') > -1 || ql.indexOf('paling') > -1)) {
      if (!state.subs.length) return 'Belum ada langganan yang tercatat. Tambah dulu di bagian Langganan di atas.';
      var topSub = state.subs.slice().sort(function (x, y) { return y.amount - x.amount; })[0];
      return 'Yang paling mahal: <strong>' + esc(topSub.name) + ' — ' + fmtRp(topSub.amount) + ' / bulan</strong>, tiap tanggal ' + topSub.day + '. Total semua langgananmu ' + fmtRp(state.subs.reduce(function (a, s) { return a + (Number(s.amount) || 0); }, 0)) + ' / bulan.';
    }
    if (ql.indexOf('langganan') > -1) {
      if (!state.subs.length) return 'Belum ada langganan yang tercatat.';
      var tot = state.subs.reduce(function (a, s) { return a + (Number(s.amount) || 0); }, 0);
      var nx = state.subs.slice().sort(function (x, y) { return nextBillDate(x) - nextBillDate(y); })[0];
      return 'Total langgananmu <strong>' + fmtRp(tot) + ' / bulan</strong> untuk ' + state.subs.length + ' layanan. Tagihan berikutnya: <strong>' + esc(nx.name) + '</strong> (' + fmtRp(nx.amount) + ').';
    }
    if (ql.indexOf('rekap tahun') > -1 || ql.indexOf('rekap tahunan') > -1) {
      var yr = ym ? ym[1] : String(now.getFullYear());
      var list = state.txs.filter(function (t) { return (t.date || '').slice(0, 4) === yr; });
      var byCat = {};
      list.forEach(function (t) { if (t.type === 'out') byCat[t.cat] = (byCat[t.cat] || 0) + (Number(t.amount) || 0); });
      var topCat = Object.keys(byCat).sort(function (x, y) { return byCat[y] - byCat[x]; })[0];
      return '<strong>Rekap tahunan ' + yr + '</strong> — ' + list.length + ' transaksi. Keluar ' + fmtRp(sumOut(list)) + ', masuk +' + fmtRp(sumBy(list, 'in')) + '.' +
        (topCat ? ' Kategori terbesar: <strong>' + esc(catOf(topCat).name) + ' (' + fmtRp(byCat[topCat]) + ')</strong>.' : ' Belum ada pengeluaran tercatat tahun ini.');
    }
    if (ql.indexOf('spt') > -1 || ql.indexOf('daftar harta') > -1 || ql.indexOf('laporan harta') > -1) {
      if (!state.assets.length) return 'Belum ada aset yang tercatat. Tambah dulu di bagian Kekayaan — nanti daftar hartanya bisa dipakai untuk SPT.';
      var lines = state.assets.map(function (x) {
        return '<div class="bar-row"><div class="bar-label">' + esc(x.name) + '</div><div class="bar-val">' + (x.kind === 'utang' ? '−' : '') + fmtRp(Number(x.amount) || 0) + '</div></div>';
      }).join('');
      var gross = state.assets.reduce(function (a, x) { return a + (x.kind === 'utang' ? 0 : (Number(x.amount) || 0)); }, 0);
      var debt = state.assets.reduce(function (a, x) { return a + (x.kind === 'utang' ? (Number(x.amount) || 0) : 0); }, 0);
      return '<strong>Daftar harta untuk SPT</strong> — ' + state.assets.length + ' aset tercatat.' + lines +
        '<div class="bar-row"><div class="bar-label">Total harta</div><div class="bar-val">' + fmtRp(gross) + '</div></div>' +
        (debt > 0 ? '<div class="bar-row"><div class="bar-label">Total utang</div><div class="bar-val">−' + fmtRp(debt) + '</div></div>' : '') +
        '<div class="bar-row"><div class="bar-label">Kekayaan bersih</div><div class="bar-val"><strong>' + fmtRp(assetNet()) + '</strong></div></div>' +
        '<div class="small muted">Nilai aset kripto/emas mengikuti harga pasar terakhir yang tersimpan. Cek lagi sebelum dipakai di SPT.</div>';
    }
    if (ql.indexOf('saldo') > -1) {
      if (!state.wallets.length) return 'Belum ada dompet yang tercatat.';
      var wq = state.wallets.filter(function (w) { return ql.indexOf(w.name.toLowerCase()) > -1; })[0];
      function wBal(id) {
        return state.txs.reduce(function (a, t) {
          if (t.wallet !== id) return a;
          return a + (t.type === 'in' ? (Number(t.amount) || 0) : -(Number(t.amount) || 0));
        }, 0);
      }
      if (wq) {
        var wn = state.txs.filter(function (t) { return t.wallet === wq.id; }).length;
        return 'Saldo <strong>' + esc(wq.name) + ': ' + fmtRp(wBal(wq.id)) + '</strong> (dihitung dari ' + wn + ' transaksi tercatat).';
      }
      var rows = state.wallets.map(function (w) {
        return '<div class="bar-row"><div class="bar-label">' + esc(w.name) + '</div><div class="bar-val">' + fmtRp(wBal(w.id)) + '</div></div>';
      }).join('');
      var totW = state.wallets.reduce(function (a, w) { return a + wBal(w.id); }, 0);
      return '<strong>Saldo semua dompet: ' + fmtRp(totW) + '</strong> (dihitung dari transaksi yang tercatat).' + rows;
    }
    if (ql.indexOf('pemasukan') > -1 || ql.indexOf('penghasilan') > -1 || ql.indexOf('uang masuk') > -1 || (ql.indexOf('gaji') > -1 && ql.indexOf('bulan') > -1)) {
      var mIn = ql.indexOf('bulan lalu') > -1 ? prev : cur;
      var isGaji = ql.indexOf('gaji') > -1;
      var inList = txInMonth(mIn, isGaji ? function (t) { return t.cat === 'gaji'; } : null).filter(function (t) { return t.type === 'in'; });
      var totIn = inList.reduce(function (a, t) { return a + (Number(t.amount) || 0); }, 0);
      if (!inList.length) return 'Belum ada pemasukan tercatat di ' + monthShort(mIn) + '.';
      var byIn = {};
      inList.forEach(function (t) { byIn[t.cat] = (byIn[t.cat] || 0) + (Number(t.amount) || 0); });
      var topIn = Object.keys(byIn).sort(function (x, y) { return byIn[y] - byIn[x]; })[0];
      return 'Pemasukan ' + monthShort(mIn) + ': <strong>+' + fmtRp(totIn) + '</strong> dari ' + inList.length + ' pemasukan.' +
        (topIn ? ' Terbesar dari <strong>' + esc(catOf(topIn).name) + ' (' + fmtRp(byIn[topIn]) + ')</strong>.' : '');
    }
    if (ql.indexOf('hari ini') > -1) {
      var dd = now.getDate(), mm = now.getMonth() + 1;
      var today = now.getFullYear() + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd;
      var tList = state.txs.filter(function (t) { return t.date === today; });
      var oT = sumOut(tList), iT = sumBy(tList, 'in');
      if (!tList.length) return 'Hari ini belum ada transaksi yang tercatat.';
      return 'Hari ini kamu habis <strong>' + fmtRp(oT) + '</strong> dari ' + tList.filter(function (t) { return t.type === 'out'; }).length + ' pengeluaran' + (iT > 0 ? ', pemasukan +' + fmtRp(iT) : '') + '.';
    }
    if (ql.indexOf('banding') > -1 || ql.indexOf('lebih boros') > -1 || ql.indexOf('lebih hemat') > -1) {
      var oc = sumOut(txInMonth(cur)), op = sumOut(txInMonth(prev));
      if (op <= 0) return 'Bulan ini kamu habis ' + fmtRp(oc) + '. Bulan lalu belum ada pengeluaran tercatat, jadi belum bisa dibandingkan.';
      var dp = Math.round((oc - op) / op * 100);
      return monthShort(cur) + ' kamu habis <strong>' + fmtRp(oc) + '</strong>, vs ' + monthShort(prev) + ' ' + fmtRp(op) + ' — <strong>' + Math.abs(dp) + '% ' + (dp >= 0 ? 'lebih boros' : 'lebih hemat') + '</strong>.';
    }
    if (ql.indexOf('transaksi terbesar') > -1 || ql.indexOf('paling mahal') > -1) {
      var outs = txInMonth(cur).filter(function (t) { return t.type === 'out'; });
      if (!outs.length) return 'Belum ada pengeluaran bulan ini.';
      var big = outs.slice().sort(function (x, y) { return (Number(y.amount) || 0) - (Number(x.amount) || 0); })[0];
      return 'Pengeluaran terbesar bulan ini: <strong>' + esc(big.note || catOf(big.cat).name) + ' — ' + fmtRp(Number(big.amount) || 0) + '</strong> (' + esc(catOf(big.cat).name) + ', ' + esc(walletOf(big.wallet).name) + ', ' + esc(big.date || '') + ').';
    }
    if (ql.indexOf('paling banyak') > -1 || ql.indexOf('paling boros') > -1 || ql.indexOf('paling besar') > -1) {
      var mTop = ql.indexOf('bulan lalu') > -1 ? prev : cur;
      var byC = {};
      txInMonth(mTop).forEach(function (t) { if (t.type === 'out') byC[t.cat] = (byC[t.cat] || 0) + (Number(t.amount) || 0); });
      var tk = Object.keys(byC).sort(function (x, y) { return byC[y] - byC[x]; })[0];
      if (!tk) return 'Belum ada pengeluaran di ' + monthShort(mTop) + '.';
      return monthShort(mTop) + ' paling banyak habis buat <strong>' + esc(catOf(tk).name) + ': ' + fmtRp(byC[tk]) + '</strong>.';
    }
    var CAT_WORDS = { makan: ['makan', 'minum', 'kuliner'], transport: ['transport', 'bensin', 'parkir', 'ojek', 'bbm'], belanja: ['belanja'], tagihan: ['tagihan'], pulsa: ['pulsa', 'internet', 'kuota'], hiburan: ['hiburan', 'nonton', 'game'], kesehatan: ['kesehatan', 'obat', 'dokter'], servis: ['servis', 'sparepart', 'bengkel'], jualan: ['jualan', 'dagangan'], transfer: ['transfer masuk'] };
    var hitCat = null;
    if (ql.indexOf('servis') > -1 && ql.indexOf('hp') > -1) { hitCat = 'servis-masuk'; }
    else {
      Object.keys(CAT_WORDS).some(function (id) {
        var hit = CAT_WORDS[id].some(function (w) { return ql.indexOf(w) > -1; });
        if (hit) { hitCat = id; return true; }
        return false;
      });
    }
    if (hitCat) {
      var mCat = ql.indexOf('bulan lalu') > -1 ? prev : cur;
      var cList = txInMonth(mCat, function (t) { return t.cat === hitCat; });
      var cIsIn = catOf(hitCat).type === 'in';
      var cSum = cIsIn ? sumBy(cList, 'in') : sumOut(cList);
      var cN = cList.filter(function (t) { return t.type === (cIsIn ? 'in' : 'out'); }).length;
      if (!cN) return 'Belum ada ' + (cIsIn ? 'pemasukan' : 'pengeluaran') + ' buat ' + esc(catOf(hitCat).name) + ' di ' + monthShort(mCat) + '.';
      return monthShort(mCat) + ' buat <strong>' + esc(catOf(hitCat).name) + '</strong> ' + (cIsIn ? 'masuk +' : 'habis ') + '<strong>' + fmtRp(cSum) + '</strong> dari ' + cN + ' transaksi.';
    }
    if (ql.indexOf('bulan ini') > -1) {
      var o = sumOut(txInMonth(cur));
      return 'Bulan ini (' + monthShort(cur) + ') kamu sudah habis <strong>' + fmtRp(o) + '</strong>.';
    }
    if (ql.indexOf('bulan lalu') > -1) {
      var o2 = sumOut(txInMonth(prev));
      return 'Bulan lalu (' + monthShort(prev) + ') kamu habis <strong>' + fmtRp(o2) + '</strong>.';
    }
    if (ql.indexOf('anggaran') > -1 || ql.indexOf('sisa aman') > -1) {
      var spent = sumOut(txInMonth(cur));
      return AlfaDB.getBudget(cur).then(function (bb) {
        if (!bb || !bb.amount) return 'Belum ada anggaran bulan ini. Pasang dulu di bagian Anggaran — nanti aku bisa hitung sisa aman per harimu.';
        var dim = daysInMonth(now.getFullYear(), now.getMonth());
        var left = Math.max(dim - now.getDate() + 1, 1);
        var perDay = Math.max(Math.floor((bb.amount - spent) / left), 0);
        return 'Anggaran ' + monthShort(cur) + ': ' + fmtRp(bb.amount) + ', terpakai ' + fmtRp(spent) + ', sisa ' + fmtRp(bb.amount - spent) + '. Sisa aman per hari: <strong>' + fmtRp(perDay) + ' / hari</strong>.';
      });
    }
    if (ql.indexOf('kekayaan') > -1 || ql.indexOf('aset') > -1 || ql.indexOf('total harta') > -1) {
      return 'Kekayaan bersihmu sekarang <strong>' + fmtRp(assetNet()) + '</strong> dari ' + state.assets.length + ' aset yang tercatat.';
    }
    return 'Aku bisa jawab dari catatanmu sendiri. Coba tanya: "Bulan lalu habis berapa buat kopi?", "Pemasukan bulan ini berapa?", "Saldo GoPay berapa?", "Hari ini habis berapa?", atau "Daftar harta untuk SPT".';
  }
  function addChat(role, html) {
    var box = $('#ask-chat');
    if (!box) return;
    var div = document.createElement('div');
    div.className = 'ask-bubble chat-in ' + (role === 'user' ? 'ask-user' : 'ask-ai');
    div.innerHTML = html;
    box.appendChild(div);
  }
  function bindAsk() {
    var form = $('#ask-form');
    if (!form) return;
    addChat('ai', 'Halo! Tanya apa saja soal uangmu — kopi bulan lalu, pemasukan bulan ini, saldo dompet, atau daftar harta buat SPT.');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#ask-input');
      var q = (input.value || '').trim();
      if (!q) return;
      addChat('user', esc(q));
      input.value = '';
      var ans = askAnswer(q);
      if (ans && ans.then) { ans.then(function (a) { addChat('ai', a || 'Belum ada datanya.'); }); }
      else addChat('ai', ans);
    });
    $all('#ask-chips .chip').forEach(function (ch) {
      ch.addEventListener('click', function () {
        addChat('user', esc(ch.dataset.q));
        addChat('ai', askAnswer(ch.dataset.q));
      });
    });
  }

  /* ---------- tambah transaksi ---------- */
  function bindAdd() {
    var form = $('#add-form');
    renderAddChips();
    $('#add-date').value = todayKey();
    $all('#add-type button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.addType = b.dataset.type;
        $all('#add-type button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderAddChips();
      });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var amt = parseAmount($('#add-amount').value);
      if (!amt || amt <= 0) { toast('Isi nominal dulu.'); return; }
      if (!state.addCat) { toast('Pilih kategori dulu.'); return; }
      if (!state.addWallet) { toast('Pilih dompet dulu.'); return; }
      var t = {
        amount: amt,
        type: state.addType,
        cat: state.addCat,
        wallet: state.addWallet,
        note: $('#add-note').value.trim(),
        date: $('#add-date').value || todayKey(),
        source: 'manual'
      };
      var file = $('#add-receipt').files[0];
      AlfaDB.addTx(t).then(function (saved) {
        state._flashTx = saved.id; /* transaksi baru: beri animasi masuk di daftar */
        var done = Promise.resolve();
        if (file) done = AlfaDB.saveReceipt(saved.id, file);
        return done.then(function () {
          form.reset();
          $('#add-date').value = todayKey();
          $('#receipt-name').textContent = '';
          return loadAll();
        });
      }).then(function () {
        renderAll();
        toast('Tersimpan ' + fmtRp(amt) + '.');
        showView('dashboard');
      });
    });
    $('#add-receipt').addEventListener('change', function () {
      var f = this.files[0];
      $('#receipt-name').textContent = f ? ('Struk: ' + f.name + ' (' + Math.round(f.size / 1024) + ' KB)') : '';
    });
  }

  function parseAmount(s) {
    if (!s) return 0;
    s = String(s).replace(/[^0-9]/g, '');
    return parseInt(s, 10) || 0;
  }

  function renderAddChips() {
    var cats = state.cats.filter(function (c) { return c.type === state.addType; });
    if (!state.addCat || !cats.some(function (c) { return c.id === state.addCat; })) {
      state.addCat = cats.length ? cats[0].id : null;
    }
    $('#add-cats').innerHTML = cats.map(function (c) {
      return '<button type="button" class="chip' + (c.id === state.addCat ? ' on' : '') + '" data-cat="' + esc(c.id) + '">' + esc(c.icon) + ' ' + esc(c.name) + '</button>';
    }).join('');
    $all('#add-cats .chip').forEach(function (ch) {
      ch.addEventListener('click', function () { state.addCat = ch.dataset.cat; renderAddChips(); });
    });
    if (!state.addWallet || !state.wallets.some(function (w) { return w.id === state.addWallet; })) {
      state.addWallet = state.wallets.length ? state.wallets[0].id : null;
    }
    $('#add-wallets').innerHTML = state.wallets.map(function (w) {
      return '<button type="button" class="chip' + (w.id === state.addWallet ? ' on' : '') + '" data-wallet="' + esc(w.id) + '">' + esc(w.name) + '</button>';
    }).join('');
    $all('#add-wallets .chip').forEach(function (ch) {
      ch.addEventListener('click', function () { state.addWallet = ch.dataset.wallet; renderAddChips(); });
    });
  }

  /* ---------- catat pakai suara ----------
     Alur: Bicara (teks live, bisa juga ketik) -> Buat draf ->
     cek di Periksa draf (Transaksi -> Draft) -> Simpan.
     Parser lokal, tanpa server/AI luar. Suara diubah jadi teks oleh
     pengenal suara bawaan browser; rekaman tidak pernah disimpan. */
  var VOICE_SLANG = { cepek: 100, gopek: 500, seceng: 1000, noceng: 2000, goceng: 5000, ceban: 10000, goban: 50000 };
  var VOICE_ONES = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11 };
  var VOICE_WALLET_ALIAS = { tunai: ['tunai', 'cash'], gopay: ['gopay', 'go-pay'], ovo: ['ovo'], dana: ['dana'], shopeepay: ['shopeepay', 'shopee pay'], linkaja: ['linkaja'], bca: ['bca'], bri: ['bri'], mandiri: ['mandiri', 'livin'], 'kartu kredit': ['kartu kredit', 'kartu', 'kredit'] };
  var VOICE_CAT_WORDS = [
    ['kopi', /kopi|latte|americano/],
    ['makan', /makan|sarapan|nasi|ayam|bakso|\bmie\b|jajan|camilan|minum|es teh|\bteh\b|soto|pecel|warteg|kantin|resto|martabak|gorengan|roti|burger|pizza|seafood/],
    ['transport', /bensin|\bbbm\b|parkir|ojek|grab|gojek|\btol\b|bus|kereta|angkot|taksi|travel|solar|pertamax|pertalite/],
    ['belanja', /belanja|shopee|tokopedia|indomaret|alfamart|pasar|baju|celana|sepatu|\btas\b|skincare|supermarket|sayur|buah/],
    ['tagihan', /listrik|\bair\b|pdam|internet|wifi|\bkos\b|sewa|kontrakan|tagihan|iuran|\bpln\b|bpjs/],
    ['pulsa', /pulsa|kuota|paket data|voucher/],
    ['hiburan', /nonton|bioskop|game|spotify|netflix|langganan|youtube|konser|liburan|hotel/],
    ['kesehatan', /obat|dokter|klinik|vitamin|apotek|rumah sakit/],
    ['servis', /servis|service|bengkel|\boli\b|sparepart|reparasi/]
  ];
  var VOICE_FILLER = ['beli', 'bayar', 'pakai', 'pake', 'tunai', 'cash', 'dan', 'terus', 'trus', 'lalu', 'plus', 'yang', 'buat', 'untuk', 'sama', 'di', 'ke', 'dari', 'sebesar', 'rp', 'rupiah', 'senilai', 'dengan', 'saya', 'aku', 'gue', 'tolong', 'catat', 'catatin'];
  function escapeVoiceRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function tokenizeVoice(text) {
    return (text || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9\s.,]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  }
  /* "dua puluh lima ribu" -> 25000 ; "satu koma lima juta" -> 1500000 */
  function parseIdWords(words) {
    var total = 0, cur = 0, lastOne = 0, frac = '', base = null, used = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (w === 'koma') {
        if (base != null) break;
        base = total + cur; total = 0; cur = 0; lastOne = 0; used++; continue;
      }
      if (base != null) {
        if (VOICE_ONES[w] != null && VOICE_ONES[w] < 10) { frac += VOICE_ONES[w]; used++; continue; }
        if (w === 'ribu' || w === 'juta' || w === 'jt') {
          var mult = w === 'ribu' ? 1000 : 1e6;
          return { value: Math.round((base + parseFloat('0.' + (frac || '0'))) * mult), used: used + 1 };
        }
        break;
      }
      if (w === 'seratus') { cur += 100; lastOne = 0; used++; continue; }
      if (w === 'seribu') { total += 1000; cur = 0; lastOne = 0; used++; continue; }
      if (w === 'sejuta') { total += 1e6; cur = 0; lastOne = 0; used++; continue; }
      if (VOICE_ONES[w] != null) { cur += VOICE_ONES[w]; lastOne = VOICE_ONES[w]; used++; continue; }
      if (w === 'belas') { if (!lastOne) break; cur = cur - lastOne + 10 + lastOne; lastOne = 0; used++; continue; }
      if (w === 'puluh') { if (!lastOne) break; cur = cur - lastOne + lastOne * 10; lastOne = 0; used++; continue; }
      if (w === 'ratus') { cur = (cur || 1) * 100; lastOne = 0; used++; continue; }
      if (w === 'ribu') { total += (cur || 1) * 1000; cur = 0; lastOne = 0; used++; continue; }
      if (w === 'juta' || w === 'jt') { total += (cur || 1) * 1e6; cur = 0; lastOne = 0; used++; continue; }
      break;
    }
    if (!used) return { value: 0, used: 0 };
    total = base != null ? base + (frac ? parseFloat('0.' + frac) : 0) : total + cur;
    return { value: Math.round(total), used: used };
  }
  /* "25.000" -> 25000 ; "1,5" -> 1.5 */
  function parseDigitAmount(s) {
    if (/^\d+\.\d{1,2}$/.test(s)) return parseFloat(s); /* 7.5 -> 7,5 (desimal) */
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseInt(s.replace(/\./g, ''), 10);
    if (/^\d+,\d{3}$/.test(s)) return parseInt(s.replace(',', ''), 10);
    if (s.indexOf(',') >= 0) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return parseFloat(s.replace(/\./g, ''));
  }
  function findVoiceAmounts(words) {
    var out = [], i = 0;
    while (i < words.length) {
      var w = words[i], m = /^(\d[\d.,]*)(rb|ribu|k|jt|juta)?$/.exec(w);
      if (m) {
        var nxt = words[i + 1];
        if (nxt && VOICE_SLANG[nxt] != null) { i++; continue; } /* "2 ceban": digitnya pengali, bukan nominal */
        var mult = 1, j = i + 1;
        if (!m[2] && nxt) {
          if (nxt === 'rb' || nxt === 'ribu' || nxt === 'k') { mult = 1000; j++; }
          else if (nxt === 'jt' || nxt === 'juta') { mult = 1e6; j++; }
        } else if (m[2]) { mult = /^(jt|juta)$/.test(m[2]) ? 1e6 : 1000; }
        out.push({ start: i, end: j, value: Math.round(parseDigitAmount(m[1]) * mult), bare: !m[2] && j === i + 1 });
        i = j; continue;
      }
      if (VOICE_SLANG[w] != null) {
        var multN = 1, start = i, prev = words[i - 1];
        if (prev != null) {
          if (/^\d+$/.test(prev)) { multN = parseInt(prev, 10); start = i - 1; }
          else if (VOICE_ONES[prev] != null) { multN = VOICE_ONES[prev]; start = i - 1; }
        }
        out.push({ start: start, end: i + 1, value: multN * VOICE_SLANG[w], bare: false });
        i++; continue;
      }
      var r = parseIdWords(words.slice(i));
      if (r.used > 0 && r.value > 0) {
        if (VOICE_SLANG[words[i + r.used]] != null) { i++; continue; } /* "dua ceban": katanya pengali */
        out.push({ start: i, end: i + r.used, value: r.value, bare: false });
        i += r.used; continue;
      }
      i++;
    }
    /* angka telanjang kecil yang diikuti nama + nominal lain = jumlah barang, bukan harga ("2 kopi 50rb") */
    return out.filter(function (a, idx) {
      if (!a.bare || a.value >= 1000) return true;
      var after = out.slice(idx + 1);
      if (!after.length) return true;
      var nextTok = words[a.end];
      return !(nextTok && !/^\d/.test(nextTok));
    });
  }
  function splitVoiceSentence(text) {
    /* lindungi koma desimal ("7,5 juta") supaya tidak terbelah jadi dua draf */
    var safe = (text || '').replace(/(\d),(\d)/g, '$1.$2');
    var parts = safe.toLowerCase().split(/\s*(?:,|;| dan | terus | trus | lalu | plus | & )\s*/).filter(function (p) { return p.trim(); });
    var segs = [];
    parts.forEach(function (p) {
      var words = tokenizeVoice(p);
      var amounts = findVoiceAmounts(words);
      if (amounts.length <= 1) { segs.push(p.trim()); return; }
      var prevEnd = 0;
      amounts.forEach(function (a) {
        var segWords = words.slice(prevEnd, a.start).concat(words.slice(a.start, a.end));
        segs.push(segWords.join(' '));
        prevEnd = a.end;
      });
      var tail = words.slice(prevEnd);
      if (tail.length && segs.length) segs[segs.length - 1] += ' ' + tail.join(' ');
    });
    return segs.filter(Boolean);
  }
  function parseVoiceAmount(seg) {
    var words = tokenizeVoice(seg);
    var amounts = findVoiceAmounts(words);
    if (!amounts.length) return { amount: 0, rest: seg };
    var a = amounts[amounts.length - 1];
    return { amount: a.value, rest: words.slice(0, a.start).concat(words.slice(a.end)).join(' ') };
  }
  function isVoiceWalletWord(w) {
    var hit = false;
    Object.keys(VOICE_WALLET_ALIAS).forEach(function (k) { if (VOICE_WALLET_ALIAS[k].indexOf(w) >= 0) hit = true; });
    state.wallets.forEach(function (x) { if ((x.name || '').toLowerCase() === w) hit = true; });
    return hit;
  }
  function cleanVoiceNote(rest) {
    var words = tokenizeVoice(rest).filter(function (w) {
      return VOICE_FILLER.indexOf(w) < 0 && VOICE_SLANG[w] == null && !isVoiceWalletWord(w);
    });
    var s = words.join(' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }
  function guessVoiceWallet(text) {
    var t = ' ' + (text || '').toLowerCase() + ' ';
    var found = null;
    state.wallets.forEach(function (w) {
      var name = (w.name || '').toLowerCase().trim();
      if (name && t.indexOf(name) >= 0) found = w.id;
    });
    if (found) return found;
    var aliasToName = { tunai: 'Tunai', gopay: 'GoPay', ovo: 'OVO', dana: 'DANA', shopeepay: 'ShopeePay', linkaja: 'LinkAja', bca: 'BCA', bri: 'BRI', mandiri: 'Mandiri' };
    var keys = Object.keys(VOICE_WALLET_ALIAS);
    for (var i = 0; i < keys.length; i++) {
      var aliases = VOICE_WALLET_ALIAS[keys[i]];
      for (var j = 0; j < aliases.length; j++) {
        if (new RegExp('\\b' + escapeVoiceRe(aliases[j]) + '\\b').test(t)) {
          var w = state.wallets.find(function (x) { return (x.name || '').toLowerCase() === (aliasToName[keys[i]] || keys[i]).toLowerCase(); });
          if (w) return w.id;
        }
      }
    }
    return null;
  }
  function isIncomeText(text) {
    return /\bgaji\b|\bgajian\b|\bbonus\b|\bthr\b|\brefund\b|\bcashback\b|\bjual\b|\bjualan\b|\bhonor\b|\bkomisi\b|\bfee\b/.test((text || '').toLowerCase());
  }
  function guessVoiceCat(text, type) {
    var t = ' ' + (text || '').toLowerCase() + ' ';
    function has(id) { return state.cats.some(function (c) { return c.id === id && c.type === type; }); }
    function firstOf(tp) { var l = state.cats.filter(function (c) { return c.type === tp; }); return l.length ? l[0].id : null; }
    function pick(id, fb) { return has(id) ? id : (fb || firstOf(type) || (type === 'in' ? 'lain-masuk' : 'lainnya')); }
    if (type === 'in') {
      if (/gaji|gajian/.test(t)) return pick('gaji', 'lain-masuk');
      if (/jual|jualan/.test(t)) return pick('jualan', 'lain-masuk');
      if (/transfer|\btf\b/.test(t)) return pick('transfer', 'lain-masuk');
      if (/servis|service/.test(t)) return pick('servis-masuk', 'lain-masuk');
      return pick('lain-masuk');
    }
    var byName = null;
    state.cats.forEach(function (c) { if (c.type === 'out' && c.name && t.indexOf(c.name.toLowerCase()) >= 0) byName = c.id; });
    if (byName) return byName;
    for (var i = 0; i < VOICE_CAT_WORDS.length; i++) {
      if (VOICE_CAT_WORDS[i][1].test(t)) return pick(VOICE_CAT_WORDS[i][0], 'lainnya');
    }
    return pick('lainnya');
  }
  function parseVoiceSentence(text) {
    var parts = splitVoiceSentence(text);
    var sentWallet = guessVoiceWallet(text);
    var defWallet = state.wallets.length ? state.wallets[0].id : 'tunai';
    return parts.map(function (seg) {
      var amt = parseVoiceAmount(seg);
      var type = isIncomeText(seg) ? 'in' : 'out';
      var wallet = guessVoiceWallet(seg) || sentWallet || defWallet;
      var note = cleanVoiceNote(amt.rest);
      return { amount: amt.amount || 0, type: type, cat: guessVoiceCat(seg, type), wallet: wallet, merchant: note || 'Transaksi', note: note || 'Transaksi', date: todayKey(), source: 'suara', raw: (text || '').trim() };
    });
  }
  var voiceRec = null, voiceBase = '', voiceActive = false, voicePreviewDrafts = [];
  function setVoiceUI(recording) {
    var startBtn = $('#btn-voice-start'), stopBtn = $('#btn-voice-stop'), st = $('#voice-status');
    if (!startBtn || !stopBtn || !st) return;
    startBtn.hidden = recording;
    stopBtn.hidden = !recording;
    startBtn.classList.toggle('recording', recording);
    if (recording) st.innerHTML = '<span class="voice-rec-dot"></span>Mendengarkan… ketuk Berhenti kalau sudah selesai.';
    else st.textContent = 'Suara diubah jadi teks oleh browser di HP-mu; rekaman tidak disimpan.';
  }
  function startVoiceRec() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Suara tidak didukung browser ini. Ketik manual ya.'); return; }
    try {
      stopVoiceRec(true);
      var rec = new SR();
      rec.lang = 'id-ID'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
      voiceBase = ($('#voice-text').value || '').trim();
      voiceRec = rec; voiceActive = true;
      var box = $('#voice-text');
      rec.onresult = function (e) {
        var interim = '', finalTxt = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) finalTxt += e.results[i][0].transcript;
          else interim += e.results[i][0].transcript;
        }
        if (finalTxt) voiceBase = (voiceBase ? voiceBase + ' ' : '') + finalTxt.trim();
        box.value = (voiceBase ? voiceBase + ' ' : '') + interim;
      };
      rec.onerror = function (ev) {
        voiceActive = false; voiceRec = null; setVoiceUI(false);
        $('#voice-status').textContent = (ev && ev.error === 'not-allowed')
          ? 'Izin mikrofon ditolak. Izinkan dulu di pengaturan browser, atau ketik manual.'
          : 'Suara gagal. Coba lagi atau ketik manual.';
      };
      rec.onend = function () {
        if (voiceActive) { voiceActive = false; voiceRec = null; setVoiceUI(false); $('#voice-status').textContent = 'Rekaman berhenti. Cek kalimatnya, lalu ketuk Buat draf.'; }
      };
      rec.start();
      setVoiceUI(true);
    } catch (e) { toast('Suara gagal dimulai.'); }
  }
  function stopVoiceRec(silent) {
    if (voiceRec) { try { voiceActive = false; var r = voiceRec; voiceRec = null; r.stop(); } catch (e) {} }
    if (!silent) { setVoiceUI(false); $('#voice-status').textContent = 'Rekaman berhenti. Cek kalimatnya, lalu ketuk Buat draf.'; }
  }
  function bindVoice() {
    var startBtn = $('#btn-voice-start'), stopBtn = $('#btn-voice-stop');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      startBtn.disabled = true; startBtn.textContent = '🎙️ Suara tidak didukung';
      $('#voice-status').textContent = 'Browser ini tidak mendukung suara. Ketik kalimatnya di atas, lalu ketuk Buat draf.';
    } else {
      startBtn.addEventListener('click', startVoiceRec);
    }
    stopBtn.addEventListener('click', function () { stopVoiceRec(false); });
    $('#btn-voice-drafts').addEventListener('click', makeVoiceDrafts);
    AlfaDB.kvGet('voice.auto').then(function (v) {
      state.voiceAuto = (v === '1');
      var t = $('#set-voice-auto'); if (t) t.checked = state.voiceAuto;
    });
  }
  function makeVoiceDrafts() {
    var text = ($('#voice-text').value || '').trim();
    if (!text) { toast('Isi kalimatnya dulu — ucapkan atau ketik.'); return; }
    var drafts = parseVoiceSentence(text);
    voicePreviewDrafts = drafts;
    renderVoicePreview();
    if (!drafts.length) { toast('Tidak ada yang dimengerti. Contoh: kopi 25rb'); return; }
    var noAmt = drafts.filter(function (d) { return !d.amount; }).length;
    $('#voice-status').textContent = drafts.length + ' draf dibuat.' + (noAmt ? ' ' + noAmt + ' belum ada nominalnya — perbaiki di Draft.' : ' Cek dulu, lalu simpan.');
  }
  function renderVoicePreview() {
    var box = $('#voice-preview');
    if (!box) return;
    if (!voicePreviewDrafts.length) { box.innerHTML = ''; return; }
    box.innerHTML = voicePreviewDrafts.map(function (d, i) {
      return '<div class="voice-preview-row"><div><div style="font-weight:800">' + esc(d.merchant) + '</div>' +
        '<div class="small muted">' + esc(catOf(d.cat).name) + ' · ' + esc(walletOf(d.wallet).name) + ' · ' + (d.type === 'in' ? 'Pemasukan' : 'Pengeluaran') + '</div></div>' +
        '<div style="display:flex;gap:8px;align-items:center"><div style="font-weight:800;white-space:nowrap">' + (d.amount ? fmtRp(d.amount) : 'Rp ?') + '</div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-voice-del="' + i + '">✕</button></div></div>';
    }).join('') +
    '<button type="button" class="btn btn-block" id="btn-voice-save" style="margin-top:10px">Simpan ' + voicePreviewDrafts.length + ' draf</button>';
    $all('[data-voice-del]', box).forEach(function (b) {
      b.addEventListener('click', function () { voicePreviewDrafts.splice(parseInt(b.dataset.voiceDel, 10), 1); renderVoicePreview(); });
    });
    var saveBtn = $('#btn-voice-save');
    if (saveBtn) saveBtn.addEventListener('click', saveVoiceDrafts);
  }
  function saveVoiceDrafts() {
    var list = voicePreviewDrafts.slice();
    if (!list.length) return;
    Promise.all(list.map(function (d) { return AlfaDB.saveDraft(d); })).then(function () {
      voicePreviewDrafts = []; renderVoicePreview();
      $('#voice-text').value = '';
      return loadAll();
    }).then(function () {
      renderAll(); updateDraftBadge();
      toast(list.length + ' draf disimpan. Cek di Transaksi → Draft.');
      showView('tx'); switchTxTab('drafts');
    });
  }

  /* ---------- daftar transaksi ---------- */
  function bindTx() {
    $('#tx-search').addEventListener('input', function () { state.txFilter = this.value.toLowerCase(); renderTxList(); });
    $all('#tx-type button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.txType = b.dataset.type;
        $all('#tx-type button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderTxList();
      });
    });
    $('#tx-month').addEventListener('change', function () { state.month = this.value; renderTxList(); renderDashboard(); });
  }
  function switchTxTab(tab) {
    $all('#tx-type button').forEach(function (b) { b.classList.toggle('on', b.dataset.type === tab); });
    state.txType = tab;
    renderTxList();
  }

  function renderTxList() {
    var mInput = $('#tx-month');
    if (!mInput.value) mInput.value = state.month;
    state.month = mInput.value;
    var list = state.txs.slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0); });
    list = list.filter(function (t) { return (t.date || '').slice(0, 7) === state.month; });
    if (state.txType !== 'all' && state.txType !== 'drafts') list = list.filter(function (t) { return t.type === state.txType; });
    if (state.txFilter) {
      list = list.filter(function (t) {
        return ((t.note || '') + ' ' + catOf(t.cat).name + ' ' + walletOf(t.wallet).name).toLowerCase().indexOf(state.txFilter) > -1;
      });
    }
    var box = $('#tx-list');
    if (state.txType === 'drafts') { renderDraftList(box); return; }
    if (!list.length) { box.innerHTML = '<div class="card card-soft" style="text-align:center;color:var(--muted)">Belum ada transaksi di bulan ini.</div>'; return; }
    box.innerHTML = list.map(txRow).join('');
    if (state._flashTx) {
      var fresh = box.querySelector('.tx[data-txid="' + state._flashTx + '"]');
      if (fresh) fresh.classList.add('tx-new');
    }
    bindTxRows(box);
  }

  function openEditTx(id) {
    AlfaDB.getTx(id).then(function (t) {
      if (!t) return;
      openSheet(
        '<h2>Edit Transaksi</h2>' +
        '<div class="muted small" style="margin-bottom:14px">' + esc(catOf(t.cat).name) + ' · ' + esc(t.date || '') + '</div>' +
        '<div class="field"><label>Nominal (Rp)</label><input id="ed-amount" class="input" inputmode="numeric" value="' + t.amount + '"></div>' +
        '<div class="field"><label>Catatan</label><input id="ed-note" class="input" value="' + esc(t.note || '') + '"></div>' +
        '<div class="field"><label>Tanggal</label><input id="ed-date" class="input" type="date" value="' + esc(t.date || '') + '"></div>' +
        '<div id="ed-receipt"></div>' +
        (t.type === 'out' ? '<button class="btn btn-ghost btn-block" id="ed-split" style="margin-top:16px">Bagi patungan dari transaksi ini</button>' : '') +
        '<div style="display:flex;gap:8px;margin-top:16px">' +
        '<button class="btn btn-block" id="ed-save">Simpan</button>' +
        '<button class="btn btn-danger" id="ed-del">Hapus</button></div>'
      );
      var splitBtn = $('#ed-split');
      if (splitBtn) splitBtn.addEventListener('click', function () {
        openSplitSheet({
          title: t.note || catOf(t.cat).name,
          total: t.amount,
          date: t.date || todayKey(),
          sourceTxId: t.id,
          cat: t.cat,
          wallet: t.wallet
        });
      });
      AlfaDB.getReceipt(id).then(function (r) {
        if (r && r.blob) {
          var url = URL.createObjectURL(r.blob);
          $('#ed-receipt').innerHTML = '<div class="field"><label>Struk terlampir</label><img src="' + url + '" style="border-radius:12px;border:1px solid var(--line);max-height:220px"></div>';
        }
      });
      $('#ed-save').addEventListener('click', function () {
        t.amount = parseAmount($('#ed-amount').value);
        t.note = $('#ed-note').value.trim();
        t.date = $('#ed-date').value || t.date;
        if (!t.amount) { toast('Nominal tidak boleh kosong.'); return; }
        AlfaDB.updateTx(t).then(loadAll).then(function () { renderAll(); closeSheet(); toast('Transaksi diperbarui.'); });
      });
      $('#ed-del').addEventListener('click', function () {
        if (!confirm('Hapus transaksi ini?')) return;
        AlfaDB.deleteTx(id).then(loadAll).then(function () { renderAll(); closeSheet(); toast('Transaksi dihapus.'); });
      });
    });
  }

  /* ---------- sheet modal ---------- */
  function openSheet(html) {
    $('#sheet').innerHTML = html;
    $('#sheet').classList.add('on');
    $('#sheet-backdrop').classList.add('on');
  }
  function closeSheet() {
    $('#sheet').classList.remove('on');
    $('#sheet-backdrop').classList.remove('on');
  }

  // Sheet tambah/ubah dompet: nama + pilihan kategori (chip). Kategori
  // otomatis mengikuti tebakan dari nama selama user belum memilih manual.
  function openWalletSheet(w) {
    var isEdit = !!w;
    var selKind = isEdit ? (w.kind || 'lain') : 'lain';
    var manualKind = false;
    openSheet(
      '<h2>' + (isEdit ? 'Ubah Dompet' : 'Tambah Dompet') + '</h2>' +
      '<div class="field"><label>Nama dompet</label><input id="wl-name" class="input" placeholder="misal: DANA, BRI" value="' + esc(isEdit ? w.name : '') + '"></div>' +
      '<div class="field"><label>Kategori</label><div class="chips" id="wl-kinds">' +
        WALLET_KINDS.map(function (k) {
          return '<button type="button" class="chip' + (k.id === selKind ? ' on' : '') + '" data-kind="' + k.id + '">' + k.label + '</button>';
        }).join('') +
      '</div></div>' +
      '<div style="display:flex;gap:8px;margin-top:16px"><button class="btn btn-block" id="wl-save">Simpan</button></div>'
    );
    var nameInput = $('#wl-name');
    function paintKinds() {
      $all('#wl-kinds .chip').forEach(function (ch) {
        ch.classList.toggle('on', ch.dataset.kind === selKind);
      });
    }
    nameInput.addEventListener('input', function () {
      if (manualKind) return;
      selKind = guessWalletKind(nameInput.value);
      paintKinds();
    });
    $all('#wl-kinds .chip').forEach(function (ch) {
      ch.addEventListener('click', function () {
        selKind = ch.dataset.kind;
        manualKind = true;
        paintKinds();
      });
    });
    $('#wl-save').addEventListener('click', function () {
      var name = nameInput.value.trim();
      if (!name) { toast('Isi nama dompet dulu.'); return; }
      var data = { name: name, kind: selKind };
      if (isEdit) data.id = w.id;
      AlfaDB.saveWallet(data).then(loadAll).then(function () {
        renderAll(); closeSheet();
        toast(isEdit ? 'Dompet diubah.' : 'Dompet ditambah.');
      });
    });
    nameInput.focus();
  }

  /* ---------- anggaran ---------- */
  function bindBudget() {
    $('#budget-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var amt = parseAmount($('#budget-amount').value);
      if (!amt || amt <= 0) { toast('Isi anggaran dulu.'); return; }
      AlfaDB.setBudget(state.month, amt).then(function () {
        renderBudget();
        renderDashboard();
        toast('Anggaran ' + monthName(state.month) + ' dipasang: ' + fmtRp(amt) + '.');
      });
    });
  }
  function renderBudget() {
    $('#budget-month-label').textContent = monthName(state.month);
    AlfaDB.getBudget(state.month).then(function (b) {
      var list = monthTx(state.month);
      var out = sumBy(list, 'out');
      $('#budget-current').textContent = b && b.amount ? fmtRp(b.amount) : 'Belum dipasang';
      $('#budget-spent').textContent = fmtRp(out);
      $('#budget-left').textContent = fmtRp((b ? b.amount : 0) - out);
      if (b && b.amount) $('#budget-amount').value = b.amount;
    });
  }

  /* ---------- draft ---------- */
  function bindDrafts() { /* dirender lewat renderDraftList */ }
  function updateDraftBadge() {
    AlfaDB.allDrafts().then(function (ds) {
      var b = $('#draft-count');
      if (b) b.textContent = ds.length ? ' (' + ds.length + ')' : '';
    });
  }
  function renderDraftList(box) {
    AlfaDB.allDrafts().then(function (ds) {
      ds.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      if (!ds.length) { box.innerHTML = '<div class="card card-soft" style="text-align:center;color:var(--muted)">Tidak ada draft. Draft muncul dari Sync Gmail, Share struk, atau Catat pakai suara.</div>'; return; }
      box.innerHTML = ds.map(function (d) {
        return '<div class="card" style="margin-bottom:10px">' +
          '<div class="row" style="flex-wrap:wrap"><div style="font-weight:800">' + esc(d.merchant || d.raw || 'Transaksi') + '</div>' +
          '<span class="badge">' + esc(d.source || 'draft') + '</span></div>' +
          '<div class="muted small" style="margin:4px 0 10px">' + esc(d.date || '') + (d.cat ? ' · ' + esc(catOf(d.cat).name) : '') + (d.wallet ? ' · ' + esc(walletOf(d.wallet).name) : '') + ' · ' + esc(d.raw || '') + '</div>' +
          '<div class="row" style="flex-wrap:wrap"><div style="font-weight:800;font-size:18px">' + (d.amount ? fmtRp(d.amount) : 'Nominal belum yakin') + '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" data-draft-edit="' + esc(d.id) + '">Perbaiki</button>' +
          '<button class="btn btn-sm" data-draft-ok="' + esc(d.id) + '">Simpan</button>' +
          '<button class="btn btn-danger btn-sm" data-draft-del="' + esc(d.id) + '">Buang</button></div></div></div>';
      }).join('');
      if (ds.length > 1) box.innerHTML = '<button class="btn btn-block" id="btn-draft-save-all" style="margin-bottom:10px">Simpan semua (' + ds.length + ' draf)</button>' +
        '<button class="btn btn-ghost btn-block" id="btn-draft-del-all" style="margin-bottom:10px">Buang semua draft</button>' + box.innerHTML;
      var sa = $('#btn-draft-save-all');
      if (sa) sa.addEventListener('click', confirmAllDrafts);
      var da = $('#btn-draft-del-all');
      if (da) da.addEventListener('click', function () {
        if (!confirm('Buang SEMUA draft (' + ds.length + ')? Tindakan ini tidak bisa dibatalkan.')) return;
        var chain = Promise.resolve();
        ds.forEach(function (d) { chain = chain.then(function () { return AlfaDB.deleteDraft(d.id); }); });
        chain.then(loadAll).then(function () { renderAll(); updateDraftBadge(); toast('Semua draft dibuang.'); });
      });
      $all('[data-draft-ok]', box).forEach(function (btn) {
        btn.addEventListener('click', function () { confirmDraft(btn.dataset.draftOk); });
      });
      $all('[data-draft-del]', box).forEach(function (btn) {
        btn.addEventListener('click', function () {
          AlfaDB.deleteDraft(btn.dataset.draftDel).then(function () { renderTxList(); updateDraftBadge(); toast('Draft dibuang.'); });
        });
      });
      $all('[data-draft-edit]', box).forEach(function (btn) {
        btn.addEventListener('click', function () { openEditDraft(btn.dataset.draftEdit); });
      });
    });
  }
  /* Struk draft ikut pindah ke transaksi baru (kalau ada). */
  function moveDraftReceipt(draftId, txId) {
    return AlfaDB.getReceipt(draftId).then(function (r) {
      if (!r || !r.blob) return;
      return AlfaDB.saveReceipt(txId, r.blob).then(function () { return AlfaDB.deleteReceipt(draftId); });
    });
  }
  function draftToTx(d) {
    return { amount: d.amount, type: d.type || 'out', cat: d.cat || 'lainnya', wallet: d.wallet || 'tunai', note: d.note || d.merchant || 'Dari Gmail', date: d.date || todayKey(), source: d.source || 'gmail' };
  }
  function confirmAllDrafts() {
    AlfaDB.allDrafts().then(function (ds) {
      var ok = ds.filter(function (d) { return d.amount > 0; });
      if (!ok.length) { toast('Belum ada draft bernominal. Lengkapi lewat Perbaiki.'); return Promise.resolve(); }
      var chain = Promise.resolve();
      ok.forEach(function (d) {
        chain = chain.then(function () {
          return AlfaDB.addTx(draftToTx(d)).then(function (saved) {
            return moveDraftReceipt(d.id, saved.id).then(function () { return AlfaDB.deleteDraft(d.id); });
          });
        });
      });
      return chain.then(loadAll);
    }).then(function () { renderAll(); updateDraftBadge(); toast('Semua draf tersimpan sebagai transaksi.'); });
  }
  function confirmDraft(id) {
    AlfaDB.allDrafts().then(function (ds) {
      var d = ds.find(function (x) { return x.id === id; });
      if (!d || !d.amount) { toast('Lengkapi nominal dulu lewat tombol Perbaiki.'); return; }
      return AlfaDB.addTx(draftToTx(d)).then(function (saved) {
        return moveDraftReceipt(id, saved.id).then(function () { return AlfaDB.deleteDraft(id); });
      }).then(loadAll).then(function () {
        renderAll(); toast('Draft disimpan sebagai transaksi.');
      });
    });
  }
  function openEditDraft(id) {
    AlfaDB.allDrafts().then(function (ds) {
      var d = ds.find(function (x) { return x.id === id; });
      if (!d) return;
      openSheet(
        '<h2>Perbaiki Draft</h2><div class="muted small" style="margin-bottom:14px">' + esc(d.raw || '') + '</div>' +
        '<div class="field"><label>Nominal (Rp)</label><input id="dr-amount" class="input" inputmode="numeric" value="' + (d.amount || '') + '"></div>' +
        '<div class="field"><label>Nama / merchant</label><input id="dr-merchant" class="input" value="' + esc(d.merchant || '') + '"></div>' +
        '<div class="field"><label>Tanggal</label><input id="dr-date" class="input" type="date" value="' + esc(d.date || todayKey()) + '"></div>' +
        '<button class="btn btn-block" id="dr-save">Simpan sebagai transaksi</button>'
      );
      $('#dr-save').addEventListener('click', function () {
        d.amount = parseAmount($('#dr-amount').value);
        d.merchant = $('#dr-merchant').value.trim();
        d.date = $('#dr-date').value || d.date;
        if (!d.amount) { toast('Isi nominal dulu.'); return; }
        AlfaDB.addTx({
          amount: d.amount, type: d.type || 'out', cat: 'lainnya',
          wallet: d.wallet || 'tunai', note: d.merchant || 'Dari Gmail', date: d.date, source: d.source || 'gmail'
        }).then(function (saved) {
          return moveDraftReceipt(id, saved.id).then(function () { return AlfaDB.deleteDraft(id); });
        }).then(loadAll).then(function () {
          renderAll(); closeSheet(); toast('Draft disimpan.');
        });
      });
    });
  }

  /* ---------- pengaturan ---------- */
  function bindSettings() {
    $('#btn-export').addEventListener('click', exportCsv);
    var vat = $('#set-voice-auto');
    if (vat) {
      AlfaDB.kvGet('voice.auto').then(function (v) { vat.checked = (v === '1'); });
      vat.addEventListener('change', function () { AlfaDB.kvSet('voice.auto', vat.checked ? '1' : '0'); state.voiceAuto = vat.checked; });
    }
    $('#btn-import').addEventListener('click', function () { $('#import-file').click(); });
    $('#import-file').addEventListener('change', importCsv);
    $('#btn-add-wallet').addEventListener('click', function () { openWalletSheet(null); });
    $('#btn-add-cat').addEventListener('click', function () {
      var name = prompt('Nama kategori baru:');
      if (!name || !name.trim()) return;
      var icon = prompt('Ikon (emoji, misal 🧺):', '📦') || '📦';
      var type = confirm('Kategori ini untuk PEMASUKAN? (OK = pemasukan, Batal = pengeluaran)') ? 'in' : 'out';
      AlfaDB.saveCat({ name: name.trim(), icon: icon.trim(), type: type }).then(loadAll).then(function () { renderAll(); toast('Kategori ditambah.'); });
    });
    $('#btn-gmail-sync').addEventListener('click', runGmailSync);
    $('#btn-backup-drive').addEventListener('click', runDriveBackup);
    $('#btn-restore-drive').addEventListener('click', runDriveRestore);
    $('#btn-backup-file').addEventListener('click', function () {
      if (!window.DriveBackup) return;
      DriveBackup.downloadBackupFile().then(function (r) { toast('Cadangan diunduh (' + r.tx + ' transaksi).'); })
        .catch(function (e) { toast('Unduh gagal: ' + (e && e.message || e)); });
    });
    $('#btn-restore-file').addEventListener('click', function () { $('#restore-file').click(); });
    $('#restore-file').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f || !window.DriveBackup) return;
      if (!confirm('Pulihkan data dari file ini? Data di perangkat ini akan DIGANTI dengan isi cadangan.')) { e.target.value = ''; return; }
      DriveBackup.restoreFromFile(f).then(function (c) {
        return loadAll().then(function () { renderAll(); renderBackupStatus(); toast('Dipulihkan: ' + (c.tx || 0) + ' transaksi.'); });
      }).catch(function (err) { toast('Pulihkan gagal: ' + (err && err.message || err)); });
      e.target.value = '';
    });
    var bat = $('#set-backup-auto');
    if (bat) {
      AlfaDB.kvGet('drive.auto').then(function (v) { bat.checked = (v === '1'); });
      bat.addEventListener('change', function () { AlfaDB.kvSet('drive.auto', bat.checked ? '1' : '0'); });
    }
    $('#btn-reset').addEventListener('click', function () {
      if (!confirm('Hapus SEMUA data ' + appName() + ' di perangkat ini? Tindakan ini tidak bisa dibatalkan.')) return;
      AlfaDB.clearAll().then(loadAll).then(function () { renderAll(); toast('Semua data dihapus.'); });
    });
    $('#sheet-backdrop').addEventListener('click', closeSheet);
  }

  function renderSettings() {
    // dompet
    $('#wallet-list').innerHTML = state.wallets.map(function (w) {
      return '<div class="set-row"><div><div class="t">' + esc(w.name) + '</div><div class="d">' + esc(kindLabel(w.kind)) + '</div></div>' +
        '<div style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" data-edit-wallet="' + esc(w.id) + '">Ubah</button>' +
        '<button class="btn btn-ghost btn-sm" data-del-wallet="' + esc(w.id) + '">Hapus</button></div></div>';
    }).join('');
    $all('[data-edit-wallet]').forEach(function (b) {
      b.addEventListener('click', function () {
        var w = state.wallets.find(function (x) { return x.id === b.dataset.editWallet; });
        if (w) openWalletSheet(w);
      });
    });
    $all('[data-del-wallet]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm('Hapus dompet ini? Transaksi yang memakai dompet ini tetap tersimpan.')) return;
        AlfaDB.deleteWallet(b.dataset.delWallet).then(loadAll).then(function () { renderAll(); });
      });
    });
    // kategori
    var grouped = { out: [], in: [] };
    state.cats.forEach(function (c) { (grouped[c.type] || grouped.out).push(c); });
    function catRows(list) {
      return list.map(function (c) {
        return '<div class="set-row"><div><div class="t">' + esc(c.icon) + ' ' + esc(c.name) + '</div></div>' +
          '<div style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" data-ren-cat="' + esc(c.id) + '">Ganti nama</button>' +
          '<button class="btn btn-ghost btn-sm" data-del-cat="' + esc(c.id) + '">Hapus</button></div></div>';
      }).join('');
    }
    $('#cat-list-out').innerHTML = catRows(grouped.out);
    $('#cat-list-in').innerHTML = catRows(grouped.in);
    $all('[data-ren-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = state.cats.find(function (x) { return x.id === b.dataset.renCat; });
        if (!c) return;
        var name = prompt('Nama baru untuk kategori "' + c.name + '":', c.name);
        if (!name || !name.trim()) return;
        c.name = name.trim();
        AlfaDB.saveCat(c).then(loadAll).then(function () { renderAll(); });
      });
    });
    $all('[data-del-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm('Hapus kategori ini?')) return;
        AlfaDB.deleteCat(b.dataset.delCat).then(loadAll).then(function () { renderAll(); });
      });
    });
    renderGmailStatus();
    renderBackupStatus();
  }

  /* ---------- CSV ---------- */
  function exportCsv() {
    var from = $('#exp-from').value, to = $('#exp-to').value;
    var list = state.txs.filter(function (t) {
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      return true;
    }).sort(function (a, b) { return (a.date || '').localeCompare(b.date || ''); });
    var rows = [['tanggal', 'tipe', 'kategori', 'dompet', 'nominal', 'catatan']];
    list.forEach(function (t) {
      rows.push([t.date || '', t.type, catOf(t.cat).name, walletOf(t.wallet).name, t.amount, (t.note || '').replace(/"/g, '""')]);
    });
    var csv = rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = appSlug() + '-' + (from || 'semua') + '-' + (to || 'semua') + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    toast(list.length + ' transaksi diekspor ke CSV.');
  }

  function importCsv(e) {
    var f = e.target.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var lines = String(reader.result).split(/\r?\n/).filter(Boolean);
      var added = 0;
      var chain = Promise.resolve();
      lines.slice(1).forEach(function (line) {
        var cols = parseCsvLine(line);
        if (cols.length < 5) return;
        var date = cols[0], type = cols[1] === 'in' ? 'in' : 'out';
        var catName = (cols[2] || '').trim();
        var cat = state.cats.find(function (c) { return c.name.toLowerCase() === catName.toLowerCase() && c.type === type; });
        var walletName = (cols[3] || '').trim();
        var wallet = state.wallets.find(function (w) { return w.name.toLowerCase() === walletName.toLowerCase(); });
        var amount = parseAmount(cols[4]);
        if (!amount || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
        chain = chain.then(function () {
          return AlfaDB.addTx({
            amount: amount, type: type,
            cat: cat ? cat.id : (type === 'in' ? 'lain-masuk' : 'lainnya'),
            wallet: wallet ? wallet.id : 'tunai',
            note: (cols[5] || '').trim(), date: date, source: 'csv'
          }).then(function () { added++; });
        });
      });
      chain.then(loadAll).then(function () {
        renderAll();
        toast(added + ' transaksi diimpor dari CSV.');
        e.target.value = '';
      });
    };
    reader.readAsText(f);
  }
  function parseCsvLine(line) {
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inQ) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /* ---------- Gmail ---------- */
  function renderGmailStatus() {
    var box = $('#gmail-status');
    if (!box) return;
    if (!window.GmailSync || !GmailSync.configured()) {
      box.innerHTML = '<div class="card card-soft"><div style="font-weight:800">Gmail belum diatur</div>' +
        '<div class="muted small" style="margin:4px 0 10px">Untuk catat otomatis dari email pembayaran, isi Client ID dulu. Aplikasi tetap jalan penuh tanpa ini.</div>' +
        '<a href="../GOOGLE-SETUP.md" target="_blank" rel="noopener" style="font-weight:700">Buka panduan setup (GOOGLE-SETUP.md) →</a></div>';
      $('#btn-gmail-sync').disabled = true;
      $('#btn-gmail-sync').style.opacity = '.45';
      return;
    }
    $('#btn-gmail-sync').disabled = false;
    $('#btn-gmail-sync').style.opacity = '1';
    AlfaDB.kvGet('gmail.lastSync').then(function (last) {
      box.innerHTML = '<div class="card card-soft"><div style="font-weight:800">Gmail terhubung (mode setup)</div>' +
        '<div class="muted small" style="margin-top:4px">' +
        (last ? 'Sync terakhir: ' + new Date(last).toLocaleString('id-ID') : 'Belum pernah sync.') +
        '<br>Yang dibaca hanya email pembayaran. Token tidak pernah disimpan.</div></div>';
    });
  }

  function runGmailSync() {
    if (!window.GmailSync || !GmailSync.configured()) { toast('Client ID belum diisi. Lihat GOOGLE-SETUP.md.'); return; }
    var btn = $('#btn-gmail-sync');
    btn.disabled = true;
    btn.textContent = 'Menghubungkan…';
    $('#gmail-progress').textContent = 'Meminta izin Google…';
    GmailSync.sync(function (msg) { $('#gmail-progress').textContent = msg; }).then(function (res) {
      $('#gmail-progress').textContent = '';
      btn.disabled = false;
      btn.textContent = 'Sync Gmail';
      // Sync menulis langsung ke IndexedDB; muat ulang state dulu supaya
      // transaksi baru langsung tampil — renderAll() saja memakai state lama
      // di memori (bug: transaksi Gmail baru tidak muncul sampai reload).
      loadAll().then(function () {
        renderAll();
        if (!res.checked) { toast('Tidak ada email pembayaran baru.'); return; }
        toast('Dicek ' + res.checked + ' email: ' + res.added.length + ' tercatat, ' + res.drafts.length + ' masuk Draft.' + (res.skipped ? ' ' + res.skipped + ' bukan pembayaran, dilewati.' : ''));
        if (res.drafts.length) showView('tx'), switchTxTab('drafts');
      });
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = 'Sync Gmail';
      $('#gmail-progress').textContent = '';
      toast('Sync gagal: ' + (e && e.message || e));
    });
  }

  /* ---------- Backup Drive ---------- */
  function renderBackupStatus() {
    var box = $('#backup-status');
    if (!box) return;
    if (!window.DriveBackup || !DriveBackup.configured()) {
      box.innerHTML = '<div class="card card-soft"><div style="font-weight:800">Backup belum diatur</div>' +
        '<div class="muted small" style="margin-top:4px">Isi Client ID dulu (sama seperti Sync Gmail). Aplikasi tetap jalan penuh tanpa ini.</div></div>';
      return;
    }
    AlfaDB.kvGet('drive.lastBackup').then(function (last) {
      box.innerHTML = '<div class="card card-soft"><div style="font-weight:800">Backup Drive ' + (last ? 'aktif' : 'belum pernah') + '</div>' +
        '<div class="muted small" style="margin-top:4px">' +
        (last ? 'Terakhir: ' + new Date(last).toLocaleString('id-ID') : 'Belum pernah backup. Tekan "Backup ke Drive" sekali — setelah itu backup otomatis harian aktif.') +
        '<br>File: AlfaSaku-backup.json di Google Drive kamu.</div></div>';
    });
  }

  function runDriveBackup() {
    if (!window.DriveBackup || !DriveBackup.configured()) { toast('Client ID belum diisi. Lihat GOOGLE-SETUP.md.'); return; }
    var btn = $('#btn-backup-drive');
    btn.disabled = true;
    btn.textContent = 'Membackup…';
    DriveBackup.backupNow().then(function (r) {
      btn.disabled = false;
      btn.textContent = 'Backup ke Drive';
      var bat = $('#set-backup-auto'); if (bat) bat.checked = true;
      renderBackupStatus();
      toast('Backup tersimpan di Drive (' + r.tx + ' transaksi). Backup otomatis harian aktif.');
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = 'Backup ke Drive';
      toast('Backup gagal: ' + (e && e.message || e));
    });
  }

  function runDriveRestore() {
    if (!window.DriveBackup || !DriveBackup.configured()) { toast('Client ID belum diisi. Lihat GOOGLE-SETUP.md.'); return; }
    var btn = $('#btn-restore-drive');
    btn.disabled = true;
    btn.textContent = 'Memulihkan…';
    DriveBackup.fetchDriveBackup().then(function (obj) {
      var n = DriveBackup.countTx(obj);
      if (!confirm('Pulihkan dari cadangan Drive (' + n + ' transaksi)? Data di perangkat ini akan DIGANTI dengan isi cadangan.')) {
        btn.disabled = false;
        btn.textContent = 'Pulihkan dari Drive';
        return null;
      }
      return DriveBackup.restoreData(obj);
    }).then(function (c) {
      if (!c) return;
      return loadAll().then(function () {
        btn.disabled = false;
        btn.textContent = 'Pulihkan dari Drive';
        renderAll();
        renderBackupStatus();
        toast('Dipulihkan dari Drive: ' + (c.tx || 0) + ' transaksi.');
      });
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = 'Pulihkan dari Drive';
      toast('Pulihkan gagal: ' + (e && e.message || e));
    });
  }

  window.addEventListener('alfa-splits-synced', function () {
    loadAll().then(function () { renderAll(); }).catch(function () {});
  });

  // ekspos untuk QA otomatis
  window.AlfaApp = {
    state: state, loadAll: loadAll, renderAll: renderAll,
    fmtRp: fmtRp, parseAmount: parseAmount, autoChargeSubs: autoChargeSubs,
    splitShares: splitShares, openSplitSheet: openSplitSheet, openSplitDetail: openSplitDetail,
    refreshMarketPrices: refreshMarketPrices,
    parseVoiceSentence: parseVoiceSentence, parseIdWords: parseIdWords
  };
})();
