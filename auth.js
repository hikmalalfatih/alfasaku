/* AlfaSaku — portal login (UI + motion).
   Motion mengikuti referensi portal Oyenza yang dipelajari 8 Des 2026:
   spinner -> kartu swap instan, tanpa stagger/slide/fade/scale,
   hanya focus ring email yang fade ~130ms, error muncul instan,
   ganti mode instan, password berupa sheet akun terpisah.
   Backend Supabase: link email, kata sandi, profil, teman, request patungan. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var overlay = null;
  var mode = 'signin'; // signin | signup | password | password-signup
  var authRequired = false;
  var pendingAvatar = '';

  function closePortal() {
    authRequired = false;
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
      (authRequired ? '' : '<button type="button" class="auth-back" id="auth-close" aria-label="Kembali ke AlfaSaku">‹</button>') +
      '<h1>' + (signup ? 'Buat akun' : 'Masuk ke AlfaSaku') + '</h1>' +
      '<p class="auth-sub">' + (signup
        ? 'Buat akun buat request patungan<br>ke teman beneran.'
        : 'Patungan, gajian, tagihan. Semua tercatat di sini.') + '</p>' +
      '<form id="auth-form" novalidate>' +
      (signup ? '<label class="auth-label" for="auth-avatar">Foto profil (opsional)</label><div class="auth-avatar-row"><img id="auth-avatar-preview" class="auth-avatar-preview" alt=""><input id="auth-avatar" class="auth-input" type="file" accept="image/*"></div>' : '') +
      '<label class="auth-label" for="auth-email">Email</label>' +
      '<input id="auth-email" class="auth-input" type="email" placeholder="nama@gmail.com" autocomplete="email" required>' +
      '<button type="submit" class="auth-primary">Kirim link masuk</button>' +
      (signup ? '' : '<button type="button" class="auth-secondary" id="auth-password-mode">Masuk dengan kata sandi</button>') +
      '</form>' +
      '<p class="auth-switch">' + (signup
        ? 'Sudah punya akun? <button type="button" id="auth-to-signin">Masuk</button>'
        : 'Belum punya akun? <button type="button" id="auth-to-signup">Buat akun</button>') + '</p>' +
      '<p class="auth-error" id="auth-error" hidden></p>' +
      '<p class="auth-terms">Dengan masuk, kamu menyetujui <a href="../terms.html" target="_blank" rel="noopener">Ketentuan Layanan</a> dan <a href="../privacy.html" target="_blank" rel="noopener">Kebijakan Privasi</a></p>' +
      '</section>';
  }

  function passwordSheetHtml() {
    var signup = mode === 'password-signup';
    return '<section class="auth-account-sheet" aria-label="Akun">' +
      (authRequired ? '' : '<button type="button" class="auth-back auth-sheet-close" id="auth-close" aria-label="Tutup">‹</button>') +
      '<h1>Akun</h1>' +
      '<div class="auth-seg" role="tablist">' +
      '<button type="button" id="auth-seg-signin" class="' + (!signup ? 'on' : '') + '">Masuk</button>' +
      '<button type="button" id="auth-seg-signup" class="' + (signup ? 'on' : '') + '">Buat akun</button>' +
      '</div>' +
      '<form id="auth-password-form" novalidate>' +
      (signup ? '<label class="auth-label" for="auth-username">Username</label><input id="auth-username" class="auth-input" type="text" placeholder="maley" autocomplete="username">' : '') +
      (signup ? '<label class="auth-label" for="auth-avatar">Foto profil (opsional)</label><div class="auth-avatar-row"><img id="auth-avatar-preview" class="auth-avatar-preview" alt=""><input id="auth-avatar" class="auth-input" type="file" accept="image/*"></div>' : '') +
      '<label class="auth-label" for="auth-email">Email</label>' +
      '<input id="auth-email" class="auth-input" type="email" placeholder="nama@gmail.com" autocomplete="email">' +
      '<label class="auth-label" for="auth-pass">Kata sandi</label>' +
      '<input id="auth-pass" class="auth-input" type="password" placeholder="Kata sandi" autocomplete="' + (signup ? 'new-password' : 'current-password') + '">' +
      (signup ? '<p class="auth-hint">Minimal 6 karakter, harus ada huruf dan angka/karakter spesial.</p>' : '') +
      (signup
        ? '<label class="auth-label" for="auth-pass-confirm">Ulangi kata sandi</label>' +
          '<input id="auth-pass-confirm" class="auth-input" type="password" placeholder="Ulangi kata sandi" autocomplete="new-password">'
        : '<p class="auth-forgot"><a href="#" id="auth-forgot">Lupa kata sandi?</a></p>') +
      '<button type="submit" class="auth-primary" id="auth-password-submit" disabled>' + (signup ? 'Buat akun' : 'Masuk') + '</button>' +
      '</form>' +
      '<p class="auth-error" id="auth-error" hidden></p>' +
      '<p class="auth-terms">Dengan masuk, kamu menyetujui <a href="../terms.html" target="_blank" rel="noopener">Ketentuan Layanan</a> dan <a href="../privacy.html" target="_blank" rel="noopener">Kebijakan Privasi</a></p>' +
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


  var clientPromise = null;
  var pendingEmail = '';
  var currentUser = null;
  var currentProfile = null;

  function config() { return window.ALFA_CONFIG || {}; }
  function backendConfigured() {
    return !!(config().SUPABASE_URL && config().SUPABASE_ANON_KEY);
  }
  function getClient() {
    if (window.__ALFA_SUPABASE_CLIENT__) return Promise.resolve(window.__ALFA_SUPABASE_CLIENT__);
    if (!backendConfigured()) return Promise.reject(new Error('Backend login belum tersambung. Isi Supabase URL dan publishable key di config.'));
    if (!clientPromise) {
      clientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm').then(function (mod) {
        return mod.createClient(config().SUPABASE_URL, config().SUPABASE_ANON_KEY);
      });
    }
    return clientPromise;
  }
  function rupiah(n) {
    return 'Rp ' + Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function readAvatarFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { resolve(''); return; }
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var size = 256;
        var canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        var ctx = canvas.getContext('2d');
        var scale = Math.max(size / img.width, size / img.height);
        var w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = url;
    });
  }
  function ensureProfile(client, user) {
    return client.from('profiles').select('*').eq('id', user.id).maybeSingle().then(function (res) {
      if (res.error) throw res.error;
      if (res.data) { currentProfile = res.data; var metaName = user.user_metadata && user.user_metadata.username;
        var metaAvatar = user.user_metadata && user.user_metadata.avatar_url; if ((!res.data.username && metaName) || (!res.data.avatar_url && metaAvatar)) { return client.from('profiles').update({ username: res.data.username || metaName, display_name: res.data.display_name || metaName, avatar_url: res.data.avatar_url || metaAvatar, updated_at: new Date().toISOString() }).eq('id', user.id).select('*').single().then(function (upd) { if (!upd.error) currentProfile = upd.data; return currentProfile; }); } return res.data; }
      var metaUsername = user.user_metadata && user.user_metadata.username;
      var fallbackName = metaUsername || (user.email || 'Pengguna').split('@')[0];
      return client.from('profiles').insert({ id: user.id, username: metaUsername || null, display_name: fallbackName, avatar_url: (user.user_metadata && user.user_metadata.avatar_url) || null }).select('*').single().then(function (ins) {
        if (ins.error) throw ins.error;
        currentProfile = ins.data;
        return ins.data;
      });
    });
  }
  function refreshSession() {
    if (!backendConfigured() && !window.__ALFA_SUPABASE_CLIENT__) {
      currentUser = null; currentProfile = null;
      return Promise.resolve(null);
    }
    return getClient().then(function (client) {
      return client.auth.getSession().then(function (res) {
        if (res.error) throw res.error;
        currentUser = res.data && res.data.session ? res.data.session.user : null;
        if (!currentUser) { currentProfile = null; return null; }
        return ensureProfile(client, currentUser).then(function () { return currentUser; });
      });
    });
  }
  function afterLogin() {
    return refreshSession().then(function () {
      closePortal();
      return renderAccountPanel();
    });
  }
  function codeCardHtml() {
    return '<section class="auth-card" aria-label="Link masuk terkirim">' +
      '<button type="button" class="auth-back" id="auth-close" aria-label="Kembali ke AlfaSaku">‹</button>' +
      '<h1>Cek email kamu</h1>' +
      '<p class="auth-sub">Link masuk dikirim ke ' + esc(pendingEmail) + '. Buka link itu buat masuk ke AlfaSaku.</p>' +
      '<button type="button" class="auth-secondary" id="auth-resend-code">Kirim ulang link</button>' +
      '<p class="auth-error" id="auth-error" hidden></p>' +
      '</section>';
  }
  function bindCodeCard() {
    var close = overlay.querySelector('#auth-close');
    if (close) close.addEventListener('click', closePortal);
    overlay.querySelector('#auth-resend-code').addEventListener('click', function () {
      sendEmailCode(pendingEmail, mode === 'signup').then(function () {
        setError('Link baru dikirim.');
      }).catch(function (err) { setError(err && err.message || 'Gagal kirim ulang link.'); });
    });
  }
  function renderCodeCard() {
    overlay.classList.remove('auth-password-open');
    overlay.querySelector('#auth-center').innerHTML = codeCardHtml();
    bindCodeCard();
  }
  function sendEmailCode(email, signup) {
    return getClient().then(function (client) {
      return client.auth.signInWithOtp({
        email: email,
        options: {
          shouldCreateUser: !!signup,
          emailRedirectTo: window.location.origin + '/app/'
        }
      });
    }).then(function (res) {
      if (res.error) throw res.error;
      pendingEmail = email;
      return res;
    });
  }
  function syncFriendsToDirectory(friends) {
    if (!window.AlfaDB) return Promise.resolve(0);
    return AlfaDB.kvGet('split-friends-v1').then(function (existing) {
      var list = Array.isArray(existing) ? existing.slice() : [];
      friends.forEach(function (p) {
        var name = p.display_name || p.username || 'Teman';
        var i = list.findIndex(function (f) { return f.userId === p.id; });
        var saved = {
          id: i >= 0 ? list[i].id : 'fr_' + p.id.slice(0, 8),
          userId: p.id,
          name: name,
          photo: p.avatar_url || (i >= 0 ? list[i].photo : null)
        };
        if (i >= 0) list[i] = saved; else list.push(saved);
      });
      return AlfaDB.kvSet('split-friends-v1', list.slice(0, 100)).then(function () { return friends.length; });
    });
  }
  function loadAccountData(client) {
    var uid = currentUser.id;
    return Promise.all([
      client.from('friendships')
        .select('*, requester:profiles!friendships_requester_id_fkey(id,username,display_name,avatar_url), addressee:profiles!friendships_addressee_id_fkey(id,username,display_name,avatar_url)')
        .or('requester_id.eq.' + uid + ',addressee_id.eq.' + uid),
      client.from('split_participants')
        .select('*, splits(id,title,total,creator_id,created_at)')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
    ]).then(function (results) {
      if (results[0].error) throw results[0].error;
      if (results[1].error) throw results[1].error;
      return { friendships: results[0].data || [], inbox: results[1].data || [] };
    });
  }
  function profileName(p) { return p ? (p.display_name || p.username || 'Teman') : 'Teman'; }
  function renderAccountPanel() {
    var panel = document.getElementById('account-panel');
    var loginBtn = document.getElementById('btn-open-login');
    if (!panel) return Promise.resolve();
    if (!backendConfigured() && !window.__ALFA_SUPABASE_CLIENT__) {
      panel.innerHTML = '<p class="small muted" style="margin:0 0 12px">Backend belum tersambung. Isi Supabase URL dan publishable key setelah setup.</p>';
      if (loginBtn) loginBtn.hidden = false;
      return Promise.resolve();
    }
    panel.innerHTML = '<p class="small muted" style="margin:0 0 12px">Memuat akun…</p>';
    return refreshSession().then(function () {
      if (!currentUser) {
        panel.innerHTML = '<p class="small muted" style="margin:0 0 12px">Belum masuk.</p>';
        if (loginBtn) loginBtn.hidden = false;
        return null;
      }
      if (loginBtn) loginBtn.remove();
      return getClient().then(function (client) {
        return loadAccountData(client).then(function (data) {
          var uid = currentUser.id;
          var incoming = data.friendships.filter(function (f) { return f.status === 'pending' && f.addressee_id === uid; });
          var accepted = data.friendships.filter(function (f) { return f.status === 'accepted'; });
          var friends = accepted.map(function (f) { return f.requester_id === uid ? f.addressee : f.requester; }).filter(Boolean);
          syncFriendsToDirectory(friends).catch(function () {});
          panel.innerHTML =
            '<div class="small" style="margin-bottom:12px">Masuk sebagai <strong>' + esc(currentUser.email || '') + '</strong></div>' +
            '<div class="field"><label>Foto profil</label><div class="auth-avatar-row"><img id="account-avatar-preview" class="auth-avatar-preview" alt="" src="' + esc(currentProfile && currentProfile.avatar_url || '') + '"><input id="account-avatar" class="input" type="file" accept="image/*"></div></div>' +
            '<div class="field"><label>Username</label><input id="account-username" class="input" placeholder="maley" value="' + esc(currentProfile && currentProfile.username || '') + '"></div>' +
            '<div class="field"><label>Nama tampil</label><input id="account-display" class="input" placeholder="maley" value="' + esc(currentProfile && currentProfile.display_name || '') + '"></div>' +
            '<button class="btn btn-ghost btn-block" id="account-save-profile" type="button">Simpan profil</button>' +
            '<div class="field" style="margin-top:16px"><label>Cari teman</label><div style="display:flex;gap:8px"><input id="account-search" class="input" placeholder="username/email teman"><button class="btn" id="account-search-btn" type="button">Cari</button></div></div>' +
            '<div id="account-search-results"></div>' +
            (incoming.length ? '<h3>Permintaan teman</h3>' + incoming.map(function (f) {
              return '<div class="row" style="margin:8px 0"><span>' + esc(profileName(f.requester)) + ' (@' + esc(f.requester && f.requester.username || '-') + ')</span><button class="btn btn-sm" data-accept-friend="' + esc(f.id) + '" type="button">Terima</button></div>';
            }).join('') : '') +
            '<h3>Teman akun</h3>' +
            (friends.length ? friends.map(function (p) {
              return '<div class="row" style="margin:8px 0;justify-content:flex-start"><img class="auth-avatar-preview" style="width:40px;height:40px" alt="" src="' + esc(p.avatar_url || '') + '"><span>' + esc(profileName(p)) + ' (@' + esc(p.username || '-') + ')</span></div>';
            }).join('') + '<button class="btn btn-ghost btn-block" id="account-sync-friends" type="button">Sinkronkan ke daftar patungan</button>'
              : '<p class="small muted">Belum ada teman akun.</p>') +
            '<h3>Request patungan masuk</h3>' +
            (data.inbox.length ? data.inbox.map(function (item) {
              var s = item.splits || {};
              return '<div class="row" style="margin:8px 0;align-items:flex-start"><span><strong>' + esc(s.title || 'Patungan') + '</strong><br><span class="small muted">' + esc(rupiah(item.share)) + ' · ' + esc(item.status) + '</span></span>' +
                (item.status === 'pending' ? '<button class="btn btn-sm" data-pay-split="' + esc(item.split_id) + '" type="button">Tandai dibayar</button>' : '') + '</div>';
            }).join('') : '<p class="small muted">Belum ada request masuk.</p>') +
            '<p class="small muted" id="account-status" style="min-height:18px"></p>' +
            '<button class="btn btn-ghost btn-block" id="account-logout" type="button">Keluar</button>';
          bindAccountPanel(client, friends);
          return null;
        });
      });
    }).catch(function (err) {
      panel.innerHTML = '<p class="small" style="color:#d70015;margin:0 0 12px">' + esc(err && err.message || err) + '</p>';
      if (loginBtn) loginBtn.hidden = false;
    });
  }
  function bindAccountPanel(client, friends) {
    function status(msg) {
      var el = document.getElementById('account-status');
      if (el) el.textContent = msg || '';
    }
    var save = document.getElementById('account-save-profile');
    if (save) save.addEventListener('click', function () {
      var username = document.getElementById('account-username').value.trim().toLowerCase();
      var display = document.getElementById('account-display').value.trim();
      if (username && !/^[a-z0-9_]{3,24}$/.test(username)) { status('Username 3-24 karakter: huruf kecil, angka, underscore.'); return; }
      readAvatarFile((document.getElementById('account-avatar') || {}).files && document.getElementById('account-avatar').files[0]).then(function (avatar) { return client.from('profiles').update({ username: username || null, display_name: display || null, avatar_url: avatar || (currentProfile && currentProfile.avatar_url) || null, updated_at: new Date().toISOString() }).eq('id', currentUser.id); }).select('*').single().then(function (res) {
          if (res.error) throw res.error;
          currentProfile = res.data;
          status('Profil tersimpan.');
        }).catch(function (err) { status(err && err.message || 'Gagal simpan profil.'); });
    });
    var searchBtn = document.getElementById('account-search-btn');
    if (searchBtn) searchBtn.addEventListener('click', function () {
      var q = document.getElementById('account-search').value.trim().toLowerCase().replace(/^@/, '');
      var box = document.getElementById('account-search-results');
      if (!q) { status('Isi username teman.'); return; }
      client.rpc('search_profiles', { query: q })
        .then(function (res) {
          if (res.error) throw res.error;
          box.innerHTML = (res.data || []).length ? res.data.map(function (p) {
            return '<div class="row" style="margin:8px 0"><span style="display:flex;align-items:center;gap:10px"><img class="auth-avatar-preview" style="width:40px;height:40px" alt="" src="' + esc(p.avatar_url || '') + '">' + esc(profileName(p)) + ' (@' + esc(p.username || '-') + ')</span><button class="btn btn-sm" data-add-friend="' + esc(p.id) + '" type="button">Tambah</button></div>';
          }).join('') : '<p class="small" style="color:#d70015;font-weight:650">Username/email tidak tersedia.</p>';
          Array.prototype.forEach.call(box.querySelectorAll('[data-add-friend]'), function (btn) {
            btn.addEventListener('click', function () {
              client.from('friendships').insert({ requester_id: currentUser.id, addressee_id: btn.dataset.addFriend })
                .then(function (ins) {
                  if (ins.error) throw ins.error;
                  status('Permintaan teman terkirim.');
                  btn.disabled = true;
                }).catch(function (err) { status(err && err.message || 'Gagal tambah teman.'); });
            });
          });
        }).catch(function (err) { status(err && err.message || 'Pencarian gagal.'); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-accept-friend]'), function (btn) {
      btn.addEventListener('click', function () {
        client.from('friendships').update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', btn.dataset.acceptFriend).then(function (res) {
            if (res.error) throw res.error;
            return renderAccountPanel();
          }).catch(function (err) { status(err && err.message || 'Gagal terima teman.'); });
      });
    });
    var sync = document.getElementById('account-sync-friends');
    if (sync) sync.addEventListener('click', function () {
      syncFriendsToDirectory(friends).then(function (count) {
        status(count + ' teman akun masuk daftar patungan. Buka patungan lagi.');
      }).catch(function (err) { status(err && err.message || 'Sinkron gagal.'); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-pay-split]'), function (btn) {
      btn.addEventListener('click', function () {
        client.from('split_participants')
          .update({ status: 'paid', paid_at: new Date().toISOString() })
          .eq('split_id', btn.dataset.paySplit).eq('user_id', currentUser.id)
          .then(function (res) {
            if (res.error) throw res.error;
            return renderAccountPanel();
          }).catch(function (err) { status(err && err.message || 'Gagal tandai dibayar.'); });
      });
    });
    var logout = document.getElementById('account-logout');
    if (logout) logout.addEventListener('click', function () {
      client.auth.signOut().then(function () {
        currentUser = null; currentProfile = null;
        openPortal(true);
        return renderAccountPanel();
      });
    });
  }
  function sendSplitRequest(split) {
    var people = (split.people || []).filter(function (p) { return !p.self && p.userId; });
    if (!people.length) return Promise.reject(new Error('Tidak ada teman akun di patungan ini.'));
    return getClient().then(function (client) {
      return refreshSession().then(function () {
        if (!currentUser) throw new Error('Masuk dulu buat request ke teman akun.');
        return client.from('splits').insert({
          creator_id: currentUser.id,
          title: split.title || 'Patungan',
          total: split.total
        }).select('*').single().then(function (res) {
          if (res.error) throw res.error;
          var rows = people.map(function (p) {
            return { split_id: res.data.id, user_id: p.userId, name: p.name, share: p.share };
          });
          return client.from('split_participants').insert(rows).then(function (ins) {
            if (ins.error) throw ins.error;
            return { splitId: res.data.id, count: rows.length };
          });
        });
      });
    });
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
    var form = overlay.querySelector('#auth-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = overlay.querySelector('#auth-email').value.trim();
      if (!validEmail(email)) { setError('Isi alamat email yang valid.'); return; }
      sendEmailCode(email, mode === 'signup').then(renderCodeCard)
        .catch(function (err) { setError(err && err.message || 'Gagal kirim link.'); });
    });
    var segIn = overlay.querySelector('#auth-seg-signin');
    if (segIn) segIn.addEventListener('click', function () { mode = 'password'; renderCard(); });
    var segUp = overlay.querySelector('#auth-seg-signup');
    if (segUp) segUp.addEventListener('click', function () { mode = 'password-signup'; renderCard(); });
    var forgot = overlay.querySelector('#auth-forgot');
    if (forgot) forgot.addEventListener('click', function (e) {
      e.preventDefault();
      var email = overlay.querySelector('#auth-email').value.trim();
      if (!validEmail(email)) { setError('Isi email dulu buat reset kata sandi.'); return; }
      getClient().then(function (client) {
        return client.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/app/' });
      }).then(function (res) {
        if (res.error) throw res.error;
        setError('Link reset kata sandi dikirim ke email.');
      }).catch(function (err) { setError(err && err.message || 'Gagal kirim reset.'); });
    });
    var passForm = overlay.querySelector('#auth-password-form');
    if (passForm) {
      var usernameEl = overlay.querySelector('#auth-username');
      var emailEl = overlay.querySelector('#auth-email');
      var passEl = overlay.querySelector('#auth-pass');
      var confirmEl = overlay.querySelector('#auth-pass-confirm');
      var submit = overlay.querySelector('#auth-password-submit');
      function passwordsMatch() { return !confirmEl || passEl.value === confirmEl.value; }
      function sync() {
        submit.disabled = !((!usernameEl || /^[a-z0-9_]{3,24}$/.test(usernameEl.value.trim().toLowerCase())) && validEmail(emailEl.value) && (!confirmEl ? passEl.value.length >= 6 : /^(?=.*[A-Za-z])(?=.*[0-9\W_]).{6,}$/.test(passEl.value)) && passwordsMatch());
        if (confirmEl && confirmEl.value && !passwordsMatch()) setError('Kata sandi tidak sama. Cek lagi.');
        else if (confirmEl) setError('');
      }
      var avatarEl = overlay.querySelector('#auth-avatar');
      if (avatarEl) avatarEl.addEventListener('change', function () {
        readAvatarFile(avatarEl.files && avatarEl.files[0]).then(function (avatar) {
          pendingAvatar = avatar;
          var preview = overlay.querySelector('#auth-avatar-preview');
          if (preview) preview.src = avatar;
        }).catch(function () { setError('Foto profil gagal dibaca.'); });
      });
      if (usernameEl) {
        var usernameTimer = null;
        usernameEl.addEventListener('input', function () {
          sync();
          window.clearTimeout(usernameTimer);
          var candidate = usernameEl.value.trim().toLowerCase();
          if (!/^[a-z0-9_]{3,24}$/.test(candidate)) return;
          usernameTimer = window.setTimeout(function () {
            getClient().then(function (client) {
              return client.rpc('username_available', { candidate: candidate });
            }).then(function (res) {
              if (usernameEl.value.trim().toLowerCase() !== candidate) return;
              if (!res.error && res.data === false) setError('Username sudah dipakai. Coba yang lain.');
              else if (!res.error && res.data === true) setError('');
            }).catch(function () {});
          }, 450);
        });
      }
      emailEl.addEventListener('input', sync);
      passEl.addEventListener('input', sync);
      if (confirmEl) confirmEl.addEventListener('input', sync);
      sync();
      passForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (confirmEl && !passwordsMatch()) { setError('Kata sandi tidak sama. Cek lagi.'); return; }
        if (submit.disabled) return;
        var signup = !!confirmEl;
        getClient().then(function (client) {
          if (!signup) return client.auth.signInWithPassword({ email: emailEl.value.trim(), password: passEl.value });
          return client.rpc('username_available', { candidate: usernameEl.value.trim().toLowerCase() }).then(function (check) {
            if (check.error) throw check.error;
            if (check.data === false) throw new Error('Username sudah dipakai. Coba yang lain.');
            return client.auth.signUp({ email: emailEl.value.trim(), password: passEl.value, options: { data: { username: usernameEl.value.trim().toLowerCase(), display_name: usernameEl.value.trim().toLowerCase(), avatar_url: pendingAvatar || null } } })
            });
        }).then(function (res) {
          if (res.error) throw res.error;
          if (signup && !(res.data && res.data.session)) {
            setError('Akun mungkin sudah ada. Pindah ke Masuk, atau pakai Lupa kata sandi.');
            return null;
          }
          return afterLogin();
        }).catch(function (err) { setError(err && /invalid login credentials/i.test(err.message || '') ? 'Email atau kata sandi salah. Kalau akun sudah pernah dibuat, pakai Lupa kata sandi.' : (err && err.message || 'Login gagal.')); });
      });
    }
    var firstField = overlay.querySelector('#auth-username') || overlay.querySelector('#auth-email');
    if (firstField) firstField.focus();
  }

  function welcomeHtml() {
    var cards = [['Split Bill','◐','#ff5c8a','#ff9f43'],['Patungan','◑','#2f80ed','#56ccf2'],['Profil teman','◎','#a855f7','#ec4899'],['Request','↗','#22c55e','#84cc16'],['Catat uang','Rp','#f59e0b','#ef4444'],['Budget','▦','#06b6d4','#3b82f6'],['Kekayaan','◆','#eab308','#f97316'],['Langganan','↻','#8b5cf6','#06b6d4']];
    return '<section class="auth-welcome"><img class="auth-welcome-logo" src="../icons/icon-192.png" alt="AlfaSaku"><h1>Uang rapi,<br>patungan gampang.</h1><p>Catat pengeluaran, hubungkan profil teman, lalu bagi tagihan tanpa hitung manual.</p><div class="auth-welcome-stage"><div class="auth-welcome-ring">' + cards.map(function (c, i) { return '<div class="auth-welcome-card" style="--i:' + i + ';background:linear-gradient(145deg,' + c[2] + ',' + c[3] + ')"><span class="auth-welcome-icon">' + c[1] + '</span><span>' + c[0] + '</span></div>'; }).join('') + '</div></div><button class="auth-welcome-cta" id="auth-welcome-start" type="button">Mulai</button><button class="auth-welcome-signin" id="auth-welcome-signin" type="button">Sudah punya akun? <strong>Masuk</strong></button><p class="auth-terms">Dengan masuk, kamu menyetujui <a href="../terms.html" target="_blank" rel="noopener">Ketentuan Layanan</a> dan <a href="../privacy.html" target="_blank" rel="noopener">Kebijakan Privasi</a></p></section>';
  }
  function renderWelcome() {
    if (!overlay) return;
    overlay.classList.add('auth-welcome-open');
    overlay.querySelector('#auth-center').innerHTML = welcomeHtml();
    document.title = 'Selamat datang · AlfaSaku';
    overlay.querySelector('#auth-welcome-start').addEventListener('click', function () { overlay.classList.remove('auth-welcome-open'); mode = 'password-signup'; renderCard(); });
    overlay.querySelector('#auth-welcome-signin').addEventListener('click', function () { overlay.classList.remove('auth-welcome-open'); mode = 'password'; renderCard(); });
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


  function resetCardHtml() {
    return '<section class="auth-card" aria-label="Buat kata sandi baru">' +
      '<h1>Kata sandi baru</h1>' +
      '<p class="auth-sub">Buat kata sandi baru buat akun AlfaSaku kamu.</p>' +
      '<form id="auth-reset-form" novalidate>' +
      '<label class="auth-label" for="auth-new-pass">Kata sandi baru</label>' +
      '<input id="auth-new-pass" class="auth-input" type="password" placeholder="Kata sandi baru" autocomplete="new-password">' +
      '<p class="auth-hint">Minimal 6 karakter, harus ada huruf dan angka/karakter spesial.</p>' +
      '<label class="auth-label" for="auth-new-pass-confirm">Ulangi kata sandi</label>' +
      '<input id="auth-new-pass-confirm" class="auth-input" type="password" placeholder="Ulangi kata sandi" autocomplete="new-password">' +
      '<button type="submit" class="auth-primary" id="auth-reset-submit" disabled>Simpan kata sandi</button>' +
      '</form><p class="auth-error" id="auth-error" hidden></p></section>';
  }
  function openResetPortal() {
    closePortal();
    mode = 'reset';
    overlay = document.createElement('div');
    overlay.className = 'auth-overlay';
    overlay.innerHTML = portalHtml();
    document.body.appendChild(overlay);
    document.body.classList.add('auth-open');
    window.setTimeout(function () {
      if (!overlay) return;
      overlay.querySelector('#auth-center').innerHTML = resetCardHtml();
      var pass = overlay.querySelector('#auth-new-pass');
      var confirm = overlay.querySelector('#auth-new-pass-confirm');
      var submit = overlay.querySelector('#auth-reset-submit');
      function syncReset() {
        submit.disabled = !(/^(?=.*[A-Za-z])(?=.*[0-9\W_]).{6,}$/.test(pass.value) && pass.value === confirm.value);
        setError(confirm.value && pass.value !== confirm.value ? 'Kata sandi tidak sama. Cek lagi.' : '');
      }
      pass.addEventListener('input', syncReset);
      confirm.addEventListener('input', syncReset);
      overlay.querySelector('#auth-reset-form').addEventListener('submit', function (e) {
        e.preventDefault();
        if (submit.disabled) return;
        getClient().then(function (client) {
          return client.auth.updateUser({ password: pass.value });
        }).then(function (res) {
          if (res.error) throw res.error;
          history.replaceState(null, '', window.location.pathname);
          return afterLogin();
        }).catch(function (err) { setError(err && err.message || 'Gagal simpan kata sandi.'); });
      });
      pass.focus();
    }, 450);
  }

  function openPortal(required) {
    closePortal();
    authRequired = !!required;
    mode = 'welcome';
    overlay = document.createElement('div');
    overlay.className = 'auth-overlay';
    overlay.innerHTML = portalHtml();
    document.body.appendChild(overlay);
    document.body.classList.add('auth-open');
    window.setTimeout(renderWelcome, 450);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('btn-open-login');
    if (btn) btn.addEventListener('click', openPortal);
    renderAccountPanel();
    if (backendConfigured()) {
      getClient().then(function (client) {
        client.auth.onAuthStateChange(function (event) {
          if (event === 'PASSWORD_RECOVERY') openResetPortal();
        });
        if (/type=recovery/.test(window.location.hash) || /type=recovery/.test(window.location.search)) {
          window.setTimeout(openResetPortal, 700);
        } else {
          client.auth.getSession().then(function (res) {
            if (!(res.data && res.data.session)) openPortal(true);
          }).catch(function () { openPortal(true); });
        }
      }).catch(function () {});
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay && !authRequired) closePortal();
    });
  });

  window.AlfaAuth = { open: openPortal, close: closePortal, sendSplitRequest: sendSplitRequest, renderAccountPanel: renderAccountPanel };
})();
