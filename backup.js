/* ============================================================
   DOMPET MALEY — Backup & Pulihkan (Google Drive, client-side)
   - Satu file JSON di Google Drive pemilik: AlfaSaku-backup.json.
   - Scope: drive.file — aplikasi hanya bisa melihat file yang
     dibuatnya sendiri; TIDAK bisa membaca file Drive lain.
   - Token akses hanya di memori, tidak pernah disimpan.
   - Yang dicadangkan: transaksi, dompet, kategori, anggaran,
     draft, aset, langganan, pengaturan (kv). Foto struk TIDAK
     ikut (blob besar) — dicatat jelas di Pengaturan.
   - Pulihkan = GANTI seluruh data perangkat ini dengan isi
     cadangan (selalu minta konfirmasi dulu).
   ============================================================ */
(function () {
  'use strict';

  var DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
  var GIS_URL = 'https://accounts.google.com/gsi/client';
  var DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
  var DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  var BACKUP_NAME = 'AlfaSaku-backup.json';
  var BACKUP_KEY = 'drive.backupFileId';
  var LAST_KEY = 'drive.lastBackup';
  var AUTO_KEY = 'drive.auto';
  var CONSENT_KEY = 'drive.consented';

  // Store data (receipts sengaja tidak ikut: blob foto struk).
  var DATA_STORES = ['tx', 'wallets', 'cats', 'budgets', 'drafts', 'assets', 'subs'];
  var KEY_FIELD = { tx: 'id', wallets: 'id', cats: 'id', budgets: 'month', drafts: 'id', assets: 'id', subs: 'id' };

  var gisLoaded = false;
  var gisLoading = null;
  var tokenClient = null;
  var accessToken = null;

  function configured() {
    var c = window.ALFA_CONFIG && window.ALFA_CONFIG.GOOGLE_CLIENT_ID;
    return !!(c && c.indexOf('apps.googleusercontent.com') > -1);
  }

  function loadGis() {
    if (gisLoaded) return Promise.resolve(true);
    if (gisLoading) return gisLoading;
    gisLoading = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = GIS_URL;
      s.async = true;
      s.onload = function () { gisLoaded = true; resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }

  // Token Drive terpisah dari token Gmail (scope berbeda).
  // prompt 'consent' dipakai saat scope Drive belum pernah disetujui,
  // supaya popup persetujuan scope baru muncul.
  function getDriveToken() {
    return loadGis().then(function (ok) {
      if (!ok || !window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        throw new Error('GIS tidak bisa dimuat. Cek koneksi internet, lalu coba lagi.');
      }
      if (accessToken) return accessToken;
      return AlfaDB.kvGet(CONSENT_KEY).then(function (consented) {
        return new Promise(function (resolve, reject) {
          if (!tokenClient) {
            tokenClient = window.google.accounts.oauth2.initTokenClient({
              client_id: window.ALFA_CONFIG.GOOGLE_CLIENT_ID,
              scope: DRIVE_SCOPE,
              callback: function (resp) {
                if (resp && resp.access_token) {
                  accessToken = resp.access_token;
                  AlfaDB.kvSet(CONSENT_KEY, '1');
                  resolve(accessToken);
                } else {
                  reject(new Error('Google menolak akses Drive. Pastikan scope drive.file sudah ditambahkan di Cloud Console (lihat GOOGLE-SETUP.md).'));
                }
              }
            });
          }
          tokenClient.requestAccessToken({ prompt: consented === '1' ? '' : 'consent' });
        });
      });
    });
  }

  function driveFetch(url, opts, tok) {
    // Gabung header, jangan timpa: opts.headers (mis. Content-Type upload)
    // harus berdampingan dengan Authorization, bukan menggantikannya.
    var o = Object.assign({}, opts || {});
    o.headers = Object.assign({ Authorization: 'Bearer ' + tok }, (opts && opts.headers) || {});
    return fetch(url, o)
      .then(function (r) {
        if (r.status === 401) { accessToken = null; }
        if (!r.ok) {
          return r.json().catch(function () { return null; }).then(function (j) {
            var e = new Error((j && j.error && j.error.message) || ('Drive API error ' + r.status));
            e.status = r.status;
            throw e;
          });
        }
        return r;
      });
  }

  /* ---------- export / restore (lokal, tanpa Google) ---------- */
  function exportData() {
    return Promise.all([
      AlfaDB.allTx(), AlfaDB.allWallets(), AlfaDB.allCats(), AlfaDB.allBudgets(),
      AlfaDB.allDrafts(), AlfaDB.allAssets(), AlfaDB.allSubs(), AlfaDB.allKv()
    ]).then(function (res) {
      var data = {};
      DATA_STORES.forEach(function (s, i) { data[s] = res[i] || []; });
      data.kv = res[7] || [];
      return { app: 'AlfaSaku', version: 1, exportedAt: new Date().toISOString(), data: data };
    });
  }

  function validateBackup(obj) {
    if (!obj || obj.app !== 'AlfaSaku' || typeof obj.data !== 'object' || !obj.data) {
      throw new Error('File cadangan tidak valid (bukan backup AlfaSaku).');
    }
    return obj.data;
  }

  function restoreData(obj) {
    var data;
    try { data = validateBackup(obj); } catch (e) { return Promise.reject(e); }
    var counts = {};
    var chain = Promise.resolve();
    DATA_STORES.forEach(function (store) {
      chain = chain.then(function () {
        var rows = Array.isArray(data[store]) ? data[store] : [];
        var key = KEY_FIELD[store];
        var valid = rows.filter(function (r) { return r && typeof r === 'object' && r[key] !== undefined && r[key] !== null && r[key] !== ''; });
        counts[store] = valid.length;
        return AlfaDB.clearStore(store).then(function () { return AlfaDB.putAll(store, valid); });
      });
    });
    // kv: timpa per baris tanpa clear (kunci drive.* harus tetap ada).
    chain = chain.then(function () {
      var kvs = Array.isArray(data.kv) ? data.kv : [];
      var jobs = kvs.filter(function (r) { return r && r.key !== undefined; })
        .map(function (r) { return AlfaDB.kvSet(r.key, r.value); });
      return Promise.all(jobs);
    });
    // Jangan biarkan aplikasi tanpa dompet/kategori (cadangan dari profil
    // kosong): seed hanya mengisi bila store masih kosong.
    chain = chain.then(function () { return AlfaDB.seed(); });
    return chain.then(function () {
      return AlfaDB.kvSet(LAST_KEY, Date.now());
    }).then(function () { return counts; });
  }

  function countTx(obj) {
    try { return (validateBackup(obj).tx || []).length; } catch (e) { return 0; }
  }

  /* ---------- Google Drive ---------- */
  function uploadBackup(jsonStr) {
    return getDriveToken().then(function (tok) {
      return AlfaDB.kvGet(BACKUP_KEY).then(function (fileId) {
        if (fileId) {
          // Update file yang sudah ada (media upload).
          return driveFetch(DRIVE_UPLOAD + '/' + encodeURIComponent(fileId) + '?uploadType=media', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: jsonStr
          }, tok).then(function (r) { return r.json(); }).catch(function (e) {
            if (e && e.status === 404) return createBackup(jsonStr, tok);
            throw e;
          });
        }
        return createBackup(jsonStr, tok);
      });
    });
  }

  function createBackup(jsonStr, tok) {
    var boundary = 'alfasaku' + Date.now().toString(36);
    var meta = JSON.stringify({ name: BACKUP_NAME, mimeType: 'application/json' });
    var body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
      meta + '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' +
      jsonStr + '\r\n--' + boundary + '--';
    return driveFetch(DRIVE_UPLOAD + '?uploadType=multipart', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: body
    }, tok).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.id) throw new Error('Drive tidak mengembalikan ID file.');
      return AlfaDB.kvSet(BACKUP_KEY, j.id).then(function () { return j; });
    });
  }

  function backupNow() {
    if (!configured()) return Promise.reject(new Error('Client ID belum diisi. Ikuti GOOGLE-SETUP.md dulu.'));
    return exportData().then(function (obj) {
      var jsonStr = JSON.stringify(obj);
      return uploadBackup(jsonStr).then(function () {
        return AlfaDB.kvSet(LAST_KEY, Date.now()).then(function () {
          // Backup Drive pertama yang berhasil = backup otomatis harian aktif.
          return AlfaDB.kvSet(AUTO_KEY, '1');
        }).then(function () {
          return { tx: (obj.data.tx || []).length, bytes: jsonStr.length, at: Date.now() };
        });
      });
    });
  }

  function downloadBackupFile() {
    return exportData().then(function (obj) {
      var jsonStr = JSON.stringify(obj, null, 2);
      var blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      var a = document.createElement('a');
      var d = new Date();
      var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      a.href = URL.createObjectURL(blob);
      a.download = 'AlfaSaku-backup-' + stamp + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      return { tx: (obj.data.tx || []).length, bytes: jsonStr.length };
    });
  }

  // Cari file cadangan berdasarkan nama — supaya pulihkan tetap bisa
  // di perangkat baru yang belum menyimpan fileId di kv.
  function findBackupFile(tok) {
    var q = encodeURIComponent("name = 'AlfaSaku-backup.json'");
    return driveFetch(DRIVE_API + '?q=' + q + '&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=1&spaces=drive', {}, tok)
      .then(function (r) { return r.json(); })
      .then(function (j) { return (j.files && j.files[0]) || null; });
  }

  function fetchDriveBackup() {
    if (!configured()) return Promise.reject(new Error('Client ID belum diisi. Ikuti GOOGLE-SETUP.md dulu.'));
    return AlfaDB.kvGet(BACKUP_KEY).then(function (fileId) {
      if (fileId) return fileId;
      return getDriveToken().then(function (tok) {
        return findBackupFile(tok).then(function (f) {
          if (!f) throw new Error('Belum ada cadangan di Drive. Backup dulu sekali.');
          return AlfaDB.kvSet(BACKUP_KEY, f.id).then(function () { return f.id; });
        });
      });
    }).then(function (fileId) {
      return getDriveToken().then(function (tok) {
        return driveFetch(DRIVE_API + '/' + encodeURIComponent(fileId) + '?alt=media', {}, tok)
          .then(function (r) { return r.json(); });
      });
    });
  }

  function restoreFromDrive() {
    return fetchDriveBackup().then(function (obj) { return restoreData(obj); });
  }

  function restoreFromFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        try { resolve(restoreData(JSON.parse(String(reader.result)))); }
        catch (e) { reject(new Error('File cadangan tidak bisa dibaca: ' + (e && e.message || e))); }
      };
      reader.onerror = function () { reject(new Error('File tidak bisa dibaca.')); };
      reader.readAsText(file);
    });
  }

  // Backup otomatis: sekali sehari, diam-diam, hanya bila sudah diaktifkan
  // (otomatis aktif setelah backup Drive pertama berhasil).
  function maybeAutoBackup() {
    return AlfaDB.kvGet(AUTO_KEY).then(function (auto) {
      if (auto !== '1') return false;
      return AlfaDB.kvGet(LAST_KEY).then(function (last) {
        if (last && (Date.now() - last) < 24 * 3600 * 1000) return false;
        return backupNow().then(function () { return true; }).catch(function () { return false; });
      });
    }).catch(function () { return false; });
  }

  window.DriveBackup = {
    configured: configured,
    exportData: exportData,
    restoreData: restoreData,
    countTx: countTx,
    fetchDriveBackup: fetchDriveBackup,
    backupNow: backupNow,
    restoreFromDrive: restoreFromDrive,
    downloadBackupFile: downloadBackupFile,
    restoreFromFile: restoreFromFile,
    maybeAutoBackup: maybeAutoBackup,
    keys: { fileId: BACKUP_KEY, last: LAST_KEY, auto: AUTO_KEY }
  };
})();
