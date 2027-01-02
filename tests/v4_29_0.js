// Browser-Test für v4.29.0: App auf dem Gerät gespeichert, Update nur per Knopfdruck. Start: node tests/v4_29_0.js [Bilderordner]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { testBetrag, testSetzen, inSeite } = require('./hilfen');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const daten = JSON.parse(fs.readFileSync(path.join(__dirname, 'testdaten.json'), 'utf8')).data;
const V = /<title>Gehaltsplaner Pro v([0-9.]+) /.exec(html)[1];
const mit = v => html.replace(`<title>Gehaltsplaner Pro v${V} `, `<title>Gehaltsplaner Pro v${v} `);
const N1 = V + '.1', N2 = V + '.2', N3 = V + '.3';
const shots = process.argv[2], ok = t => console.log('ok  ' + t);

(async () => {
  let served = mit('4.28.0').replace('storeRunningApp();   // v4.29.0', ''), modus = 'ok', chartAbrufe = 0;
  const srv = http.createServer((q, r) => {
    const u = q.url.split('?')[0];
    if (modus === 'weg') return q.socket.destroy();
    if (u === '/app/sw.js') { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('cache-control', 'max-age=600');   // wie GitHub Pages
    if (u === '/app/Index.html') return r.end('<title>ALT</title>');
    r.end(modus === 'halb' ? served.slice(0, 400000) : served);
  }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/app/';
  const browser = await chromium.launch(require('./hilfen').ohneInternet);
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
    await inSeite(ctx);
    await ctx.route(u => !u.href.startsWith(url), r => {
      if (modus !== 'weg' && r.request().url().includes('Chart.js')) { chartAbrufe++; return r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'window.Chart = class { static echt = true; destroy() {} };' }); }
      return r.abort();
    });
    const p = await ctx.newPage(), errs = [], dialoge = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => { dialoge.push(d.message()); d.accept(); });
    const version = async () => /v([0-9.]+) /.exec(await p.title())[1];
    const gespeichert = () => p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent));
    const stand = () => p.evaluate(() => localStorage.getItem('gehaltsplaner_daten'));
    const installieren = async () => { await p.click('#appUpdateBannerBtn'); await p.click('#cloudConfirmOk'); };

    // 1. Umstieg von 4.28.0: läuft noch wie bisher, danach ist die App gespeichert
    await p.goto(url);
    await p.evaluate(d => { localStorage.setItem('haushaltsbuch_multiuser', JSON.stringify(d)); clearTimeout(saveTimeout); savePending = false; }, daten);
    await p.reload(); assert.equal(await version(), '4.28.0');
    served = html;
    await p.reload(); assert.equal(await version(), V);
    await gespeichert();
    await p.waitForFunction(async () => !!(await (await caches.open('gehaltsplaner-app')).match(script.src, { ignoreVary: true })));
    ok('Umstieg: neue Version läuft und ist gespeichert');

    // 2. Ohne Internet: Neustart, Daten und Diagramme da, Änderung bleibt
    modus = 'weg';
    await p.reload(); assert.equal(await version(), V);
    await p.waitForFunction(() => window.Chart && window.Chart.echt);
    assert.equal(await p.evaluate(() => allData.users[1].name), 'Test Tina');
    await p.evaluate(() => { switchToUser('1'); testSetzen(allData.users[1], 77); saveAllData(); });
    await p.reload();
    assert.equal(await p.evaluate(() => testBetrag(allData.users[1])), 77);
    await p.evaluate(() => checkForAppUpdate(true));
    assert.match(await p.textContent('#appUpdateStatus'), /Internetverbindung prüfen/);
    ok('Ohne Internet: Start, Daten, Diagramme, Änderung bleibt');

    // 3. Neue Version online: Hinweis erscheint, alte läuft auch nach Neustart und neuem Fenster weiter
    modus = 'ok'; served = mit(N1);
    await p.reload(); assert.equal(await version(), V);
    await p.locator('text=Neue Version v' + N1 + ' verfügbar').waitFor();
    if (shots) await p.screenshot({ path: shots + '/hinweis.png' });
    const q = await ctx.newPage(); await q.goto(url); assert.ok((await q.title()).includes('v' + V + ' ')); await q.goto(url + 'index.html'); assert.ok((await q.title()).includes('v' + V + ' '));
    await q.goto(url + 'Index.html'); assert.equal(await q.title(), 'ALT'); await q.close();
    ok('Neue Version wird nur angeboten, nicht installiert');

    // 4. Verbindung bricht beim Installieren ab (ganz oder mittendrin): alte Version bleibt
    for (const m of ['weg', 'halb']) {
      modus = m; await installieren();
      await p.locator('text=Update nicht geladen, bisherige').waitFor();
      if (shots) await p.screenshot({ path: shots + '/fehler.png' });
      await p.reload(); assert.equal(await version(), V);
      modus = 'ok'; await p.evaluate(() => checkForAppUpdate(false)); await p.locator('#appUpdateBannerBtn').waitFor();
    }
    ok('Abgebrochenes Update: bisherige Version bleibt');

    // 5. Installieren: neue Version läuft, Daten bleiben, auch ohne Internet
    const vorher = await stand();
    await Promise.all([p.waitForNavigation(), installieren()]);
    assert.equal(await version(), N1); assert.equal(await stand(), vorher);
    await p.locator('text=App aktualisiert auf v' + N1).waitFor();
    modus = 'weg'; await p.reload(); assert.equal(await version(), N1); modus = 'ok';
    ok('Installieren: neue Version, Daten bleiben, startet auch ohne Internet');

    // 6. Ein übersprungenes Update und der Weg über die Einstellungen
    served = mit(N2); await p.evaluate(() => checkForAppUpdate(false)); await p.locator('text=Neue Version v' + N2).waitFor();
    served = mit(N3); await p.evaluate(() => checkForAppUpdate(true));
    await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
    assert.equal(await version(), N3);
    ok('Übersprungene Version: springt direkt auf die neueste');

    // 7. Kein Speicherplatz: Update kommt trotzdem an, kein Hängenbleiben
    served = mit(V + '.4'); await p.evaluate(() => { checkForAppUpdate(false); Cache.prototype.put = async () => { throw new Error('QuotaExceededError'); }; });
    await p.locator('text=Neue Version v' + V + '.4').waitFor();
    await Promise.all([p.waitForNavigation(), installieren()]);
    assert.equal(await version(), V + '.4'); await gespeichert();
    ok('Speicher voll: Gerät bleibt nicht hängen');

    if (shots) { await p.evaluate(() => { switchToUser('1'); goSection('settings'); document.getElementById('appOfflineStatus').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(400); await p.screenshot({ path: shots + '/einstellungen.png' }); }
    assert.deepEqual([errs, dialoge], [[], []]);
    ok('Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.closeAllConnections(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
