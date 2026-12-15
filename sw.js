/* ============================================================
   ALFAKU — service worker
   App-shell cache + navigasi network-first dengan
   fallback shell offline + aset ber-hash cache-first.
   Nama cache internal: alfasaku-shell-v68 (naik tiap ada perubahan file shell —
   wajib, karena aset disajikan cache-first: tanpa ganti nama cache,
   browser akan terus menyajikan styles.css/app.js lama dari cache
   service worker walau file di server sudah baru dan walau pengguna
   sudah hapus cache browser biasa).
   ============================================================ */
importScripts('share-lib.js');

var SHELL_CACHE = 'alfasaku-shell-v68';
var SHARED_CACHE = 'alfasaku-shared';
// Base path dihitung dari scope registrasi service worker — berakhiran '/'.
// Di Vercel (root): scope = origin + '/'. Di GitHub Pages project:
// scope = origin + '/alfasaku/'. Semua URL absolut dihitung dari sini,
// jadi satu kode jalan di kedua hosting tanpa hardcode.
var SCOPE = self.registration.scope;
var BASE = new URL(SCOPE).pathname.replace(/\/$/, ''); // '' atau '/alfasaku'
function u(p) { return SCOPE + p; } // p tanpa leading slash -> URL absolut
var APP_SHELL = [
  SCOPE, u('index.html'), u('app'), u('app/'), u('app/index.html'),
  u('styles.css'), u('config.js'), u('db.js'), u('gmail.js'), u('backup.js'), u('prices.js'), u('auth.js'), u('chat.js'), u('bisnis.js'), u('app.js'), u('landing.js'), u('share-lib.js'),
  u('terms.html'), u('privacy.html'), u('legal.css'), u('manifest.webmanifest'),
  u('fonts/inter-400.woff2'), u('fonts/inter-600.woff2'),
  u('fonts/inter-700.woff2'), u('fonts/inter-800.woff2'),
  u('favicon.ico'), u('icons/icon-192.png'), u('icons/icon-512.png'), u('icons/icon-maskable-512.png'),
  u('icons/brands/spotify.svg'), u('icons/brands/netflix.svg'), u('icons/brands/icloud.svg'),
  u('icons/brands/youtube.svg'), u('icons/brands/gmail.svg')
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL_CACHE).then(function (c) { return c.addAll(APP_SHELL); })
      .then(function () { return self.skipWaiting(); })
      .catch(function () { /* sebagian aset boleh gagal saat install */ })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== SHELL_CACHE && k !== SHARED_CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);

  // Share target (POST /share): tangkap di SW, simpan file ke IndexedDB,
  // lalu redirect ke Draft. Pola resmi MDN/web.dev untuk situs statis —
  // tanpa server, tanpa batas 4,5 MB, file tidak pernah keluar perangkat.
  if (e.request.method === 'POST' && url.pathname === BASE + '/share') {
    e.respondWith(handleShare(e.request));
    return;
  }

  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) return; // hanya origin sendiri

  // Navigasi: network-first, fallback ke shell offline
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(function (res) {
        var copy = res.clone();
        caches.open(SHELL_CACHE).then(function (c) { c.put(e.request, copy); });
        return res;
      }).catch(function () {
        return caches.match(e.request).then(function (hit) {
          if (hit) return hit;
          var rest = url.pathname.slice(BASE.length); // '', '/', '/index.html', '/app', ...
          if (rest === '' || rest === '/' || rest === '/index.html') return caches.match(u('index.html'));
          return caches.match(u('app/'));
        });
      })
    );
    return;
  }

  // Aset statis (font, ikon, css, js).
  // CSS/JS: stale-while-revalidate — sajikan cache langsung, perbarui di
  // latar belakang, supaya deploy baru sampai maksimal satu reload
  // berikutnya tanpa harus naikkan versi cache. Font/ikon: cache-first.
  var isCode = url.pathname.endsWith('.css') || url.pathname.endsWith('.js');
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      if (hit && !isCode) return hit; // font/ikon: cache-first
      var network = fetch(e.request).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(SHELL_CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () { return hit || null; });
      return hit || network; // CSS/JS: cache dulu, network memperbarui di belakang
    })
  );
});

/* ---------- share_target: POST /share -> Draft (tanpa server) ---------- */
function swOpenDB() {
  return new Promise(function (resolve, reject) {
    var req = indexedDB.open('alfasaku', 2);
    req.onupgradeneeded = function (e) {
      /* Kalau DB belum ada (pengguna baru yang share duluan), buat semua
         store seperti db.js — jangan sebagian, supaya app tidak rusak. */
      var db = e.target.result;
      if (!db.objectStoreNames.contains('tx')) db.createObjectStore('tx', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('wallets')) db.createObjectStore('wallets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('cats')) db.createObjectStore('cats', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('budgets')) db.createObjectStore('budgets', { keyPath: 'month' });
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('receipts')) db.createObjectStore('receipts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('subs')) db.createObjectStore('subs', { keyPath: 'id' });
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}

function swPut(store, value) {
  return swOpenDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      var t = db.transaction(store, 'readwrite');
      t.objectStore(store).put(value);
      t.oncomplete = function () { resolve(); };
      t.onerror = function (e) { reject(e.target.error); };
    });
  });
}

function notifyShareClients(count) {
  if (!self.clients || !self.clients.matchAll) return Promise.resolve();
  return self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
    .then(function (clients) {
      clients.forEach(function (c) {
        try { c.postMessage({ type: 'alfasaku-share', count: count }); } catch (e) { /* abaikan */ }
      });
    })
    .catch(function () { /* abaikan */ });
}

function handleShare(request) {
  return request.formData().then(function (fd) {
    var data = ShareLib.extractFiles(fd);
    if (!data.files.length) return Response.redirect(u('app/#drafts'), 303);
    var jobs = data.files.map(function (file) {
      var label = ShareLib.pickLabel(data.title, data.text, file.name);
      var draft = ShareLib.buildDraft(file, label);
      return swPut('drafts', draft)
        .then(function () {
          return swPut('receipts', { id: draft.id, blob: file, type: file.type || 'image/jpeg', at: Date.now() });
        })
        .then(function () { return draft; });
    });
    return Promise.all(jobs).then(function (drafts) {
      return notifyShareClients(drafts.length).then(function () {
        return Response.redirect(u('app/#drafts'), 303);
      });
    });
  }).catch(function () {
    return Response.redirect(u('app/#drafts'), 303);
  });
}

// Push (cadangan untuk pengingat anggaran di masa depan)
self.addEventListener('push', function (e) {
  var data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { /* abaikan */ }
  e.waitUntil(self.registration.showNotification(data.title || 'AlfaSaku', {
    body: data.body || '',
    icon: u('icons/icon-192.png'),
    badge: u('icons/icon-192.png')
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(clients.openWindow(u('app/')));
});
