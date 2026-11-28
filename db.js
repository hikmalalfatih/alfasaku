/* ============================================================
   DOMPET MALEY — lapisan IndexedDB (data 100% lokal)
   Tanpa server, tanpa tracker. Semua data tinggal di HP.
   ============================================================ */
(function () {
  'use strict';

  var DB_NAME = 'alfasaku';
  var DB_VERSION = 2;
  var STORES = ['tx', 'wallets', 'cats', 'budgets', 'drafts', 'receipts', 'kv', 'assets', 'subs'];
  var dbPromise = null;

  var DEFAULT_WALLETS = [
    { id: 'tunai', name: 'Tunai', kind: 'tunai' },
    { id: 'bca', name: 'BCA', kind: 'bank' },
    { id: 'gopay', name: 'GoPay', kind: 'ewallet' }
  ];

  // 15 kategori default (ikon emoji = konten, bukan warna desain)
  var DEFAULT_CATS = [
    { id: 'makan', name: 'Makan & Minum', icon: '🍜', type: 'out' },
    { id: 'kopi', name: 'Kopi', icon: '☕', type: 'out' },
    { id: 'transport', name: 'Transportasi', icon: '🛵', type: 'out' },
    { id: 'belanja', name: 'Belanja', icon: '🛍️', type: 'out' },
    { id: 'tagihan', name: 'Tagihan', icon: '🧾', type: 'out' },
    { id: 'pulsa', name: 'Pulsa & Internet', icon: '📱', type: 'out' },
    { id: 'hiburan', name: 'Hiburan', icon: '🎬', type: 'out' },
    { id: 'kesehatan', name: 'Kesehatan', icon: '💊', type: 'out' },
    { id: 'servis', name: 'Servis & Sparepart', icon: '🔧', type: 'out' },
    { id: 'lainnya', name: 'Lainnya', icon: '📦', type: 'out' },
    { id: 'gaji', name: 'Gaji', icon: '💼', type: 'in' },
    { id: 'servis-masuk', name: 'Servis HP', icon: '📱', type: 'in' },
    { id: 'jualan', name: 'Jualan', icon: '🏪', type: 'in' },
    { id: 'transfer', name: 'Transfer Masuk', icon: '↩️', type: 'in' },
    { id: 'lain-masuk', name: 'Lainnya', icon: '➕', type: 'in' }
  ];

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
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
      req.onsuccess = function (e) { resolve(e.target.result); };
      req.onerror = function (e) { reject(e.target.error); };
    });
    return dbPromise;
  }

  function tx(store, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(store, mode);
        var s = t.objectStore(store);
        var out;
        try { out = fn(s); } catch (err) { reject(err); return; }
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function (e) { reject(e.target.error); };
      });
    });
  }

  function put(store, value) {
    return tx(store, 'readwrite', function (s) { return s.put(value); });
  }
  function get(store, key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var r = db.transaction(store, 'readonly').objectStore(store).get(key);
        r.onsuccess = function () { resolve(r.result || null); };
        r.onerror = function (e) { reject(e.target.error); };
      });
    });
  }
  function del(store, key) {
    return tx(store, 'readwrite', function (s) { return s.delete(key); });
  }
  function all(store) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var r = db.transaction(store, 'readonly').objectStore(store).getAll();
        r.onsuccess = function () { resolve(r.result || []); };
        r.onerror = function (e) { reject(e.target.error); };
      });
    });
  }
  function clear(store) {
    return tx(store, 'readwrite', function (s) { return s.clear(); });
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function seed() {
    return Promise.all([all('wallets'), all('cats')]).then(function (res) {
      var jobs = [];
      if (!res[0].length) DEFAULT_WALLETS.forEach(function (w) { jobs.push(put('wallets', w)); });
      if (!res[1].length) DEFAULT_CATS.forEach(function (c) { jobs.push(put('cats', c)); });
      return Promise.all(jobs);
    });
  }

  // ---- API publik ----
  window.AlfaDB = {
    ready: function () { return openDB().then(seed).then(function () { return true; }); },
    uid: uid,
    seed: seed,
    // transaksi
    addTx: function (t) { t.id = t.id || uid('tx'); t.createdAt = t.createdAt || Date.now(); return put('tx', t).then(function () { return t; }); },
    updateTx: function (t) { return put('tx', t); },
    deleteTx: function (id) { return del('tx', id).then(function () { return del('receipts', id); }); },
    getTx: function (id) { return get('tx', id); },
    allTx: function () { return all('tx'); },
    // dompet
    allWallets: function () { return all('wallets'); },
    saveWallet: function (w) { w.id = w.id || uid('w'); return put('wallets', w); },
    deleteWallet: function (id) { return del('wallets', id); },
    // kategori
    allCats: function () { return all('cats'); },
    saveCat: function (c) { c.id = c.id || uid('c'); return put('cats', c); },
    deleteCat: function (id) { return del('cats', id); },
    // anggaran (per bulan 'YYYY-MM')
    getBudget: function (month) { return get('budgets', month); },
    setBudget: function (month, amount) { return put('budgets', { month: month, amount: amount }); },
    allBudgets: function () { return all('budgets'); },
    // draft (hasil Gmail / share yang belum dikonfirmasi)
    allDrafts: function () { return all('drafts'); },
    saveDraft: function (d) { d.id = d.id || uid('dr'); d.createdAt = d.createdAt || Date.now(); return put('drafts', d).then(function () { return d; }); },
    deleteDraft: function (id) { return del('drafts', id); },
    // struk (blob foto, key = id transaksi / draft)
    saveReceipt: function (id, blob) { return put('receipts', { id: id, blob: blob, type: blob.type || 'image/jpeg', at: Date.now() }); },
    getReceipt: function (id) { return get('receipts', id); },
    deleteReceipt: function (id) { return del('receipts', id); },
    // key-value (pengaturan, status sync)
    kvGet: function (key) { return get('kv', key).then(function (r) { return r ? r.value : null; }); },
    kvSet: function (key, value) { return put('kv', { key: key, value: value }); },
    allKv: function () { return all('kv'); },
    // helper cadangan: timpa satu store dgn isi baru (dipakai pulihkan backup)
    clearStore: function (store) { return clear(store); },
    putAll: function (store, rows) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var t = db.transaction(store, 'readwrite');
          var s = t.objectStore(store);
          (rows || []).forEach(function (r) { s.put(r); });
          t.oncomplete = function () { resolve(true); };
          t.onerror = function (e) { reject(e.target.error); };
        });
      });
    },
    // kekayaan: aset manual { id, name, kind: kas|investasi|kripto|emas|properti|utang, amount }
    // utang mengurangi kekayaan bersih; alokasi dihitung dari aset positif saja.
    allAssets: function () { return all('assets'); },
    saveAsset: function (a) { a.id = a.id || uid('as'); a.createdAt = a.createdAt || Date.now(); return put('assets', a).then(function () { return a; }); },
    deleteAsset: function (id) { return del('assets', id); },
    // langganan: { id, name, amount, day: 1-31 }
    allSubs: function () { return all('subs'); },
    saveSub: function (s) { s.id = s.id || uid('sb'); s.createdAt = s.createdAt || Date.now(); return put('subs', s).then(function () { return s; }); },
    deleteSub: function (id) { return del('subs', id); },
    clearAll: function () { return Promise.all(STORES.map(clear)); }
  };
})();
