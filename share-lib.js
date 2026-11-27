/* ============================================================
   AlfaSaku — logika share_target (dipakai service worker)
   Murni fungsi tanpa window/document: bisa diuji di Node.
   Pola resmi MDN/web.dev untuk situs statis: SW menangkap POST
   share_target, file disimpan ke IndexedDB, tanpa server.
   ============================================================ */
(function (root) {
  'use strict';

  function pickLabel(title, text, filename) {
    if (title && String(title).trim()) return String(title).trim();
    if (text && String(text).trim()) return String(text).trim();
    return filename || 'Struk';
  }

  function uid(prefix) {
    return (prefix || 'dr') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  /* Satu file share -> satu draft (nominal 0 = belum yakin, wajib konfirmasi). */
  function buildDraft(file, label) {
    return {
      id: uid('dr'),
      amount: 0,
      type: 'out',
      merchant: label,
      wallet: '',
      date: todayKey(),
      source: 'share',
      raw: label,
      confidence: 0,
      createdAt: Date.now()
    };
  }

  /* Ambil file + teks dari FormData share_target (param files = "files"). */
  function extractFiles(formData) {
    var files = [];
    var text = '', title = '';
    try {
      var all = formData.getAll('files') || [];
      all.forEach(function (f) {
        if (f && typeof f === 'object' && typeof f.size === 'number' && f.size > 0 && f.name) files.push(f);
      });
    } catch (e) { /* bukan FormData */
    }
    try {
      text = formData.get('text') || '';
      title = formData.get('title') || '';
    } catch (e) { /* abaikan */
    }
    return { files: files, text: String(text), title: String(title) };
  }

  var api = {
    pickLabel: pickLabel,
    buildDraft: buildDraft,
    extractFiles: extractFiles,
    todayKey: todayKey,
    uid: uid
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ShareLib = api;
})(typeof self !== 'undefined' ? self : this);
