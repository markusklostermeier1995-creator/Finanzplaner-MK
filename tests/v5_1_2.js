// Browser-Test für v5.1.2: Jahre im Fenster "Jahr anlegen" entfernen, Karte in den Einstellungen entfällt, Ergebnis wie in der echten 5.1.1.
// Start: node tests/v5_1_2.js [Ordner für Bilder]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite');
const root = path.join(__dirname, '..'), bilder = process.argv[2];
const neu = bauen(), alt = execFileSync('git', ['show', '0e739578:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(), fehler = [];
  const oeffnen = async (ort, width, colorScheme) => {
    const p = await (await browser.newContext({ viewport: { width, height: 844 }, colorScheme, locale: 'de-DE', serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => fehler.push(e.message)); p.on('dialog', d => { fehler.push('Dialog ' + d.message()); d.accept(); });
    await p.route(u => !u.href.startsWith(basis), r => r.abort());
    await p.clock.setFixedTime(new Date('2027-03-05T10:00:00'));
    await p.goto(basis + ort); await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); }, JSON.stringify(stand));
    await p.reload(); await p.evaluate(() => switchToUser('1')); return p;
  };
  const daten = p => p.evaluate(() => { flushPendingSave(); return cloudCanonical(allData); });
  const liste = p => p.evaluate(() => [...document.querySelectorAll('#jahrModal .jahr-zeile strong')].map(e => +e.textContent));
  const offen = p => p.evaluate(() => ['jahrModal', 'cloudConfirmModal'].map(i => document.getElementById(i).classList.contains('active')));
  const bild = async (p, name) => { if (bilder) await p.screenshot({ path: path.join(bilder, name + '.png') }); };
  try {
    await Promise.all([[320, 'light'], [390, 'light'], [390, 'dark'], [1280, 'light']].map(async ([w, farbe]) => {
      const p = await oeffnen('/neu', w, farbe), vorher = await daten(p), J = [2024, 2025, 2026, 2027];
      await p.evaluate(() => goSection('settings')); assert.ok(!/Jahre/.test(await p.innerText('#tab6'))); await p.evaluate(() => switchTab(0));
      await p.click('#tab0 .jahr-neu-knopf'); assert.deepEqual(await liste(p), J); await bild(p, `${w}-${farbe}-oben`);
      const korb = p.locator('#jahrModal [aria-label="2025 entfernen"]'); await korb.scrollIntoViewIfNeeded(); await bild(p, `${w}-${farbe}-unten`);
      const k = await korb.boundingBox(); assert.ok(k.width >= 44 && k.height >= 44 && k.x + k.width <= w, 'Papierkorb ' + JSON.stringify(k));
      // Abbrechen und Escape schließen nur die Rückfrage
      await korb.click(); assert.deepEqual(await offen(p), [true, true]); if (bilder) await p.waitForTimeout(500); await bild(p, `${w}-${farbe}-frage`); await p.click('#cloudConfirmModal button:text("Abbrechen")'); assert.deepEqual(await offen(p), [true, false]);
      await korb.click(); await p.keyboard.press('Escape'); assert.deepEqual(await offen(p), [true, false]); assert.deepEqual(await liste(p), J); await p.keyboard.press('Escape'); assert.deepEqual(await offen(p), [false, false]);
      assert.equal(await daten(p), vorher, 'Ansehen und Abbrechen ändert nichts');
      // Probejahr unter Fixkosten anlegen und entfernen: Fenster bleibt offen und schlägt 2028 wieder vor
      await p.evaluate(() => switchTab(1)); await p.click('#tab1 .jahr-neu-knopf'); await p.click('#jahrAnlegenKnopf'); await p.click('#tab1 .jahr-neu-knopf'); assert.deepEqual(await liste(p), [...J, 2028]); assert.equal(await p.inputValue('#jahrNeu'), '2029');
      await p.click('#jahrModal [aria-label="2028 entfernen"]'); await p.click('#cloudConfirmOk'); await bild(p, `${w}-${farbe}-danach`);
      assert.deepEqual([await offen(p), await liste(p), await p.inputValue('#jahrNeu')], [[true, false], J, '2028']);
      assert.deepEqual(await p.evaluate(() => [currentYear, ...JAHR_FELDER.map(f => document.getElementById(f).value)]), [2027, '2027', '2027', '2027']);
      // Alle bis auf eins: das letzte hat keinen Papierkorb
      for (const y of [2027, 2025, 2024]) { await p.click(`#jahrModal [aria-label="${y} entfernen"]`); await p.click('#cloudConfirmOk'); }
      assert.deepEqual([await liste(p), await p.locator('#jahrModal .jahr-zeile button').count()], [[2026], 0]);
    }));
    console.log('ok  Entfernen im Fenster (320, 390, 1280 Pixel, hell und dunkel), nur nach Rückfrage, letztes Jahr geschützt, Einstellungen ohne Jahre');
    const [a, b] = await Promise.all([oeffnen('/alt', 390, 'light'), oeffnen('/neu', 390, 'light')]);
    await a.evaluate(() => goSection('settings')); await b.click('#tab0 .jahr-neu-knopf');
    for (const p of [a, b]) for (const y of [2025, 2027]) { await p.click(`[aria-label="${y} entfernen"]`); await p.click('#cloudConfirmOk'); }
    assert.equal(await daten(b), await daten(a));
    console.log('ok  Nach dem Entfernen Zeichen für Zeichen gleich wie in der echten 5.1.1');
    assert.deepEqual(fehler, []); console.log('ok  Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
