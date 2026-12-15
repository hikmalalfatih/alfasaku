/* AlfaSaku — chat antar pengguna (hanya antar teman yang sudah diterima).
   Pesan tersimpan di server (tabel public.messages) supaya nyambung antar
   perangkat. Realtime Supabase bila tersedia, fallback polling ringan.
   Bila tabel chat belum dibuat di server, hanya layar chat yang memberi
   tahu — dashboard, patungan, dan portal login tidak ikut rusak. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function nameOf(p) { return p ? (p.display_name || p.username || 'Teman') : 'Teman'; }
  function initialOf(p) { return nameOf(p).trim().charAt(0).toUpperCase() || '?'; }
  function avatarHtml(p, size) {
    var s = size || 44;
    if (p && p.avatar_url) {
      return '<img class="chat-avatar" style="width:' + s + 'px;height:' + s + 'px" alt="" src="' + esc(p.avatar_url) + '">';
    }
    return '<span class="chat-avatar chat-avatar-fallback" style="width:' + s + 'px;height:' + s + 'px;font-size:' + Math.round(s * 0.42) + 'px">' + esc(initialOf(p)) + '</span>';
  }
  function timeLabel(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    var hh = ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2);
    if (sameDay) return hh;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return d.getDate() + ' ' + months[d.getMonth()] + ' ' + hh;
  }
  function tableMissing(err) {
    var m = String((err && (err.message || err.code)) || err || '').toLowerCase();
    return m.indexOf('messages') > -1 && (
      m.indexOf('does not exist') > -1 || m.indexOf('schema cache') > -1 ||
      m.indexOf('42p01') > -1 || m.indexOf('pgrst205') > -1 || m.indexOf('could not find') > -1);
  }

  var me = null;            // id pengguna yang masuk
  var friends = [];         // profil teman accepted
  var friendById = {};
  var peer = null;          // profil teman yang sedang diajak chat
  var channel = null;
  var pollTimer = null;
  var chatReady = null;     // true/false: tabel messages ada di server
  var sending = false;

  function client() {
    if (window.AlfaAuth && window.AlfaAuth.getClient) return window.AlfaAuth.getClient();
    return Promise.reject(new Error('Backend belum tersambung.'));
  }

  function loadMeAndFriends(c) {
    return c.auth.getSession().then(function (res) {
      var user = res.data && res.data.session ? res.data.session.user : null;
      me = user ? user.id : null;
      if (!me) { friends = []; friendById = {}; return null; }
      return c.from('friendships')
        .select('*, requester:profiles!friendships_requester_id_fkey(id,username,display_name,avatar_url), addressee:profiles!friendships_addressee_id_fkey(id,username,display_name,avatar_url)')
        .eq('status', 'accepted')
        .or('requester_id.eq.' + me + ',addressee_id.eq.' + me)
        .then(function (r) {
          if (r.error) throw r.error;
          friends = (r.data || []).map(function (f) {
            return f.requester_id === me ? f.addressee : f.requester;
          }).filter(Boolean);
          friendById = {};
          friends.forEach(function (p) { friendById[p.id] = p; });
          return me;
        });
    });
  }

  function setBadge(count) {
    var b = document.getElementById('chat-badge');
    if (!b) return;
    if (count > 0) { b.hidden = false; b.textContent = count > 99 ? '99+' : String(count); }
    else { b.hidden = true; b.textContent = ''; }
  }

  function refreshBadge() {
    return client().then(function (c) {
      return loadMeAndFriends(c).then(function () {
        if (!me) { setBadge(0); return 0; }
        return c.from('messages').select('id', { count: 'exact', head: true })
          .eq('recipient_id', me).is('read_at', null)
          .then(function (r) {
            if (r.error) {
              if (tableMissing(r.error)) { chatReady = false; setBadge(0); return 0; }
              throw r.error;
            }
            chatReady = true;
            setBadge(r.count || 0);
            return r.count || 0;
          });
      });
    }).catch(function () { return 0; });
  }

  function subscribe() {
    if (channel || !me) return;
    client().then(function (c) {
      if (channel || !c.channel) return;
      try {
        channel = c.channel('alfa-chat-' + me)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, function () {
            refreshBadge();
            if (isChatViewOpen()) {
              if (peer) loadThread(false);
              else renderList(false);
            }
          })
          .subscribe();
      } catch (e) { channel = null; }
    }).catch(function () {});
  }

  function isChatViewOpen() {
    var v = document.getElementById('view-chat');
    return !!(v && v.classList.contains('on'));
  }

  function notReadyHtml() {
    return '<div class="card chat-empty"><div style="font-weight:800;font-size:17px">Chat belum aktif di server</div>' +
      '<p class="small muted" style="margin:8px 0 0;line-height:1.55">Fitur chat sudah ada di aplikasi, tinggal tabel pesannya dibuat sekali di Supabase ' +
      '(file <strong>supabase/chat.sql</strong> di repo). Setelah itu chat langsung bisa dipakai. Fitur lain tetap jalan seperti biasa.</p></div>';
  }

  function renderList(showLoading) {
    var box = document.getElementById('chat-list');
    var thread = document.getElementById('chat-thread');
    if (!box) return Promise.resolve();
    peer = null;
    if (thread) { thread.hidden = true; thread.innerHTML = ''; }
    box.hidden = false;
    if (showLoading !== false) box.innerHTML = '<div class="card"><div class="muted small">Memuat percakapan…</div></div>';
    return client().then(function (c) {
      return loadMeAndFriends(c).then(function () {
        if (!me) {
          box.innerHTML = '<div class="card chat-empty"><p class="small muted" style="margin:0">Masuk dulu untuk memakai chat.</p></div>';
          return null;
        }
        subscribe();
        if (!friends.length) {
          box.innerHTML = '<div class="card chat-empty"><div style="font-weight:800;font-size:17px">Belum ada teman akun</div>' +
            '<p class="small muted" style="margin:8px 0 0;line-height:1.55">Chat hanya bisa dengan teman yang sudah diterima. ' +
            'Tambah teman dulu di Pengaturan → Cari teman pakai username/email, lalu tunggu diterima.</p></div>';
          return null;
        }
        return c.from('messages').select('*')
          .or('sender_id.eq.' + me + ',recipient_id.eq.' + me)
          .order('created_at', { ascending: false }).limit(300)
          .then(function (r) {
            if (r.error) {
              if (tableMissing(r.error)) { chatReady = false; box.innerHTML = notReadyHtml(); return null; }
              throw r.error;
            }
            chatReady = true;
            var last = {}, unread = {};
            (r.data || []).forEach(function (m) {
              var other = m.sender_id === me ? m.recipient_id : m.sender_id;
              if (!last[other]) last[other] = m;
              if (m.recipient_id === me && !m.read_at) unread[other] = (unread[other] || 0) + 1;
            });
            var rows = friends.slice().sort(function (a, b) {
              var ta = last[a.id] ? last[a.id].created_at : '';
              var tb = last[b.id] ? last[b.id].created_at : '';
              return tb < ta ? -1 : (tb > ta ? 1 : nameOf(a).localeCompare(nameOf(b)));
            }).map(function (p) {
              var m = last[p.id];
              var preview = m ? ((m.sender_id === me ? 'Kamu: ' : '') + m.body) : 'Ketuk untuk mulai chat';
              var u = unread[p.id] || 0;
              return '<button type="button" class="chat-row" data-chat-peer="' + esc(p.id) + '">' +
                avatarHtml(p, 48) +
                '<span class="chat-row-main"><span class="chat-row-top"><strong>' + esc(nameOf(p)) + '</strong>' +
                (m ? '<span class="chat-row-time">' + esc(timeLabel(m.created_at)) + '</span>' : '') + '</span>' +
                '<span class="chat-row-preview' + (u ? ' unread' : '') + '">' + esc(preview) + '</span></span>' +
                (u ? '<span class="chat-unread">' + (u > 99 ? '99+' : u) + '</span>' : '') +
                '</button>';
            }).join('');
            box.innerHTML = '<div class="card chat-list-card">' + rows + '</div>' +
              '<p class="small muted" style="margin:10px 2px 0">Chat hanya antar teman yang sudah diterima. Pesan tersimpan di server dan hanya bisa dibaca kamu dan temanmu.</p>';
            Array.prototype.forEach.call(box.querySelectorAll('[data-chat-peer]'), function (btn) {
              btn.addEventListener('click', function () {
                var p = friendById[btn.dataset.chatPeer];
                if (p) openThread(p);
              });
            });
            refreshBadge();
            return null;
          });
      });
    }).catch(function (err) {
      box.innerHTML = '<div class="card chat-empty"><p class="small" style="color:#d70015;margin:0">Chat gagal dimuat: ' +
        esc(err && err.message || err) + '</p></div>';
    });
  }

  function threadHtml() {
    return '<div class="chat-thread-head">' +
      '<button type="button" class="chat-back" id="chat-back" aria-label="Kembali ke daftar chat">‹</button>' +
      avatarHtml(peer, 42) +
      '<span class="chat-thread-who"><strong>' + esc(nameOf(peer)) + '</strong>' +
      '<span class="small muted">@' + esc(peer.username || '-') + '</span></span></div>' +
      '<div class="chat-messages" id="chat-messages"><div class="muted small" style="text-align:center;padding:18px">Memuat pesan…</div></div>' +
      '<form class="chat-compose" id="chat-compose">' +
      '<textarea id="chat-input" class="input" rows="1" maxlength="2000" placeholder="Tulis pesan…" aria-label="Tulis pesan"></textarea>' +
      '<button type="submit" class="btn" id="chat-send">Kirim</button></form>' +
      '<p class="small" id="chat-status" style="color:#d70015;min-height:18px;margin:6px 2px 0"></p>';
  }

  function openThread(p, prefill) {
    peer = p;
    var box = document.getElementById('chat-list');
    var thread = document.getElementById('chat-thread');
    if (!thread) return;
    if (box) box.hidden = true;
    thread.hidden = false;
    thread.innerHTML = threadHtml();
    $('#chat-back', thread).addEventListener('click', function () { renderList(true); });
    var form = $('#chat-compose', thread);
    var input = $('#chat-input', thread);
    if (prefill) input.value = prefill;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      sendMessage(input);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input); }
    });
    loadThread(true);
    window.scrollTo(0, 0);
  }

  function loadThread(scroll) {
    if (!peer) return Promise.resolve();
    var box = document.getElementById('chat-messages');
    if (!box) return Promise.resolve();
    var peerId = peer.id;
    return client().then(function (c) {
      return loadMeAndFriends(c).then(function () {
        if (!me) return null;
        return c.from('messages').select('*')
          .or('and(sender_id.eq.' + me + ',recipient_id.eq.' + peerId + '),and(sender_id.eq.' + peerId + ',recipient_id.eq.' + me + ')')
          .order('created_at', { ascending: true }).limit(200)
          .then(function (r) {
            if (r.error) {
              if (tableMissing(r.error)) {
                chatReady = false;
                var thread = document.getElementById('chat-thread');
                if (thread) thread.innerHTML = notReadyHtml();
                return null;
              }
              throw r.error;
            }
            chatReady = true;
            if (!peer || peer.id !== peerId) return null;
            var msgs = r.data || [];
            box.innerHTML = msgs.length ? msgs.map(function (m) {
              var mine = m.sender_id === me;
              return '<div class="chat-msg' + (mine ? ' mine' : '') + '"><div class="chat-bubble">' +
                esc(m.body).replace(/\n/g, '<br>') +
                '<span class="chat-msg-time">' + esc(timeLabel(m.created_at)) +
                (mine ? (m.read_at ? ' · dibaca' : ' · terkirim') : '') + '</span></div></div>';
            }).join('')
              : '<div class="muted small" style="text-align:center;padding:18px">Belum ada pesan. Sapa ' + esc(nameOf(peer)) + ' duluan.</div>';
            if (scroll !== false) box.scrollTop = box.scrollHeight;
            // Tandai dibaca: hanya kolom read_at yang boleh diubah penerima.
            return c.from('messages').update({ read_at: new Date().toISOString() })
              .eq('sender_id', peerId).eq('recipient_id', me).is('read_at', null)
              .then(function () { refreshBadge(); return null; })
              .catch(function () { return null; });
          });
      });
    }).catch(function (err) {
      var st = document.getElementById('chat-status');
      if (st) st.textContent = 'Pesan gagal dimuat: ' + (err && err.message || err);
    });
  }

  function sendMessage(input) {
    if (sending || !peer || !input) return;
    var body = input.value.trim();
    var st = document.getElementById('chat-status');
    if (!body) { if (st) st.textContent = 'Tulis pesannya dulu.'; return; }
    if (body.length > 2000) { if (st) st.textContent = 'Pesan maksimal 2.000 karakter.'; return; }
    sending = true;
    var btn = document.getElementById('chat-send');
    if (btn) { btn.disabled = true; btn.textContent = 'Mengirim…'; }
    if (st) st.textContent = '';
    var peerId = peer.id;
    client().then(function (c) {
      return loadMeAndFriends(c).then(function () {
        if (!me) throw new Error('Sesi belum terbaca. Masuk lagi dulu.');
        if (!friendById[peerId]) throw new Error('Chat hanya bisa dengan teman yang sudah diterima.');
        return c.from('messages').insert({ sender_id: me, recipient_id: peerId, body: body });
      });
    }).then(function (r) {
      if (r && r.error) throw r.error;
      input.value = '';
      return loadThread(true);
    }).catch(function (err) {
      if (st) {
        st.textContent = tableMissing(err)
          ? 'Chat belum aktif di server. Tabel pesannya belum dibuat, jadi pesan belum terkirim.'
          : 'Pesan gagal terkirim: ' + (err && err.message || err);
      }
    }).then(function () {
      sending = false;
      var b = document.getElementById('chat-send');
      if (b) { b.disabled = false; b.textContent = 'Kirim'; }
    });
  }

  function openWith(userId, displayName, avatarUrl, prefill) {
    var navBtn = document.querySelector('.bottomnav button[data-view="chat"]');
    if (navBtn) navBtn.click();
    client().then(function (c) {
      return loadMeAndFriends(c).then(function () {
        var p = friendById[userId] || { id: userId, display_name: displayName || 'Teman', username: '', avatar_url: avatarUrl || null };
        if (!friendById[userId]) {
          var box = document.getElementById('chat-list');
          var thread = document.getElementById('chat-thread');
          if (thread) { thread.hidden = true; thread.innerHTML = ''; }
          if (box) {
            box.hidden = false;
            box.innerHTML = '<div class="card chat-empty"><div style="font-weight:800;font-size:17px">Belum jadi teman akun</div>' +
              '<p class="small muted" style="margin:8px 0 0;line-height:1.55">Chat hanya bisa dengan teman yang sudah diterima. ' +
              'Tambah ' + esc(displayName || 'teman ini') + ' dulu di Pengaturan → Cari teman pakai username/email, lalu tunggu diterima.</p></div>';
          }
          return null;
        }
        openThread(p, prefill);
        return null;
      });
    }).catch(function () { renderList(true); });
  }

  function render() {
    if (peer) loadThread(false);
    else renderList(true);
  }

  document.addEventListener('DOMContentLoaded', function () {
    refreshBadge().then(subscribe);
    window.addEventListener('focus', function () {
      refreshBadge();
      if (isChatViewOpen()) render();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { refreshBadge(); if (isChatViewOpen()) render(); }
    });
    // Fallback polling ringan bila realtime tidak jalan.
    pollTimer = window.setInterval(function () {
      if (document.hidden) return;
      refreshBadge();
      if (isChatViewOpen() && peer) loadThread(false);
    }, 20000);
  });

  window.AlfaChat = {
    render: render,
    openWith: openWith,
    refreshBadge: refreshBadge
  };
})();
