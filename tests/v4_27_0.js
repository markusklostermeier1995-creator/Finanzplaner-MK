// Browser-Test für v4.27.0. Start: node tests/v4_27_0.js   (braucht Playwright; Cloud und CDN sind gesperrt)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const daten = path.join(__dirname, 'testdaten.json');
const V = /<title>Gehaltsplaner Pro v([0-9.]+) /.exec(html)[1], NEU = V + '.1';
const shots = process.argv[2];
const ROT = 'rgb(220, 38, 38)', GRUEN = 'rgb(4, 120, 87)';
async function pruefe(scheme) {
  let served = html;
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(served); }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/';
  const browser = await chromium.launch(require('./hilfen').ohneInternet);
  const ok = t => console.log('ok  ' + t);
  try {
    {
      const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
      await ctx.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
      const p = await ctx.newPage();
      const errs = [], dialogs = [];
      p.on('pageerror', e => errs.push(e.message));
      p.on('dialog', d => { dialogs.push(d.type() + ': ' + d.message()); d.accept(); });
      const modal = () => p.locator('#cloudConfirmModal');
      const offen = () => modal().evaluate(e => e.classList.contains('active'));
      const bg = sel => p.locator(sel).first().evaluate(e => { e.style.transition = 'none'; return getComputedStyle(e).backgroundColor; });
      const stored = () => p.evaluate(() => localStorage.getItem('gehaltsplaner_daten'));
      await p.goto(url);
      assert.ok((await p.title()).includes('v' + V + ' '));

      // Import: Abbrechen ändert nichts, Ersetzen lädt die Daten
      await p.waitForFunction(() => localStorage.getItem('gehaltsplaner_daten'));   // verzögertes Speichern nach dem Start abwarten
      const vorher = await stored();
      await p.setInputFiles('#importDataFile', daten);
      await modal().locator('text=Daten importieren?').waitFor();
      if (shots) await p.waitForTimeout(500), await p.screenshot({ path: `${shots}/import-${scheme}.png` });
      await modal().locator('text=Abbrechen').click();
      assert.equal(await offen(), false);
      assert.equal(await stored(), vorher);
      await p.setInputFiles('#importDataFile', daten);
      await modal().locator('text=Daten importieren?').waitFor();
      await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
      assert.equal(await p.evaluate(() => allData.users[1].name), 'Test Tina');
      assert.deepEqual(dialogs.filter(d => d.startsWith('confirm')), []);
      ok(scheme + ': Import mit eigenem Fenster, Abbrechen und Ersetzen');

      // Kennzahlen der Testdaten: Einkommen 3000, Ausgaben 1500, Sparen 300
      await p.evaluate(() => switchToUser('1'));
      const t = await p.evaluate(() => { const b = szBasisFromMonth(2027, 0); return szTotals(b.income, b.lines); });
      assert.deepEqual([t.income, t.aus, t.spar, t.saldo], [3000, 1500, 300, 1200]);
      ok(scheme + ': Kennzahlen stimmen');

      // Rote Knöpfe
      const rot = scheme === 'dark' ? ROT : 'rgb(239, 68, 68)';
      await p.evaluate(() => goSection('calc'));
      await p.evaluate(() => { const s = szList()[0]; openCloudConfirm('Szenario löschen', s.name, 'Löschen', true, () => {}); });
      assert.equal(await bg('#cloudConfirmOk'), rot);
      if (shots) await p.waitForTimeout(500), await p.screenshot({ path: `${shots}/loeschen-${scheme}.png` });
      await p.evaluate(() => closeCloudConfirm());
      for (const s of ['cloudSignOutClick()', 'confirmDelete()', 'confirmDeleteSparkonten()']) assert.equal(await bg(`button[onclick="${s}"]`), rot, s);
      await p.evaluate(() => openCloudConfirm('x', 'x', 'OK', false, () => {}));
      assert.notEqual(await bg('#cloudConfirmOk'), rot);
      if (scheme === 'dark') assert.equal(await bg('#cloudConfirmOk'), GRUEN);
      await p.evaluate(() => closeCloudConfirm());
      ok(scheme + ': Löschen/Abmelden rot, normale Bestätigung grün');

      // App Update: eigenes Fenster, Abbrechen bleibt, Installieren lädt neu
      served = html.replace(`<title>Gehaltsplaner Pro v${V} `, `<title>Gehaltsplaner Pro v${NEU} `);
      const daten1 = await stored();
      const suche = async () => { await p.evaluate(() => checkForAppUpdate(true)); await modal().locator('text=App Update auf v' + NEU).waitFor(); };
      await suche();
      await modal().locator('text=Abbrechen').click();
      assert.ok((await p.title()).includes('v' + V + ' '));
      await suche();
      await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
      assert.ok((await p.title()).includes('v' + NEU + ' '));
      assert.equal(await stored(), daten1);
      await p.locator('text=App aktualisiert auf v' + NEU).waitFor();
      assert.deepEqual(dialogs.filter(d => d.startsWith('confirm')), []);
      ok(scheme + ': App Update mit eigenem Fenster, Daten bleiben');

      // Alle Seiten öffnen, Release Notes mit genau einem „(aktuell)“
      await p.evaluate(() => switchToUser('1'));
      const n = await p.evaluate(() => { for (let i = 0; i <= 7; i++) switchTab(i); return (document.getElementById('releaseNotesSrc').textContent.match(/\(aktuell\)<\/p>/g) || []).length; });
      assert.equal(n, 1);
      assert.deepEqual(errs, []);
      ok(scheme + ': alle Seiten ohne Fehler');
      await ctx.close();
    }
  } finally { await browser.close(); srv.close(); }
}
Promise.all(['light', 'dark'].map(pruefe)).catch(e => { console.error(e); process.exit(1); });
