/* Unit test share-lib.js (logika share_target) — multipart palsu, tanpa browser.
   Jalankan: node qa/test-share-lib.js (Node 18+; butuh global FormData/File). */
'use strict';
var assert = require('assert');
var ShareLib = require('../share-lib.js');

var passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log('PASS -', name);
}

/* pickLabel: judul > teks > nama file */
ok('pickLabel pakai title dulu', ShareLib.pickLabel('Toko A', 'teks', 'f.png') === 'Toko A');
ok('pickLabel fallback ke text', ShareLib.pickLabel('', 'teks kiriman', 'f.png') === 'teks kiriman');
ok('pickLabel fallback ke filename', ShareLib.pickLabel('', '', 'struk.png') === 'struk.png');
ok('pickLabel fallback ke "Struk"', ShareLib.pickLabel('', '', '') === 'Struk');

/* buildDraft: struktur draft share */
var d = ShareLib.buildDraft({ name: 'struk.png', type: 'image/png', size: 1234 }, 'Struk QA');
ok('buildDraft id berawalan dr_', d.id.indexOf('dr_') === 0);
ok('buildDraft source=share', d.source === 'share');
ok('buildDraft amount 0 (belum yakin)', d.amount === 0);
ok('buildDraft merchant = label', d.merchant === 'Struk QA');
ok('buildDraft tanggal hari ini', d.date === new Date().toISOString().slice(0, 10));

/* extractFiles: FormData multipart palsu (2 file + title + text) */
if (typeof FormData !== 'undefined' && typeof File !== 'undefined') {
  var fd = new FormData();
  fd.append('files', new File(['isi-png-palsu'], 'struk.png', { type: 'image/png' }));
  fd.append('files', new File(['isi-pdf-palsu'], 'nota.pdf', { type: 'application/pdf' }));
  fd.append('files', new File([], 'kosong.png', { type: 'image/png' })); // size 0 -> diabaikan
  fd.append('title', 'Judul Share QA');
  fd.append('text', 'Teks Share QA');
  var out = ShareLib.extractFiles(fd);
  ok('extractFiles ambil 2 file (file kosong diabaikan)', out.files.length === 2);
  ok('extractFiles nama file pertama benar', out.files[0].name === 'struk.png');
  ok('extractFiles tipe PDF kedua benar', out.files[1].type === 'application/pdf');
  ok('extractFiles title terbaca', out.title === 'Judul Share QA');
  ok('extractFiles text terbaca', out.text === 'Teks Share QA');
  /* label + draft dari hasil extract */
  var label = ShareLib.pickLabel(out.title, out.text, out.files[0].name);
  ok('label dari title hasil extract', label === 'Judul Share QA');
  var d2 = ShareLib.buildDraft(out.files[1], label);
  ok('draft dari file PDF tetap dibuat', d2.source === 'share' && d2.merchant === 'Judul Share QA');
} else {
  console.log('SKIP - extractFiles (Node ini tanpa FormData/File global)');
}

console.log('\nSemua unit test share-lib lulus: ' + passed + ' cek.');
