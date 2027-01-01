// Browser-Test für v5.1.1: Knopf "+ Neues Jahr anlegen" in Budgetplanung, Fixkosten und Sparkonten, sonst alles wie in der echten 5.1.0.
// Start: node tests/v5_1_1.js [Ordner für Bilder]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite');
const root = path.join(__dirname, '..'), bilder = process.argv[2];
const neu = bauen(), alt = execFileSync('git', ['show', '685cabaa:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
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
  try {
    await Promise.all([[320, 'light'], [390, 'light'], [390, 'dark'], [1280, 'light']].map(async ([w, farbe]) => {
      const p = await oeffnen('/neu', w, farbe), vorher = await daten(p);
      for (const [tab, feld] of [[0, 'yearSelect4a'], [1, 'yearFixkostenSelect'], [2, 'yearSparkontenSelect']]) {
        await p.evaluate(t => switchTab(t), tab);
        assert.deepEqual(await p.evaluate(f => [...document.getElementById(f).options].map(o => o.text), feld), ['2024', '2025', '2026', '2027']);
        const knopf = p.locator(`#tab${tab} .jahr-neu-knopf`), k = await knopf.boundingBox(), s = await p.locator('#' + feld).boundingBox();
        assert.ok(k.height >= 44 && k.y > s.y + s.height && k.y - s.y - s.height < 40 && k.x >= 0 && k.x + k.width <= w, `Lage ${w} Tab ${tab}`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (bilder) await p.screenshot({ path: path.join(bilder, `${w}-${farbe}-${tab}.png`) });
        await knopf.click(); assert.ok(await p.isVisible('#jahrModal')); assert.equal(await p.inputValue('#jahrNeu'), '2028');
        await p.click('#jahrModal button:text("Abbrechen")');
      }
      assert.equal(await daten(p), vorher, 'Öffnen und Abbrechen ändert nichts');
      // Unter Sparkonten angelegt: gilt in allen drei Ansichten
      await p.click('#tab2 .jahr-neu-knopf'); await p.click('#jahrAnlegenKnopf');
      assert.deepEqual(await p.evaluate(() => [lastActiveTab, currentYear, ...JAHR_FELDER.map(f => document.getElementById(f).value)]), [2, 2028, '2028', '2028', '2028']);
      await p.selectOption('#yearSparkontenSelect', '2025'); await p.evaluate(() => switchTab(1)); await p.selectOption('#yearFixkostenSelect', '2026'); await p.evaluate(() => switchTab(0)); await p.selectOption('#yearSelect4a', '2027');
      assert.deepEqual(await p.evaluate(() => [currentYear, ...JAHR_FELDER.map(f => document.getElementById(f).value)]), [2027, '2027', '2027', '2027']);
    }));
    console.log('ok  Knopf in allen drei Ansichten (320, 390, 1280 Pixel, hell und dunkel), Auswahl zeigt nur Jahre, Abbrechen ändert nichts');
    // Gleiches Ergebnis wie in 5.1.0: dort über den Eintrag in der Jahresauswahl
    const [a, b] = await Promise.all([oeffnen('/alt', 390, 'light'), oeffnen('/neu', 390, 'light')]);
    await a.selectOption('#yearSelect4a', 'neu'); await b.click('#tab0 .jahr-neu-knopf');
    for (const p of [a, b]) await p.click('#jahrAnlegenKnopf');
    assert.equal(await daten(b), await daten(a));
    console.log('ok  Angelegtes Jahr ist Zeichen für Zeichen gleich wie in der echten 5.1.0');
    assert.deepEqual(fehler, []); console.log('ok  Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
