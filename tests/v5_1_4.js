// Browser-Test für v5.1.4: Beim Anlegen stehen alle Jahre als Vorlage zur Wahl, mit Grund, wenn es nichts zu übernehmen gibt. Vergleich mit der echten 5.1.3.
// Start: node tests/v5_1_4.js [Ordner für Bilder]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite');
const root = path.join(__dirname, '..'), bilder = process.argv[2];
const neu = bauen(), alt = execFileSync('git', ['show', 'e79b722d:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  // leeren: Jahre ohne Beträge in der Budgetplanung; ohneEinkommen: dort auch kein abweichendes Einkommen
  const oeffnen = async (ort, { w = 390, farbe = 'light', leeren = [], ohneEinkommen = false } = {}) => {
    const p = await (await browser.newContext({ viewport: { width: w, height: 844 }, colorScheme: farbe, locale: 'de-DE', serviceWorkers: 'block' })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', e => fehler.push(e.message)); p.on('dialog', d => { fehler.push('Dialog ' + d.message()); d.accept(); });
    await p.route(u => !u.href.startsWith(basis), r => r.abort());
    await p.clock.setFixedTime(new Date('2027-03-05T10:00:00'));
    await p.goto(basis + ort); await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); }, JSON.stringify(stand));
    await p.reload(); await p.evaluate(([jahre, ohne]) => {
      switchToUser('1'); const plan = allData.users[1].plan;
      Object.keys(plan).filter(k => jahre.includes(+k.slice(0, 4))).forEach(k => { plan[k].posten = {}; if (ohne) delete plan[k]; });
      inputsDirty = true; renderInputs(); saveAllData();
    }, [leeren, ohneEinkommen]); return p;
  };
  const daten = p => p.evaluate(() => { flushPendingSave(); return cloudCanonical(allData); });
  const fenster = async (p, ziel) => { await p.keyboard.press('Escape'); await p.click('#tab0 .jahr-neu-knopf'); if (ziel) await p.selectOption('#jahrNeu', String(ziel)); return stand1(p); };
  const stand1 = p => p.evaluate(() => { const f = document.getElementById('jahrQuelle'), t = i => document.getElementById(i), s = i => t(i).style.display !== 'none'; return { liste: [...f.options].map(o => o.text), wahl: f.value, werte: t('jahrInfoWerte').textContent, reihen: t('jahrInfoReihen').textContent.replace('Einkommen', 'Gehalt'), einkommen: s('jahrEinkommenZeile'), einzeln: s('jahrEinzelnZeile') }; });
  const W = y => `Werte aus ${y} übernehmen`, N = y => `${y} (nichts zu übernehmen)`, L = 'Leer beginnen', GRUND = y => `In der Budgetplanung ${y} stehen keine Beträge, deshalb gibt es nichts zu übernehmen.`;
  const teile = {
    // Überall Beträge: Vorschlag, Texte und angelegtes Jahr wie in 5.1.3
    async gleich() {
      for (const ziel of [2028, 2023]) {
        const [a, b] = await Promise.all([oeffnen('/alt'), oeffnen('/neu')]);
        assert.deepEqual(await fenster(b, ziel), await fenster(a, ziel));
        for (const p of [a, b]) await p.click('#jahrAnlegenKnopf');
        assert.equal(await daten(b), await daten(a));
      }
      console.log('ok  Jahre mit Beträgen: Fenster und angelegtes Jahr (2028 und 2023) gleich wie in der echten 5.1.3');
    },
    // Nirgends Beträge: in 5.1.3 fehlten die Jahre, jetzt stehen sie mit Grund da
    async leer() {
      const o = { leeren: [2024, 2025, 2026, 2027], ohneEinkommen: true }, [a, b] = await Promise.all([oeffnen('/alt', o), oeffnen('/neu', o)]);
      assert.ok(!(await fenster(a, 2028)).liste.includes(W(2027)));
      const s = await fenster(b, 2028); assert.deepEqual(s.liste, [2024, 2025, 2026, 2027].map(N).concat(L)); assert.equal(s.wahl, '2027'); assert.equal(s.werte, GRUND(2027)); assert.match(s.reihen, /^Von selbst gelten: \d+ Einträge aus Fixkosten und Sparkonten, Gehalt/); assert.ok(!s.einkommen && !s.einzeln);
      // Mit diesem Jahr angelegt ist dasselbe wie leer begonnen
      const c = await oeffnen('/neu', o); await fenster(c, 2028); await c.selectOption('#jahrQuelle', ''); assert.equal((await stand1(c)).werte, 'Alle zwölf Monate beginnen ohne Beträge.');
      for (const p of [b, c]) await p.click('#jahrAnlegenKnopf'); assert.equal(await daten(b), await daten(c));
      // Rückwärts gibt es die Reihen zum Ankreuzen
      const r = await fenster(a, 2023), q = await fenster(b, 2023); assert.deepEqual(r.liste.filter(t => t !== L), q.liste.filter(t => t.startsWith('Werte') && !t.includes('2028'))); assert.ok(q.einzeln); assert.match(q.werte, /^In der Budgetplanung 2024 stehen keine Beträge\. Übernehmen kannst du, was unten zum Ankreuzen steht\.$/);
      console.log('ok  Jahre ohne Beträge stehen mit Grund zur Wahl (in 5.1.3 fehlten sie), Anlegen damit ist dasselbe wie leer beginnen');
    },
    // 2027 leer, 2026 nicht: 2027 steht da, vorgeschlagen wird wie bisher 2026
    async gemischt() {
      const p = await oeffnen('/neu', { leeren: [2027], ohneEinkommen: true }), s = await fenster(p, 2028);
      assert.deepEqual([s.liste, s.wahl], [[W(2024), W(2025), W(2026), N(2027), L], '2026']); await p.selectOption('#jahrQuelle', '2027'); assert.equal((await stand1(p)).werte, GRUND(2027));
      console.log('ok  Gemischt: leeres Jahr beschriftet, vorgeschlagen wird das nächste mit Werten');
    },
    // Nur abweichendes Einkommen in 2027: fehlte in 5.1.3
    async einkommen() {
      const o = { leeren: [2027] }, [a, b] = await Promise.all([oeffnen('/alt', o), oeffnen('/neu', o)]);
      assert.ok(!(await fenster(a, 2028)).liste.includes(W(2027)));
      const s = await fenster(b, 2028); assert.ok(s.liste.includes(W(2027))); assert.equal(s.wahl, '2027'); assert.ok(s.einkommen); assert.match(s.werte, /Übernehmen kannst du, was unten zum Ankreuzen steht/);
      await b.check('#jahrMitEinkommen'); await b.click('#jahrAnlegenKnopf'); assert.deepEqual(await b.evaluate(() => [monatsEinnahme(2028, 10), monatsEinnahme(2028, 10) === monatsEinnahme(2027, 10), monatsEinnahme(2028, 0)]), [4100, true, await b.evaluate(() => monatsEinnahme(2027, 0))]);
      console.log('ok  Jahr mit nur abweichendem Einkommen wird angeboten (fehlte in 5.1.3) und übernommen');
    },
    async aussehen() {
      await Promise.all([[320, 'light'], [390, 'light'], [390, 'dark'], [1280, 'light']].map(async ([w, farbe]) => {
        const p = await oeffnen('/neu', { w, farbe, leeren: [2024, 2025, 2026, 2027], ohneEinkommen: true }); await fenster(p, 2028); await p.waitForTimeout(300);
        assert.ok(await p.evaluate(() => { const m = document.querySelector('#jahrModal .modal-content'); return m.scrollWidth <= m.clientWidth; })); if (bilder) await p.screenshot({ path: path.join(bilder, `${w}-${farbe}.png`) });
        await p.keyboard.press('Escape'); await p.evaluate(() => goSection('notes')); const k = p.locator('#releaseNotesHost .settings-card', { hasText: 'v5.1.2 - Nicht veröffentlicht' }); assert.equal(await k.count(), 1); await k.scrollIntoViewIfNeeded(); if (bilder) await p.screenshot({ path: path.join(bilder, `${w}-${farbe}-notes.png`) });
      }));
      console.log('ok  Fenster passt bei 320, 390 und 1280 Pixel, hell und dunkel; 5.1.2 steht als nicht veröffentlicht');
    }
  };
  try {
    await Promise.all(Object.values(teile).map(t => t()));
    assert.deepEqual(fehler, []); console.log('ok  Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
