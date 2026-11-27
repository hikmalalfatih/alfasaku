"""QA AlfaSaku: console errors, manifest, SW, fitur V1, screenshot."""
import asyncio, json, sys, os
from playwright.async_api import async_playwright

BASE = os.environ.get('QA_BASE', 'http://localhost:8000').rstrip('/')
OUT = os.path.expanduser('~/workspace/alfasaku/qa')
os.makedirs(OUT, exist_ok=True)
results = []

def check(name, ok, detail=''):
    results.append({'test': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS' if ok else 'FAIL'), '-', name, ('| ' + str(detail)[:200] if detail else ''))

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        # ---------- DESKTOP ----------
        page = await browser.new_page(viewport={'width': 1280, 'height': 900})
        errors, failed_req = [], []
        page.on('console', lambda m: errors.append(m.text) if m.type in ('error',) else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('requestfailed', lambda r: failed_req.append(r.url + ' ' + str(r.failure)))

        await page.goto(BASE + '/app', wait_until='networkidle')
        await page.wait_for_timeout(1200)

        check('no console/page errors', not errors, '; '.join(errors)[:300])
        check('no failed requests', not failed_req, '; '.join(failed_req)[:300])

        # manifest
        man = await (await page.request.get(BASE + '/manifest.webmanifest')).json()
        check('manifest name AlfaSaku', man.get('name') == 'AlfaSaku', man.get('name'))
        check('manifest display standalone', man.get('display') == 'standalone')
        check('manifest shortcuts=3', len(man.get('shortcuts', [])) == 3)
        check('manifest share_target POST', (man.get('share_target') or {}).get('method') == 'POST')
        check('manifest icons 192/512/maskable', len(man.get('icons', [])) == 3)

        # service worker
        reg = await page.evaluate("navigator.serviceWorker.getRegistration().then(r => r ? r.scope : null)")
        check('service worker registered', bool(reg), reg)
        sw_state = await page.evaluate("navigator.serviceWorker.getRegistration().then(async r => r ? (await r.update().catch(()=>null), r.active ? r.active.state : 'no-active') : 'none')")
        check('service worker active', sw_state == 'activated', sw_state)

        # ---------- landing di / (bukan langsung app) ----------
        await page.goto(BASE + '/', wait_until='networkidle')
        await page.wait_for_timeout(600)
        hero = await page.inner_text('.hero h1')
        check('landing hero kalimat hasil (kata sendiri)', 'Kamu bayar' in hero and 'AlfaSaku yang mencatat' in hero, hero.replace('\n', ' '))
        cta = await page.get_attribute('.hero-cta a.btn-lg', 'href')
        check('CTA Mulai gratis ke /app', cta in ('app/', '/app'), cta)
        for sec in ['fitur', 'privasi', 'harga']:
            present = await page.evaluate("!!document.querySelector('#" + sec + "')")
            check('landing seksi #' + sec + ' ada', present)
        menu = await page.evaluate("!!document.querySelector('.landing-menu a[href=\"#harga\"]')")
        check('landing menu header ada', menu)
        # /app memuat aplikasi (bukan landing)
        await page.goto(BASE + '/app', wait_until='networkidle')
        await page.wait_for_timeout(800)
        has_app = await page.evaluate("!!document.querySelector('#view-dashboard')")
        check('/app memuat aplikasi', has_app)

        # app name dari config
        title = await page.title()
        check('title pakai APP_NAME', 'AlfaSaku' in title, title)

        # Gmail section tanpa Client ID
        await page.click('button[data-view="settings"]')
        await page.wait_for_timeout(400)
        gtxt = await page.inner_text('#gmail-status')
        dis = await page.is_disabled('#btn-gmail-sync')
        check('gmail tanpa Client ID tampil status (bukan error)', 'belum diatur' in gtxt.lower(), gtxt[:120])
        check('tombol sync disabled tanpa Client ID', dis)

        # ---------- tambah transaksi ----------
        await page.click('button[data-view="dashboard"]')
        await page.wait_for_timeout(300)
        await page.click('#fab-add')
        await page.wait_for_timeout(300)
        await page.fill('#add-amount', '25000')
        await page.click('#add-cats .chip[data-cat="kopi"]')  # pilih by id (IndexedDB getAll urut abjad, bukan urutan seed)
        await page.click('#add-wallets .chip[data-wallet="tunai"]')
        await page.fill('#add-note', 'Kopi Senja QA')
        # lampirkan struk (PNG 1x1)
        png = '/tmp/qa-receipt.png'
        import base64
        open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
        await page.set_input_files('#add-receipt', png)
        await page.click('#add-form button[type="submit"]')
        await page.wait_for_timeout(800)
        dash = await page.inner_text('#dash-out')
        check('tambah transaksi 25rb tampil di dashboard', '25.000' in dash, dash)
        n_tx = await page.evaluate("AlfaDB.allTx().then(t => t.length)")
        check('transaksi tersimpan di IndexedDB', n_tx >= 1, n_tx)
        rc = await page.evaluate("AlfaDB.allTx().then(ts => ts[0].id).then(id => AlfaDB.getReceipt(id).then(r => r ? r.blob.size : 0))")
        check('foto struk tersimpan di IndexedDB', rc > 0, rc)

        # tambah pemasukan + pengeluaran lain untuk grafik
        await page.evaluate("""async () => {
          const d = new Date(); const m = d.toISOString().slice(0,7);
          await AlfaDB.addTx({amount: 8500000, type:'in', cat:'gaji', wallet:'bca', note:'Gaji QA', date: d.toISOString().slice(0,10)});
          await AlfaDB.addTx({amount: 22000, type:'out', cat:'makan', wallet:'tunai', note:'Nasi goreng QA', date: d.toISOString().slice(0,10)});
          await AlfaDB.addTx({amount: 50000, type:'out', cat:'transport', wallet:'gopay', note:'Ojek QA', date: new Date(d.getTime()-86400000).toISOString().slice(0,10)});
        }""")
        await page.evaluate("AlfaApp.loadAll().then(() => AlfaApp.renderAll())")
        await page.wait_for_timeout(500)

        # ---------- anggaran ----------
        await page.click('button[data-view="budget"]')
        await page.wait_for_timeout(300)
        await page.fill('#budget-amount', '3000000')
        await page.click('#budget-form button[type="submit"]')
        await page.wait_for_timeout(500)
        bcur = await page.inner_text('#budget-current')
        check('anggaran tersimpan 3jt', '3.000.000' in bcur, bcur)
        await page.click('button[data-view="dashboard"]')
        await page.wait_for_timeout(500)
        btxt = await page.inner_text('#dash-budget')
        check('sisa aman per hari tampil', 'Sisa aman per hari' in btxt and '/ hari' in btxt, btxt[:160])

        # ---------- grafik ----------
        bars = await page.evaluate("document.querySelector('#chart-daily')._bars ? document.querySelector('#chart-daily')._bars.length : 0")
        check('grafik harian tergambar (bars = hari dlm bulan)', bars >= 28, bars)
        # ketuk batang hari ini (posisi canvas asli, bukan tebak koordinat)
        box = await page.evaluate("(() => { const r = document.querySelector('#chart-daily').getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; })()")
        await page.mouse.click(box['x'] + box['w'] * 0.9, box['y'] + box['h'] * 0.5)
        await page.wait_for_timeout(400)
        dd = await page.inner_text('#day-detail')
        check('ketuk hari tampilkan detail', 'Kopi Senja QA' in dd or 'Nasi goreng QA' in dd, dd[:120])
        catb = await page.inner_text('#cat-bars')
        check('grafik per kategori tampil', 'Kopi' in catb, catb[:120])

        # ---------- transaksi list / edit / hapus ----------
        await page.click('button[data-view="tx"]')
        await page.wait_for_timeout(400)
        await page.fill('#tx-search', 'Kopi Senja')
        await page.wait_for_timeout(300)
        lst = await page.inner_text('#tx-list')
        check('cari transaksi bekerja', 'Kopi Senja QA' in lst, lst[:100])
        await page.fill('#tx-search', '')
        await page.wait_for_timeout(300)
        await page.click('#tx-list .tx:has-text("Kopi Senja QA")')
        await page.wait_for_timeout(400)
        sheet_on = await page.evaluate("document.querySelector('#sheet').classList.contains('on')")
        check('sheet edit transaksi terbuka', sheet_on)
        rec_img = await page.evaluate("!!document.querySelector('#ed-receipt img')")
        check('struk tampil di sheet edit', rec_img)
        await page.keyboard.press('Escape')
        await page.evaluate("document.querySelector('#sheet').classList.remove('on'); document.querySelector('#sheet-backdrop').classList.remove('on');")

        # ---------- export CSV ----------
        await page.click('button[data-view="settings"]')
        await page.wait_for_timeout(300)
        async with page.expect_download() as dl_info:
            await page.click('#btn-export')
        dl = await dl_info.value
        path = os.path.join(OUT, 'qa-export.csv')
        await dl.save_as(path)
        csv = open(path, encoding='utf-8').read()
        check('export CSV keluar + berisi transaksi', 'Kopi Senja QA' in csv and '"tanggal"' in csv, csv[:120].replace('\n', ' | '))

        # ---------- impor CSV ----------
        imp = os.path.join(OUT, 'qa-import.csv')
        open(imp, 'w', encoding='utf-8').write('tanggal,tipe,kategori,dompet,nominal,catatan\n2026-11-27,out,Kopi,Tunai,15000,"Kopi Impor QA"\n')
        await page.set_input_files('#import-file', imp)
        await page.wait_for_timeout(800)
        n2 = await page.evaluate("AlfaDB.allTx().then(t => t.filter(x => (x.note||'').includes('Kopi Impor QA')).length)")
        check('impor CSV menambah transaksi', n2 == 1, n2)

        # ---------- draft ----------
        await page.evaluate("AlfaDB.saveDraft({amount: 30000, type:'out', merchant:'Draft QA', wallet:'', date:'2026-11-27', source:'gmail', raw:'test', confidence:0.5})")
        await page.evaluate("AlfaApp.loadAll().then(() => AlfaApp.renderAll())")
        await page.wait_for_timeout(400)
        badge = await page.inner_text('#draft-count')
        check('badge draft muncul', '(1)' in badge, badge)
        await page.click('button[data-view="tx"]')
        await page.wait_for_timeout(300)
        await page.click('#tx-type button[data-type="drafts"]')
        await page.wait_for_timeout(400)
        dl2 = await page.inner_text('#tx-list')
        check('draft tampil di tab Draft', 'Draft QA' in dl2, dl2[:120])

        # ---------- share_target via service worker (POST /share) ----------
        await page.goto(BASE + '/app', wait_until='networkidle')
        await page.wait_for_timeout(800)
        share_res = await page.evaluate("""async () => {
          const fd = new FormData();
          fd.append('files', new Blob(['fake-png-bytes'], {type: 'image/png'}), 'struk-share-qa.png');
          fd.append('title', 'Struk Share QA');
          // ikut redirect (POST -> 303 -> GET /app/); cek rantai redirect sampai tujuan
          const r = await fetch(new URL('../share', location.href).href, {method: 'POST', body: fd});
          return {status: r.status, url: r.url};
        }""")
        check('share SW: POST /share redirect ke /app/ (303 diikuti)', share_res['status'] == 200 and share_res['url'].rstrip('/').endswith('/app'), json.dumps(share_res))
        await page.wait_for_timeout(1000)
        nshare = await page.evaluate("AlfaDB.allDrafts().then(ds => ds.filter(d => d.source === 'share').length)")
        check('share SW: draft dari share tersimpan', nshare >= 1, nshare)
        rcshare = await page.evaluate("AlfaDB.allDrafts().then(ds => ds.find(d => d.source === 'share')).then(d => d ? AlfaDB.getReceipt(d.id).then(r => r ? r.blob.size : 0) : 0)")
        check('share SW: file struk tersimpan sebagai receipt', rcshare > 0, rcshare)
        # struk draft ikut pindah saat dikonfirmasi
        await page.evaluate("""async () => {
          const ds = await AlfaDB.allDrafts();
          const d = ds.find(x => x.source === 'share');
          d.amount = 18000;
          await AlfaDB.saveDraft(d);
        }""")
        await page.click('button[data-view="tx"]')
        await page.wait_for_timeout(300)
        await page.click('#tx-type button[data-type="drafts"]')
        await page.wait_for_timeout(400)
        await page.click('#tx-list .card:has-text("Struk Share QA") button[data-draft-ok]')
        await page.wait_for_timeout(800)
        moved = await page.evaluate("AlfaDB.allTx().then(ts => ts.find(t => (t.note||'').includes('Struk Share QA'))).then(t => t ? AlfaDB.getReceipt(t.id).then(r => r ? r.blob.size : 0) : 0)")
        check('share SW: struk ikut pindah ke transaksi saat draft dikonfirmasi', moved > 0, moved)

        # ---------- parser Gmail (unit, tanpa login) ----------
        pres = await page.evaluate("""() => {
          const fake = { id:'m1', internalDate: String(Date.now()),
            payload: { headers: [
              {name:'From', value:'BCA <notifikasi@bca.co.id>'},
              {name:'Subject', value:'Transaksi QRIS Berhasil'} ],
              parts: [{mimeType:'text/plain', body:{data: btoa(unescape(encodeURIComponent('Pembayaran QRIS ke KOPI SENJA sebesar Rp 25.000 berhasil.')))}}] } };
          const r = GmailSync.parseMessage(fake);
          return {amount: r.amount, merchant: r.merchant, wallet: r.wallet, conf: r.confidence};
        }""")
        check('parser BCA ekstrak nominal+merchant', pres['amount'] == 25000 and 'KOPI SENJA' in (pres['merchant'] or ''), json.dumps(pres))

        # ---------- screenshot desktop ----------
        await page.goto(BASE + '/index.html', wait_until='networkidle')
        await page.wait_for_timeout(1200)  # animasi hero + count-up selesai
        await page.screenshot(path=os.path.join(OUT, 'qa-landing-desktop.png'))
        await page.goto(BASE + '/app', wait_until='networkidle')
        await page.wait_for_timeout(800)
        await page.click('button[data-view="dashboard"]')
        await page.wait_for_timeout(500)
        await page.screenshot(path=os.path.join(OUT, 'qa-app-desktop.png'))

        # ---------- MOBILE ----------
        m = await browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        merrs = []
        m.on('pageerror', lambda e: merrs.append(str(e)))
        m.on('console', lambda mm: merrs.append(mm.text) if mm.type == 'error' else None)
        await m.goto(BASE + '/app', wait_until='networkidle')
        await m.wait_for_timeout(1000)
        check('mobile: tanpa page/console error', not merrs, '; '.join(merrs)[:200])
        await m.screenshot(path=os.path.join(OUT, 'qa-app-mobile.png'))
        await m.goto(BASE + '/index.html', wait_until='networkidle')
        await m.wait_for_timeout(1200)  # animasi hero + count-up selesai
        await m.screenshot(path=os.path.join(OUT, 'qa-landing-mobile.png'))

        await browser.close()

    fails = [r for r in results if not r['ok']]
    print('\n==== RINGKASAN: %d/%d lulus ====' % (len(results) - len(fails), len(results)))
    for f in fails:
        print('GAGAL:', f['test'], '|', f['detail'])
    json.dump(results, open(os.path.join(OUT, 'qa-results.json'), 'w'), indent=2, ensure_ascii=False)
    sys.exit(1 if fails else 0)

asyncio.run(main())
