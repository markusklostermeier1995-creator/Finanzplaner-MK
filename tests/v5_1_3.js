// Browser-Test für v5.1.3: Pop-up "Deine Jahre" über die Jahreszahl, Karte in den Einstellungen entfällt, Ergebnis wie in der echten 5.1.1.
// Start: node tests/v5_1_3.js [Ordner für Bilder]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite');
const root = path.join(__dirname, '..'), bilder = process.argv[2];
const neu = bauen(), alt = execFileSync('git', ['show', '0e739578:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  const oeffnen = async (ort, width, colorScheme) => {
    const p = await (await browser.newContext({ viewport: { width, height: 844 }, colorScheme, locale: 'de-DE', serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => fehler.push(e.message)); p.on('dialog', d => { fehler.push('Dialog ' + d.message()); d.accept(); });
    await p.route(u => !u.href.startsWith(basis), r => r.abort());
    await p.clock.setFixedTime(new Date('2027-03-05T10:00:00'));
    await p.goto(basis + ort); await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); }, JSON.stringify(stand));
    await p.reload(); await p.evaluate(() => switchToUser('1')); return p;
  };
  const daten = p => p.evaluate(() => { flushPendingSave(); return cloudCanonical(allData); });
  const liste = p => p.evaluate(() => [...document.querySelectorAll('#jahreListe strong')].map(e => +e.textContent));
  const offen = p => p.evaluate(() => ['jahrePop', 'jahrModal', 'cloudConfirmModal'].map(i => document.getElementById(i).classList.contains('active')));
  const felder = p => p.evaluate(() => { const e = JAHR_FELDER.map(f => document.getElementById(f)); return [currentYear, ...e.map(x => x.textContent), e[0].value]; });
  const oeffneJahr = (p, y) => p.click(`#jahreListe .jahr-auf:has-text("${y}")`);
  const bild = async (p, name) => { if (bilder) await p.screenshot({ path: path.join(bilder, name + '.png') }); };
  try {
    await Promise.all([[320, 'light'], [390, 'light'], [390, 'dark'], [1280, 'light']].map(async ([w, farbe]) => {
      const p = await oeffnen('/neu', w, farbe), vorher = await daten(p), J = [2027, 2026, 2025, 2024];
      await p.evaluate(() => goSection('settings')); assert.ok(!/Jahre/.test(await p.innerText('#tab6')));
      for (const tab of [0, 1, 2]) {
        const start = await daten(p), wahl = p.locator(`#tab${tab} .jahr-wahl`);
        await p.evaluate(t => switchTab(t), tab); await bild(p, `${w}-${farbe}-${tab}`);
        const f = await wahl.boundingBox(); assert.ok(f.height >= 44 && f.x + f.width <= w); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.equal(await wahl.textContent(), '2027');
        await wahl.click(); assert.deepEqual([await offen(p), await liste(p)], [[true, false, false], J]); await p.waitForTimeout(tab ? 0 : 400); if (!tab) await bild(p, `${w}-${farbe}-pop`);
        assert.ok(await p.evaluate(() => [...document.querySelectorAll('.jahr-zeile')].every(z => { const r = z.querySelector('.jahr-weg').getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.right <= z.getBoundingClientRect().right; })), 'Papierkorb im Kasten');
        // Abbrechen und Escape schließen nur die Rückfrage
        await p.click('#jahrePop [aria-label="2025 entfernen"]'); assert.deepEqual(await offen(p), [true, false, true]); await p.click('#cloudConfirmModal button:text("Abbrechen")'); assert.deepEqual(await offen(p), [true, false, false]);
        await p.click('#jahrePop [aria-label="2025 entfernen"]'); await p.keyboard.press('Escape'); assert.deepEqual([await offen(p), await liste(p)], [[true, false, false], J]); await p.keyboard.press('Escape'); assert.deepEqual(await offen(p), [false, false, false]);
        assert.equal(await daten(p), start, 'Ansehen und Abbrechen ändert nichts');
        // Im Pop-up gibt es kein Anlegen (v5.1.5). Über den Hauptknopf anlegen, im Pop-up entfernen und ein anderes Jahr öffnen, danach zurück
        assert.equal(await p.locator('#jahrePop button:has-text("anlegen")').count(), 0); await p.click(`#tab${tab} .jahr-neu-knopf`); assert.deepEqual(await offen(p), [false, true, false]); assert.equal(await p.locator('#jahrModal [aria-label$="entfernen"]').count(), 0); await p.click('#jahrAnlegenKnopf');
        assert.deepEqual(await felder(p), [2028, '2028', '2028', '2028', '2028']);
        await wahl.click(); assert.deepEqual(await liste(p), [2028, ...J]); await p.click('#jahrePop [aria-label="2028 entfernen"]'); await p.click('#cloudConfirmOk'); assert.deepEqual([await offen(p), await liste(p), await felder(p)], [[true, false, false], J, [2027, '2027', '2027', '2027', '2027']]);
        await oeffneJahr(p, 2024); assert.deepEqual([await offen(p), await felder(p)], [[false, false, false], [2024, '2024', '2024', '2024', '2024']]); assert.equal(await p.evaluate(() => lastActiveTab), tab);
        await wahl.click(); await oeffneJahr(p, 2027);
      }
      // Alle bis auf eins: seit 5.2.3 hat auch das letzte einen Papierkorb (siehe v5_2_3.js)
      await p.click('#tab2 .jahr-wahl'); for (const y of [2027, 2025, 2024]) { await p.click(`#jahrePop [aria-label="${y} entfernen"]`); await p.click('#cloudConfirmOk'); }
      assert.deepEqual([await liste(p), await p.locator('.jahr-weg').count()], [[2026], 1]); assert.notEqual(await daten(p), vorher);
    }));
    console.log('ok  Deine Jahre in allen drei Ansichten (320, 390, 1280 Pixel, hell und dunkel): öffnen, anlegen, entfernen nur nach Rückfrage');
    const [a, b] = await Promise.all([oeffnen('/alt', 390, 'light'), oeffnen('/neu', 390, 'light')]);
    await a.evaluate(() => goSection('settings')); await b.click('#tab0 .jahr-wahl');
    for (const p of [a, b]) for (const y of [2025, 2027]) { await p.click(`[aria-label="${y} entfernen"]`); await p.click('#cloudConfirmOk'); }
    assert.equal(await daten(b), await daten(a));
    console.log('ok  Nach dem Entfernen Zeichen für Zeichen gleich wie in der echten 5.1.1');
    assert.deepEqual(fehler, []); console.log('ok  Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
