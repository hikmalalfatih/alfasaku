/* AlfaSaku — fitur Bisnis: cash flow barang & uang + margin keuntungan.
   Data lokal di IndexedDB kv 'bisnis-v1' (ikut backup kv yang sudah ada),
   tidak dikirim ke server.
   Produk: nama, stok awal, HPP/modal, harga jual, batas stok menipis.
   Entri: masuk (beli/restok), keluar (jual), biaya operasional.
   Stok = stok awal + masuk - keluar. Laba kotor jual = (harga - HPP) x qty. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rp(n) {
    var v = Math.round(Number(n) || 0);
    return (v < 0 ? '-Rp ' : 'Rp ') + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function num(v) { return Math.max(0, Math.round(Number(String(v || '').replace(/[^0-9]/g, '')) || 0)); }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  var data = { products: [], entries: [] };
  var period = 'month'; // month | all
  var editingEntryId = null;
  var editingProductId = null;
  var loaded = false;

  function load() {
    if (!window.AlfaDB) return Promise.resolve(data);
    return AlfaDB.kvGet('bisnis-v1').then(function (v) {
      if (v && Array.isArray(v.products) && Array.isArray(v.entries)) data = v;
      loaded = true;
      return data;
    }).catch(function () { loaded = true; return data; });
  }
  function save() {
    if (!window.AlfaDB) return Promise.resolve();
    return AlfaDB.kvSet('bisnis-v1', data);
  }
  function productById(id) {
    return data.products.filter(function (p) { return p.id === id; })[0] || null;
  }
  function stockOf(p) {
    var s = Number(p.stock0) || 0;
    data.entries.forEach(function (e) {
      if (e.productId !== p.id) return;
      if (e.type === 'masuk') s += Number(e.qty) || 0;
      if (e.type === 'keluar') s -= Number(e.qty) || 0;
    });
    return s;
  }
  function inPeriod(e) {
    if (period === 'all') return true;
    return String(e.date || '').slice(0, 7) === today().slice(0, 7);
  }
  function summary() {
    var s = { sales: 0, purchases: 0, costs: 0, gross: 0, qtyIn: 0, qtyOut: 0 };
    data.entries.filter(inPeriod).forEach(function (e) {
      var qty = Number(e.qty) || 0;
      if (e.type === 'keluar') {
        s.sales += qty * (Number(e.price) || 0);
        s.gross += qty * ((Number(e.price) || 0) - (Number(e.cost) || 0));
        s.qtyOut += qty;
      } else if (e.type === 'masuk') {
        s.purchases += qty * (Number(e.cost) || 0);
        s.qtyIn += qty;
      } else if (e.type === 'biaya') {
        s.costs += Number(e.amount) || 0;
      }
    });
    s.cashOut = s.purchases + s.costs;
    s.netCash = s.sales - s.cashOut;
    s.netProfit = s.gross - s.costs;
    s.margin = s.sales > 0 ? (s.gross / s.sales * 100) : 0;
    s.stockValue = data.products.reduce(function (a, p) {
      return a + Math.max(0, stockOf(p)) * (Number(p.hpp) || 0);
    }, 0);
    return s;
  }
  function productMargin(p) {
    var price = Number(p.price) || 0, hpp = Number(p.hpp) || 0;
    return price > 0 ? ((price - hpp) / price * 100) : 0;
  }

  function productOptions(selected) {
    if (!data.products.length) return '<option value="">Belum ada produk</option>';
    return data.products.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === selected ? ' selected' : '') + '>' +
        esc(p.name) + ' (stok ' + stockOf(p) + ')</option>';
    }).join('');
  }

  function render() {
    var box = document.getElementById('bisnis-box');
    if (!box) return;
    if (!loaded) {
      box.innerHTML = '<div class="card"><div class="muted small">Memuat data bisnis…</div></div>';
      load().then(render);
      return;
    }
    var s = summary();
    var low = data.products.filter(function (p) { return stockOf(p) <= (Number(p.low) || 0); });
    var productsHtml = data.products.length ? data.products.map(function (p) {
      var st = stockOf(p);
      var warn = st <= 0 ? '<span class="biz-warn">Habis</span>'
        : (st <= (Number(p.low) || 0) ? '<span class="biz-warn">Menipis</span>' : '');
      return '<div class="biz-row"><div class="biz-row-main"><strong>' + esc(p.name) + '</strong> ' + warn +
        '<span class="small muted" style="display:block">Stok ' + st + ' · HPP ' + rp(p.hpp) + ' · Jual ' + rp(p.price) +
        ' · Margin ' + productMargin(p).toFixed(1).replace('.', ',') + '% · Nilai stok ' + rp(Math.max(0, st) * (Number(p.hpp) || 0)) + '</span></div>' +
        '<span class="biz-actions"><button type="button" class="btn btn-ghost btn-sm" data-biz-edit-product="' + esc(p.id) + '">Edit</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-biz-del-product="' + esc(p.id) + '">Hapus</button></span></div>';
    }).join('') : '<p class="small muted" style="margin:0">Belum ada produk. Tambah produk pertama di bawah.</p>';

    var entries = data.entries.slice().sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)) || (b.at || 0) - (a.at || 0);
    });
    var historyHtml = entries.length ? entries.slice(0, 50).map(function (e) {
      var label, detail, amount;
      if (e.type === 'masuk') {
        label = 'Barang masuk'; detail = e.qty + ' × ' + esc(e.productName || '') + ' @ ' + rp(e.cost);
        amount = '-' + rp(e.qty * e.cost);
      } else if (e.type === 'keluar') {
        var laba = e.qty * ((Number(e.price) || 0) - (Number(e.cost) || 0));
        label = 'Penjualan'; detail = e.qty + ' × ' + esc(e.productName || '') + ' @ ' + rp(e.price) + ' · laba ' + rp(laba);
        amount = '+' + rp(e.qty * e.price);
      } else {
        label = 'Biaya'; detail = esc(e.note || 'Biaya operasional');
        amount = '-' + rp(e.amount);
      }
      return '<div class="biz-row"><div class="biz-row-main"><strong>' + label + '</strong>' +
        '<span class="small muted" style="display:block">' + esc(e.date || '') + ' · ' + detail + '</span></div>' +
        '<span class="biz-actions"><strong>' + amount + '</strong>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-biz-edit-entry="' + esc(e.id) + '">Edit</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-biz-del-entry="' + esc(e.id) + '">Hapus</button></span></div>';
    }).join('') : '<p class="small muted" style="margin:0">Belum ada transaksi bisnis.</p>';

    box.innerHTML =
      '<div class="seg" style="margin-bottom:12px">' +
      '<button type="button" data-biz-period="month" class="' + (period === 'month' ? 'on' : '') + '">Bulan ini</button>' +
      '<button type="button" data-biz-period="all" class="' + (period === 'all' ? 'on' : '') + '">Semua</button></div>' +

      '<div class="card card-dark"><div class="small muted">Arus kas bersih ' + (period === 'month' ? 'bulan ini' : '(semua)') + '</div>' +
      '<div class="hero-num" style="margin:6px 0 2px">' + rp(s.netCash) + '</div>' +
      '<div class="small">Uang masuk penjualan ' + rp(s.sales) + ' · Uang keluar ' + rp(s.cashOut) + '</div>' +
      '<div class="divider" style="background:#2C2C2E"></div>' +
      '<div class="dash-stats">' +
      '<div class="dash-stat"><div class="lab">Laba kotor</div><div class="val">' + rp(s.gross) + '</div></div>' +
      '<div class="dash-stat"><div class="lab">Margin keuntungan</div><div class="val">' + s.margin.toFixed(1).replace('.', ',') + '%</div></div>' +
      '<div class="dash-stat"><div class="lab">Biaya operasional</div><div class="val">' + rp(s.costs) + '</div></div>' +
      '<div class="dash-stat"><div class="lab">Laba bersih sederhana</div><div class="val">' + rp(s.netProfit) + '</div></div>' +
      '</div></div>' +

      '<h2>Cash flow barang</h2><div class="card">' +
      '<div class="row"><span class="muted">Barang masuk</span><strong>' + s.qtyIn + ' unit</strong></div>' +
      '<div class="row" style="margin-top:8px"><span class="muted">Barang keluar / terjual</span><strong>' + s.qtyOut + ' unit</strong></div>' +
      '<div class="row" style="margin-top:8px"><span class="muted">Pembelian stok (uang keluar)</span><strong>' + rp(s.purchases) + '</strong></div>' +
      '<div class="row" style="margin-top:8px"><span class="muted">Nilai stok tersisa (stok × HPP)</span><strong>' + rp(s.stockValue) + '</strong></div>' +
      (low.length ? '<p class="small" style="color:#d70015;font-weight:750;margin:12px 0 0">Stok menipis/habis: ' +
        low.map(function (p) { return esc(p.name) + ' (' + stockOf(p) + ')'; }).join(', ') + '</p>' : '') +
      '</div>' +

      '<h2>Produk &amp; stok</h2><div class="card">' + productsHtml + '</div>' +

      '<h2>' + (editingProductId ? 'Edit produk' : 'Tambah produk') + '</h2>' +
      '<form class="card" id="biz-product-form">' +
      '<div class="field"><label>Nama produk</label><input id="biz-p-name" class="input" maxlength="60" placeholder="Misal: Kopi bubuk 200g"></div>' +
      '<div class="grid-2"><div class="field"><label>Stok awal</label><input id="biz-p-stock" class="input" inputmode="numeric" placeholder="0"></div>' +
      '<div class="field"><label>Batas stok menipis</label><input id="biz-p-low" class="input" inputmode="numeric" placeholder="5"></div></div>' +
      '<div class="grid-2"><div class="field"><label>Harga modal / HPP per unit (Rp)</label><input id="biz-p-hpp" class="input" inputmode="numeric" placeholder="Misal: 15000"></div>' +
      '<div class="field"><label>Harga jual per unit (Rp)</label><input id="biz-p-price" class="input" inputmode="numeric" placeholder="Misal: 25000"></div></div>' +
      '<button type="submit" class="btn btn-block">' + (editingProductId ? 'Simpan perubahan produk' : 'Tambah produk') + '</button>' +
      (editingProductId ? '<button type="button" class="btn btn-ghost btn-block" id="biz-p-cancel" style="margin-top:8px">Batal edit</button>' : '') +
      '</form>' +

      '<h2>' + (editingEntryId ? 'Edit transaksi bisnis' : 'Catat transaksi bisnis') + '</h2>' +
      '<form class="card" id="biz-entry-form">' +
      '<div class="field"><label>Jenis</label><div class="seg" id="biz-e-type">' +
      '<button type="button" data-type="masuk">Barang masuk</button>' +
      '<button type="button" data-type="keluar" class="on">Penjualan</button>' +
      '<button type="button" data-type="biaya">Biaya</button></div></div>' +
      '<div id="biz-e-product-wrap"><div class="field"><label>Produk</label><select id="biz-e-product" class="input">' + productOptions() + '</select></div>' +
      '<div class="grid-2"><div class="field"><label>Jumlah unit</label><input id="biz-e-qty" class="input" inputmode="numeric" placeholder="1"></div>' +
      '<div class="field"><label id="biz-e-unit-label">Harga jual per unit (Rp)</label><input id="biz-e-unit" class="input" inputmode="numeric" placeholder="Kosongkan = harga produk"></div></div></div>' +
      '<div id="biz-e-cost-wrap" hidden><div class="field"><label>Nominal biaya (Rp)</label><input id="biz-e-amount" class="input" inputmode="numeric" placeholder="Misal: 50000"></div>' +
      '<div class="field"><label>Keterangan biaya</label><input id="biz-e-note" class="input" maxlength="80" placeholder="Misal: ongkir, kemasan, sewa"></div></div>' +
      '<div class="field"><label>Tanggal</label><input id="biz-e-date" class="input" type="date" value="' + today() + '"></div>' +
      '<p class="small" id="biz-status" style="color:#d70015;min-height:18px;margin:0 0 8px"></p>' +
      '<button type="submit" class="btn btn-block">' + (editingEntryId ? 'Simpan perubahan' : 'Catat') + '</button>' +
      (editingEntryId ? '<button type="button" class="btn btn-ghost btn-block" id="biz-e-cancel" style="margin-top:8px">Batal edit</button>' : '') +
      '</form>' +

      '<h2>Riwayat bisnis</h2><div class="card">' + historyHtml + '</div>' +
      '<p class="small muted" style="margin-top:10px">Data bisnis tersimpan lokal di perangkat ini dan ikut backup AlfaSaku. Hapus/edit entri akan mengoreksi stok dan angka ringkasan.</p>';

    bind(box);
  }

  function status(msg) {
    var el = document.getElementById('biz-status');
    if (el) el.textContent = msg || '';
  }

  function bind(box) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-biz-period]'), function (b) {
      b.addEventListener('click', function () { period = b.dataset.bizPeriod; render(); });
    });

    var pForm = document.getElementById('biz-product-form');
    if (editingProductId) {
      var ep = productById(editingProductId);
      if (ep) {
        document.getElementById('biz-p-name').value = ep.name;
        document.getElementById('biz-p-stock').value = ep.stock0;
        document.getElementById('biz-p-low').value = ep.low;
        document.getElementById('biz-p-hpp').value = ep.hpp;
        document.getElementById('biz-p-price').value = ep.price;
      }
      var pc = document.getElementById('biz-p-cancel');
      if (pc) pc.addEventListener('click', function () { editingProductId = null; render(); });
    }
    pForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = document.getElementById('biz-p-name').value.trim();
      if (!name) { status('Isi nama produk dulu.'); return; }
      var vals = {
        name: name,
        stock0: num(document.getElementById('biz-p-stock').value),
        low: num(document.getElementById('biz-p-low').value),
        hpp: num(document.getElementById('biz-p-hpp').value),
        price: num(document.getElementById('biz-p-price').value)
      };
      if (editingProductId) {
        var p = productById(editingProductId);
        if (p) Object.assign(p, vals);
        editingProductId = null;
      } else {
        vals.id = uid('prod');
        data.products.push(vals);
      }
      save().then(render);
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-biz-edit-product]'), function (b) {
      b.addEventListener('click', function () { editingProductId = b.dataset.bizEditProduct; render(); window.scrollTo(0, document.body.scrollHeight); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-biz-del-product]'), function (b) {
      b.addEventListener('click', function () {
        var p = productById(b.dataset.bizDelProduct);
        if (!p) return;
        if (!confirm('Hapus produk "' + p.name + '"? Riwayat transaksinya tetap tampil, stoknya hilang dari daftar.')) return;
        data.products = data.products.filter(function (x) { return x.id !== p.id; });
        save().then(render);
      });
    });

    var type = 'keluar';
    var typeSeg = document.getElementById('biz-e-type');
    function setType(t) {
      type = t;
      Array.prototype.forEach.call(typeSeg.querySelectorAll('button'), function (b) {
        b.classList.toggle('on', b.dataset.type === t);
      });
      document.getElementById('biz-e-product-wrap').hidden = t === 'biaya';
      document.getElementById('biz-e-cost-wrap').hidden = t !== 'biaya';
      document.getElementById('biz-e-unit-label').textContent =
        t === 'masuk' ? 'Modal per unit (Rp)' : 'Harga jual per unit (Rp)';
    }
    Array.prototype.forEach.call(typeSeg.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () { setType(b.dataset.type); });
    });

    if (editingEntryId) {
      var ee = data.entries.filter(function (x) { return x.id === editingEntryId; })[0];
      if (ee) {
        setType(ee.type);
        if (ee.productId) document.getElementById('biz-e-product').value = ee.productId;
        document.getElementById('biz-e-qty').value = ee.qty || '';
        document.getElementById('biz-e-unit').value = ee.type === 'masuk' ? ee.cost : ee.price;
        document.getElementById('biz-e-amount').value = ee.amount || '';
        document.getElementById('biz-e-note').value = ee.note || '';
        document.getElementById('biz-e-date').value = ee.date || today();
      }
      var ec = document.getElementById('biz-e-cancel');
      if (ec) ec.addEventListener('click', function () { editingEntryId = null; render(); });
    }

    document.getElementById('biz-entry-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var date = document.getElementById('biz-e-date').value || today();
      var entry = editingEntryId
        ? data.entries.filter(function (x) { return x.id === editingEntryId; })[0]
        : { id: uid('biz'), at: Date.now() };
      if (!entry) { editingEntryId = null; render(); return; }
      var old = JSON.parse(JSON.stringify(entry));
      entry.type = type;
      entry.date = date;
      if (type === 'biaya') {
        entry.amount = num(document.getElementById('biz-e-amount').value);
        entry.note = document.getElementById('biz-e-note').value.trim();
        entry.productId = null; entry.productName = ''; entry.qty = 0; entry.cost = 0; entry.price = 0;
        if (!entry.amount) { status('Isi nominal biayanya dulu.'); return; }
      } else {
        var p = productById(document.getElementById('biz-e-product').value);
        if (!p) { status('Tambah produk dulu, baru catat barang masuk/penjualan.'); return; }
        var qty = num(document.getElementById('biz-e-qty').value);
        if (!qty) { status('Isi jumlah unitnya dulu.'); return; }
        var unit = num(document.getElementById('biz-e-unit').value);
        entry.productId = p.id;
        entry.productName = p.name;
        entry.qty = qty;
        entry.amount = 0;
        entry.note = '';
        if (type === 'masuk') {
          entry.cost = unit || Number(p.hpp) || 0;
          entry.price = 0;
          if (!entry.cost) { status('Isi modal per unit, atau isi HPP produk dulu.'); return; }
          p.hpp = entry.cost; // HPP mengikuti pembelian terakhir
        } else {
          entry.price = unit || Number(p.price) || 0;
          entry.cost = Number(p.hpp) || 0;
          if (!entry.price) { status('Isi harga jual per unit, atau isi harga jual produk dulu.'); return; }
          // Cek stok: saat edit, entri lama tidak dihitung dua kali.
          var available = stockOf(p) + (editingEntryId && old.type === 'keluar' && old.productId === p.id ? (Number(old.qty) || 0) : 0);
          if (qty > available) {
            status('Stok ' + p.name + ' cuma ' + available + ', tidak cukup untuk jual ' + qty + '. Catat barang masuk dulu.');
            return;
          }
        }
      }
      if (!editingEntryId) data.entries.push(entry);
      editingEntryId = null;
      save().then(render);
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-biz-edit-entry]'), function (b) {
      b.addEventListener('click', function () { editingEntryId = b.dataset.bizEditEntry; render(); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-biz-del-entry]'), function (b) {
      b.addEventListener('click', function () {
        if (!confirm('Hapus entri ini? Stok dan angka ringkasan ikut terkoreksi.')) return;
        data.entries = data.entries.filter(function (x) { return x.id !== b.dataset.bizDelEntry; });
        if (editingEntryId === b.dataset.bizDelEntry) editingEntryId = null;
        save().then(render);
      });
    });
  }

  window.AlfaBisnis = { render: render };
})();
