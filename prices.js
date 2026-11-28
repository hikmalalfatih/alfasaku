/* ============================================================
   DOMPET MALEY — Harga pasar live (CoinGecko, read-only)
   - Satu-satunya bagian aplikasi yang menyentuh internet:
     mengambil harga pasar publik, TIDAK mengirim data apa pun.
   - Data pengguna tetap 100% lokal (IndexedDB); harga hanya
     dipakai menghitung nilai aset, lalu disimpan sebagai angka.
   - Sumber: api.coingecko.com (gratis, tanpa API key).
     Emas diwakili PAXG (token emas 1 troy ounce) sebagai patokan
     harga emas dunia — BUKAN harga Antam (ada selisih premium).
   - Cache 10 menit di kv (prices.last) supaya offline tetap
     menampilkan harga terakhir; gagal fetch = pakai cache lama,
     bukan error.
   ============================================================ */
(function () {
  'use strict';

  var API = 'https://api.coingecko.com/api/v3/simple/price';
  var TTL = 10 * 60 * 1000; // 10 menit
  var CACHE_KEY = 'prices.last';

  var SYMBOLS = {
    BTC: { id: 'bitcoin', name: 'Bitcoin', kind: 'kripto' },
    ETH: { id: 'ethereum', name: 'Ethereum', kind: 'kripto' },
    SOL: { id: 'solana', name: 'Solana', kind: 'kripto' },
    USDT: { id: 'tether', name: 'Tether (USDT)', kind: 'kripto' },
    PAXG: { id: 'pax-gold', name: 'Emas (PAXG)', kind: 'emas' }
  };

  var cache = null; // { at: ms, prices: { SYM: { idr: n, chg: n|null } } }
  var inflight = null;

  function ids() {
    return Object.keys(SYMBOLS).map(function (s) { return SYMBOLS[s].id; }).join(',');
  }

  function normalize(raw) {
    var out = {};
    Object.keys(SYMBOLS).forEach(function (sym) {
      var row = raw && raw[SYMBOLS[sym].id];
      if (row && typeof row.idr === 'number') {
        out[sym] = { idr: row.idr, chg: (typeof row.idr_24h_change === 'number' ? row.idr_24h_change : null) };
      }
    });
    return out;
  }

  function loadCache() {
    if (cache) return Promise.resolve(cache);
    return AlfaDB.kvGet(CACHE_KEY).then(function (v) {
      if (v && typeof v === 'object' && v.prices) cache = v;
      return cache;
    }).catch(function () { return cache; });
  }

  function fetchLive() {
    if (inflight) return inflight;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    if (ctrl) timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 8000);
    var url = API + '?ids=' + encodeURIComponent(ids()) + '&vs_currencies=idr&include_24hr_change=true';
    inflight = fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error('CoinGecko ' + r.status);
        return r.json();
      })
      .then(function (raw) {
        var prices = normalize(raw);
        if (!Object.keys(prices).length) throw new Error('CoinGecko mengembalikan harga kosong.');
        cache = { at: Date.now(), prices: prices };
        return AlfaDB.kvSet(CACHE_KEY, cache).then(function () { return cache; });
      })
      .catch(function (e) { inflight = null; throw e; });
    inflight.then(function () { inflight = null; }, function () { inflight = null; });
    return inflight;
  }

  // Ambil harga: cache segar dulu, fetch bila kadaluarsa/dipaksa.
  // Bila fetch gagal dan ada cache lama, kembalikan cache lama (stale).
  // Hanya reject bila tidak ada harga sama sekali.
  function getPrices(opts) {
    var force = !!(opts && opts.force);
    return loadCache().then(function () {
      var fresh = cache && (Date.now() - cache.at) < TTL;
      if (fresh && !force) return { prices: cache.prices, at: cache.at, stale: false, fromCache: true };
      return fetchLive().then(function (c) {
        return { prices: c.prices, at: c.at, stale: false, fromCache: false };
      }).catch(function () {
        if (cache) return { prices: cache.prices, at: cache.at, stale: true, fromCache: true };
        throw new Error('Harga pasar belum bisa diambil. Periksa internet, lalu coba lagi.');
      });
    });
  }

  function priceFor(sym) {
    return (cache && cache.prices && cache.prices[sym]) || null;
  }

  function cacheAt() { return cache ? cache.at : null; }

  function fmtQty(qty) {
    var n = Number(qty) || 0;
    var s = n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('.', ',');
  }

  window.MarketPrices = {
    SYMBOLS: SYMBOLS,
    getPrices: getPrices,
    priceFor: priceFor,
    cacheAt: cacheAt,
    fmtQty: fmtQty
  };
})();
