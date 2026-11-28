/* ============================================================
   DOMPET MALEY — Sinkronisasi Gmail (client-side, tanpa backend)
   - Google Identity Services (GIS) token client, scope gmail.readonly.
   - TIDAK PERNAH minta PIN / kata sandi bank.
   - HANYA membaca email pembayaran (query dibatasi kata pembayaran
     + pengirim bank/e-wallet umum).
   - Yang tidak yakin masuk Draft — tidak pernah disimpan otomatis.
   - Token akses hanya di memori, tidak pernah disimpan.
   ============================================================ */
(function () {
  'use strict';

  var SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
  var GIS_URL = 'https://accounts.google.com/gsi/client';
  var API = 'https://gmail.googleapis.com/gmail/v1/users/me';
  var gisLoaded = false;
  var gisLoading = null;
  var tokenClient = null;
  var accessToken = null;

  var KNOWN_SENDERS = [
    /bca\.co\.id/i, /bri\.co\.id/i, /bankmandiri\.co\.id/i,
    /gopay\.co\.id/i, /gojek/i, /ovo\.id/i, /dana\.id/i,
    /shopee/i, /qris/i, /jenius/i, /cimb/i, /bni\.co\.id/i,
    /permata/i, /bsi\.co\.id/i, /blu\.co\.id/i
  ];

  // Kata yang menandai email pembayaran. "berhasil" saja TIDAK cukup —
  // "Lamaranmu berhasil dikirim" (Jobstreet) dan newsletter saham bukan
  // pembayaran, tapi lolos query Gmail karena mengandung kata "berhasil".
  var PAYMENT_WORDS = /pembayaran|dibayar|bayar|transfer|qris|top.?up|isi saldo|tagihan|terima dana|ditarik|penarikan|pembelian|transaksi berhasil|pembayaran berhasil|payment received|paid/i;

  function isKnownSender(text) {
    var t = text || '';
    return KNOWN_SENDERS.some(function (re) { return re.test(t); });
  }
  function hasPaymentWord(text) {
    return PAYMENT_WORDS.test(text || '');
  }
  // Gerbang pembayaran: pengirim dikenal, ATAU ada nominal + kata pembayaran.
  // Dipakai sync (agar newsletter/lamaran/promo tidak jadi draft) dan
  // migrasi bersih-bersih draft Gmail lama di app.js.
  function isPaymentLike(from, subject, body, amount) {
    if (isKnownSender(from)) return true;
    return !!(amount && hasPaymentWord((subject || '') + ' ' + (body || '')));
  }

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

  function getToken() {
    return loadGis().then(function (ok) {
      if (!ok || !window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        throw new Error('GIS tidak bisa dimuat. Cek koneksi internet, lalu coba lagi.');
      }
      if (accessToken) return accessToken;
      return new Promise(function (resolve, reject) {
        if (!tokenClient) {
          tokenClient = window.google.accounts.oauth2.initTokenClient({
            client_id: window.ALFA_CONFIG.GOOGLE_CLIENT_ID,
            scope: SCOPE,
            callback: function (resp) {
              if (resp && resp.access_token) {
                accessToken = resp.access_token;
                resolve(accessToken);
              } else {
                reject(new Error('Google menolak akses. Pastikan akunmu terdaftar sebagai test user (lihat GOOGLE-SETUP.md).'));
              }
            }
          });
        }
        tokenClient.requestAccessToken({ prompt: '' });
      });
    });
  }

  function api(path, opts) {
    return getToken().then(function (tok) {
      return fetch(API + path, Object.assign({
        headers: { Authorization: 'Bearer ' + tok }
      }, opts || {}));
    }).then(function (r) {
      if (!r.ok) {
        if (r.status === 401) { accessToken = null; }
        return r.json().then(function (j) {
          throw new Error((j && j.error && j.error.message) || ('Gmail API error ' + r.status));
        }).catch(function (e) { throw e instanceof Error ? e : new Error('Gmail API error ' + r.status); });
      }
      return r.json();
    });
  }

  /* ---------- parsing ---------- */
  function parseRp(text) {
    // Rp 50.000 | Rp50.000,00 | Rp 1.250.000 | IDR 25.000
    var m = /(?:Rp|IDR)\s*([\d.]{1,3}(?:\.[\d]{3})+(?:,\d{2})?|[\d]{4,}(?:,\d{2})?)/i.exec(text);
    if (!m) return null;
    var raw = m[1].replace(/\./g, '').replace(/,\d{2}$/, '');
    var n = parseInt(raw, 10);
    return isNaN(n) || n <= 0 ? null : n;
  }

  function cleanMerchant(s) {
    if (!s) return '';
    s = s.replace(/^(Pembayaran|Payment|Transaksi|Transfer|QRIS|Pembelian|Top.?Up)\s+(ke|di|pada|via)?\s*/i, '')
         // potong klausa buntut: "sebesar ...", "berhasil", "pada tanggal ..."
         .replace(/\s+(sebesar|berhasil|pada|tanggal|jam|dengan|via|menggunakan|senilai|total|berikut).*$/i, '')
         .replace(/\s{2,}/g, ' ').trim();
    return s.length > 40 ? s.slice(0, 40) : s;
  }

  // Satu parser per pengirim. Mengembalikan {amount, merchant, wallet, type, confidence}
  var PARSERS = [
    {
      name: 'BCA', test: /bca\.co\.id/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /QRIS\s+ke\s+([A-Za-z0-9 .&'’\-]{3,40}?)(?:\s+sebesar|\s+Rp|\s+berhasil|\s*$)/i.exec(t) ||
                /Pembayaran\s+ke\s+([A-Za-z0-9 .&'’\-]{3,40}?)(?:\s+sebesar|\s+Rp|\s+berhasil|\s*$)/i.exec(t) ||
                /Merchant\s*[:\-]\s*([A-Za-z0-9 .&'’\-]{3,40})/i.exec(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]), wallet: 'BCA', type: 'out' };
      }
    },
    {
      name: 'BRI', test: /bri\.co\.id/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /(?:ke|di|pada)\s+([A-Z0-9 .&'’-]{3,40})/i.exec(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]), wallet: 'BRI', type: 'out' };
      }
    },
    {
      name: 'Mandiri', test: /bankmandiri\.co\.id/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /(?:ke|di)\s+([A-Z0-9 .&'’-]{3,40})/i.exec(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]), wallet: 'Mandiri', type: 'out' };
      }
    },
    {
      name: 'GoPay', test: /gopay|gojek/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /(?:Pembayaran|Bayar)\s+(?:ke\s+)?([A-Za-z0-9 .&'’-]{3,40})/i.exec(t);
        var isIn = /top.?up|isi saldo|masuk/i.test(t) && /berhasil/i.test(t) && !/pembayaran/i.test(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]) || 'GoPay', wallet: 'GoPay', type: isIn ? 'in' : 'out' };
      }
    },
    {
      name: 'OVO', test: /ovo\.id/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /(?:ke|di)\s+([A-Za-z0-9 .&'’-]{3,40})/i.exec(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]) || 'OVO', wallet: 'OVO', type: 'out' };
      }
    },
    {
      name: 'DANA', test: /dana\.id/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /(?:ke|di)\s+([A-Za-z0-9 .&'’-]{3,40})/i.exec(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]) || 'DANA', wallet: 'DANA', type: 'out' };
      }
    },
    {
      name: 'ShopeePay', test: /shopee/i, parse: function (t) {
        var amt = parseRp(t);
        var m = /(?:ke|di)\s+([A-Za-z0-9 .&'’-]{3,40})/i.exec(t);
        return { amount: amt, merchant: cleanMerchant(m && m[1]) || 'ShopeePay', wallet: 'ShopeePay', type: 'out' };
      }
    }
  ];

  function genericParse(t, from) {
    var amt = parseRp(t);
    // baris pertama yang mirip nama merchant (huruf + spasi, bukan angka semua)
    var merchant = '';
    var lines = t.split(/\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/Rp|IDR|berhasil|total|tanggal|jam|saldo/i.test(l)) continue;
      if (/^[A-Za-z][A-Za-z0-9 .&'’-]{2,40}$/.test(l)) { merchant = l; break; }
    }
    return { amount: amt, merchant: cleanMerchant(merchant), wallet: '', type: 'out', from: from };
  }

  function extractText(msg) {
    function walk(part) {
      if (!part) return '';
      if (part.mimeType === 'text/plain' && part.body && part.body.data) {
        return b64url(part.body.data);
      }
      if (part.parts) {
        for (var i = 0; i < part.parts.length; i++) {
          var r = walk(part.parts[i]);
          if (r) return r;
        }
      }
      return '';
    }
    var txt = walk(msg.payload) || '';
    if (!txt && msg.snippet) txt = msg.snippet;
    return txt;
  }
  function b64url(s) {
    try {
      s = s.replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      return decodeURIComponent(escape(atob(s)));
    } catch (e) { return ''; }
  }
  function header(msg, name) {
    var hs = (msg.payload && msg.payload.headers) || [];
    for (var i = 0; i < hs.length; i++) {
      if (hs[i].name.toLowerCase() === name.toLowerCase()) return hs[i].value || '';
    }
    return '';
  }

  function parseMessage(msg) {
    var from = header(msg, 'From');
    var subject = header(msg, 'Subject');
    // Parser jalan di BODY dulu — subjek sering mengandung kata yang sama
    // ("Transaksi QRIS Berhasil") dan bisa menipu regex merchant.
    var body = extractText(msg);
    var text = body || msg.snippet || '';
    var known = KNOWN_SENDERS.some(function (re) { return re.test(from); });
    var p = null;
    for (var i = 0; i < PARSERS.length; i++) {
      if (PARSERS[i].test.test(from) || PARSERS[i].test.test(subject)) { p = PARSERS[i]; break; }
    }
    var r = p ? p.parse(text) : genericParse(text, from);
    // fallback: kalau body kosong / tidak ada nominal, coba subjek + body
    if ((!r.amount && !r.merchant) && subject) {
      var r2 = p ? p.parse(subject + '\n' + text) : genericParse(subject + '\n' + text, from);
      if (r2.amount || r2.merchant) r = r2;
    }
    r.source = p ? p.name : 'Umum';
    r.from = from;
    r.subject = subject;
    r.date = msg.internalDate ? parseInt(msg.internalDate, 10) : Date.now();
    r.messageId = msg.id;
    // confidence: nominal + merchant + pengirim dikenal
    var score = 0;
    if (r.amount) score += 0.5;
    if (r.merchant) score += 0.3;
    if (known) score += 0.2;
    r.confidence = score;
    r.knownSender = known;
    r.paymentLike = isPaymentLike(from, subject, text, r.amount);
    return r;
  }

  /* ---------- sync ---------- */
  function sync(onProgress) {
    if (!configured()) return Promise.reject(new Error('Client ID belum diisi. Ikuti GOOGLE-SETUP.md dulu.'));
    var progress = onProgress || function () {};
    return AlfaDB.kvGet('gmail.seen').then(function (seen) {
      seen = seen || [];
      var seenSet = {};
      seen.forEach(function (id) { seenSet[id] = true; });
      return AlfaDB.kvGet('gmail.lastSync').then(function (lastSync) {
        var after = lastSync ? Math.floor(lastSync / 1000) : Math.floor(Date.now() / 1000) - 30 * 24 * 3600;
        // -category:promotions: newsletter/promo hampir selalu masuk tab
        // Promotions; email pembayaran (bank/e-wallet) tidak.
        var q = encodeURIComponent('(pembayaran OR berhasil OR transaksi OR QRIS OR transfer) -category:promotions after:' + after);
        progress('Mengambil daftar email pembayaran…');
        return api('/messages?maxResults=50&q=' + q).then(function (list) {
          var msgs = (list.messages || []).filter(function (m) { return !seenSet[m.id]; });
          progress('Memeriksa ' + msgs.length + ' email baru…');
          var results = [];
          var chain = Promise.resolve();
          msgs.forEach(function (m) {
            chain = chain.then(function () {
              return api('/messages/' + m.id + '?format=full').then(function (full) {
                results.push(parseMessage(full));
              }).catch(function () { /* lewati email yang gagal dibaca */ });
            });
          });
          return chain.then(function () {
            var added = [], drafts = [], skipped = 0;
            var saveChain = Promise.resolve();
            results.forEach(function (r) {
              saveChain = saveChain.then(function () {
                seen.push(r.messageId);
                // Bukan email pembayaran (newsletter, lamaran, promo):
                // lewati, tapi tetap tandai seen agar tidak diperiksa lagi.
                if (!r.paymentLike) { skipped++; return; }
                if (r.amount && r.confidence >= 0.8 && r.merchant) {
                  return AlfaDB.addTx({
                    amount: r.amount, type: r.type, cat: guessCat(r.merchant),
                    wallet: r.wallet || 'tunai', note: r.merchant + ' (Gmail)',
                    date: new Date(r.date).toISOString().slice(0, 10),
                    source: 'gmail', gmailId: r.messageId
                  }).then(function () { added.push(r); });
                } else if (r.amount || r.merchant) {
                  return AlfaDB.saveDraft({
                    amount: r.amount || 0, type: r.type || 'out',
                    merchant: r.merchant || '', wallet: r.wallet || '',
                    date: new Date(r.date).toISOString().slice(0, 10),
                    source: 'gmail', gmailId: r.messageId,
                    raw: (r.subject || '') + ' — ' + (r.from || ''),
                    confidence: r.confidence
                  }).then(function () { drafts.push(r); });
                }
              });
            });
            return saveChain.then(function () {
              var keep = seen.slice(-500);
              return AlfaDB.kvSet('gmail.seen', keep).then(function () {
                return AlfaDB.kvSet('gmail.lastSync', Date.now());
              }).then(function () {
                return { checked: msgs.length, added: added, drafts: drafts, skipped: skipped, results: results };
              });
            });
          });
        });
      });
    });
  }

  function guessCat(merchant) {
    var m = (merchant || '').toLowerCase();
    if (/kopi|coffee|senja|janji|jiwa|starbuck/i.test(m)) return 'kopi';
    if (/gojek|grab|ojek|taxi|kereta|bus|bensin|shell|pertamina/i.test(m)) return 'transport';
    if (/indomaret|alfamart|supermarket|hypermart|pasar/i.test(m)) return 'belanja';
    if (/pln|pdam|internet|wifi|telkom|listrik/i.test(m)) return 'tagihan';
    if (/pulsa|kuota|data/i.test(m)) return 'pulsa';
    return 'lainnya';
  }

  window.GmailSync = {
    configured: configured,
    sync: sync,
    parseMessage: parseMessage,   // diekspos untuk unit test
    isKnownSender: isKnownSender,
    hasPaymentWord: hasPaymentWord,
    isPaymentLike: isPaymentLike,
    signOut: function () { accessToken = null; }
  };
})();
