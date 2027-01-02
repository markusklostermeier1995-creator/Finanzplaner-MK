// Browser-Test für v5.2.2: Einnahmen und Kategorien selbst anpassen, ausblenden, löschen, Notiz am Monat. Vergleich mit der echten 5.2.1.1.
// Start: node tests/v5_2_2.js [Bilderordner]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), KEY = 'gehaltsplaner_daten', bilder = process.argv[2];
const alt = execFileSync('git', ['show', 'a489c5c:index.html'], { cwd: path.join(__dirname, '..'), maxBuffer: 1e8 }).toString();
const stand = () => ({ format: 2, users: { 1: { id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true, kategorien: [{ id: 'k1', name: 'Leben', tag: 'ausgaben', posten: [{ id: 'k1-0', name: 'Essen' }] }], budgetOrder: ['k1'],
  plan: { '2026-11': { posten: { 'k1-0': 300 }, einnahmen: { zinsen: 10.1 } }, '2026-12': { posten: {}, einnahmen: { zinsen: 20.2, dividenden: 42.5 } }, '2027-01': { posten: { 'k1-0': 400 }, einnahmen: { gehalt: 3100 } }, '2027-03': { posten: { 'k1-0': 410 }, einnahmen: { zinsen: 5 } } },
  einnahmen: [{ id: 'gehalt', name: 'Gehalt' }], einnahmenStandard: { 2026: { gehalt: 3000 } }, fixkosten: {}, sparkonten: {} } } });
(async () => {
  const neu = bauen(), srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0), ort = 'http://localhost:' + srv.address().port, fehler = [];
  const b = await chromium.launch(require('./hilfen').ohneInternet);
  const seite = async (width, colorScheme) => {
    const ctx = await b.newContext({ viewport: { width, height: 844 }, colorScheme, locale: 'de-DE', serviceWorkers: 'block', deviceScaleFactor: 1 }); await ctx.route(u => !u.href.startsWith(ort), r => r.abort());
    const p = await ctx.newPage(); await laden(p, '/neu', stand()); return p;
  };
  const laden = async (p, wo, d) => {
    p.setDefaultTimeout(5000); if (!p.da) { p.da = 1; p.on('pageerror', e => fehler.push(e.stack)); p.on('dialog', x => { fehler.push('Dialog: ' + x.message()); x.accept(); }); }
    await p.goto(ort + wo); if (d) { await p.evaluate(([k, d]) => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem(k, d); }, [KEY, JSON.stringify(d)]); await p.reload(); } await p.evaluate(() => switchToUser('1'));
  };
  const gehe = (p, y, m) => p.evaluate(([y, m]) => { currentYear = y; currentMonth = m; jahrAnzeigePruefen(); renderInputs(); openIncomeModal(); }, [y, m]);
  const user = p => p.evaluate(k => { flushPendingSave(); return JSON.parse(localStorage.getItem(k)).users[1]; }, KEY);
  const namen = p => p.$$eval('#einnahmenListe .posten-name', l => l.map(e => (e.dataset.einKategorie ? '# ' : '') + e.textContent));
  const summen = p => p.evaluate(() => [2026, 2027, 2028].map(y => MONTHS.map((_, m) => monatsEinnahmen(y, m)))), tipp = (p, t, i = 0) => p.locator('#einnahmenListe .posten-name', { hasText: t }).nth(i).click();
  const ok = p => p.click('#einOk'), offen = p => p.locator('#einnahmeModal.active').count(), meldung = (p, f) => p.textContent('#' + f + 'Fehler');
  const START = ['Gehalt', '# Kapitalerträge', 'Zinsen', 'Dividenden', 'Andere Erträge'];
  const ablauf = async (name, width, farbe) => {
    const p = await seite(width, farbe);
    const bild = async t => { await p.waitForTimeout(60); const x = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.modal.active .modal-content')].map(m => m.scrollWidth - m.clientWidth)]); assert.ok(x.every(v => v <= 0), t + ' zu breit ' + x); if (bilder) await p.screenshot({ path: path.join(bilder, name + '-' + t + '.png') }); };
    const neueEinnahme = async (n, betrag, kat, katNeu) => { await p.click('.ein-plus'); await p.fill('#einName', n); await p.fill('#einBetrag', betrag); if (kat) await p.selectOption('#einKat', kat); if (katNeu) await p.fill('#einKatNeu', katNeu); await ok(p); };
    // Ansehen, Fenster öffnen und abbrechen schreibt nichts
    const vorher = await user(p), s0 = await summen(p); await gehe(p, 2027, 0); assert.deepEqual(await namen(p), START); await bild('1-liste');
    for (const t of ['Zinsen', 'Kapitalerträge', 'Gehalt']) { await tipp(p, t); await p.click('#einnahmeModal .posten-fuss button'); } await p.click('.ein-plus'); await p.keyboard.press('Escape'); assert.equal(await p.locator('#incomeModal.active').count(), 1); assert.deepEqual(await user(p), vorher);
    // Umbenennen, doppelte und leere Namen, Name ist Text
    await tipp(p, 'Zinsen'); await bild('2-posten'); await p.fill('#einName', ' '); await ok(p); assert.match(await meldung(p, 'einName'), /Namen eingeben/); await p.fill('#einName', 'dividenden'); assert.equal(await meldung(p, 'einName'), ''); await ok(p); assert.equal(await meldung(p, 'einName'), '„Dividenden“ gibt es in Kapitalerträge schon.');
    await p.mouse.click(2, 2); assert.equal(await offen(p), 1); await p.fill('#einName', '<b>Tages"geld</b>'); await p.keyboard.press('Enter'); assert.equal(await offen(p), 0); assert.equal((await namen(p))[2], '<b>Tages"geld</b>'); assert.equal(await p.locator('#einnahmenListe b').count(), 0);
    await tipp(p, 'Tages'); assert.equal(await p.inputValue('#einName'), '<b>Tages"geld</b>'); await p.fill('#einName', 'Zinsen'); await ok(p); assert.deepEqual(await summen(p), s0);
    // Gehalt: nur der Name, Zeile und Kategorie zusammen
    await tipp(p, 'Gehalt'); assert.equal(await p.locator('#einKat, #einAus, #einWeg').count(), 0); await p.fill('#einName', 'Kapitalerträge'); await ok(p); assert.match(await meldung(p, 'einName'), /als Kategorie schon/); await p.fill('#einName', 'Lohn'); await ok(p); assert.equal((await namen(p))[0], 'Lohn'); assert.deepEqual((await user(p)).einnahmen[0], { id: 'gehalt', name: 'Lohn', posten: [{ id: 'gehalt', name: 'Lohn' }] });
    // Neu: Betrag ist Pflicht, 0 erlaubt, gilt nur im Monat. Ein offenes Feld im Fenster wird vorher übernommen
    await p.fill('#einnahme_dividenden', '7'); await p.click('.ein-plus'); await bild('3-neu'); await p.fill('#einName', 'Sonderzahlung'); await ok(p); assert.match(await meldung(p, 'einBetrag'), /47,80/); await p.fill('#einBetrag', '-3'); await ok(p); assert.equal(await offen(p), 1); await p.fill('#einBetrag', '1.200,50'); await p.selectOption('#einKat', 'gehalt'); await ok(p);
    let u = await user(p); const sid = u.einnahmen[0].posten[1].id; assert.deepEqual(u.plan['2027-01'].einnahmen, { gehalt: 3100, dividenden: 7, [sid]: 1200.5 }); assert.equal(await p.textContent('[data-ein-kat=gehalt]'), '€4.300,50'); assert.equal(await p.textContent('#einnahmenSumme'), '€4.307,50');
    await gehe(p, 2027, 1); assert.deepEqual((await namen(p)).slice(0, 3), ['# Lohn', 'Lohn', 'Sonderzahlung']); assert.equal(await p.textContent('[data-ein-kat=gehalt]'), '€3.000,00');   // Standard zählt in der Kategorie mit
    await p.click('.ein-plus'); await p.fill('#einName', 'Garage'); await p.fill('#einBetrag', '0'); await p.selectOption('#einKat', '+'); await ok(p); assert.match(await meldung(p, 'einKatNeu'), /Namen/); await p.fill('#einKatNeu', 'lohn'); await ok(p); assert.match(await meldung(p, 'einKatNeu'), /gibt es schon/); await p.fill('#einKatNeu', 'Vermietung'); await ok(p);
    assert.deepEqual((await namen(p)).slice(-2), ['# Vermietung', 'Garage']); await neueEinnahme('Stellplatz', '50', null, null); assert.deepEqual((await namen(p)).slice(-5), ['# Andere Erträge', 'Andere Erträge', 'Stellplatz', '# Vermietung', 'Garage']);
    // Verschieben, leere Kategorie verschwindet, Reihenfolge erst mit Speichern
    await tipp(p, 'Stellplatz'); await p.selectOption('#einKat', { label: 'Vermietung' }); assert.equal(await p.locator('#einReihe').isVisible(), false); await ok(p); assert.deepEqual((await namen(p)).slice(-4), ['Andere Erträge', '# Vermietung', 'Garage', 'Stellplatz']);
    await tipp(p, 'Stellplatz'); assert.equal(await p.textContent('#einPlatz'), 'Platz 2 von 2'); await p.click('#einReihe button >> nth=0'); assert.equal(await p.textContent('#einPlatz'), 'Platz 1 von 2'); await p.keyboard.press('Escape'); assert.equal((await namen(p)).pop(), 'Stellplatz'); await tipp(p, 'Stellplatz'); await p.click('#einReihe button >> nth=0'); await ok(p); assert.equal((await namen(p)).pop(), 'Garage');
    await tipp(p, 'Vermietung'); await bild('4-kategorie'); await p.click('#einReihe button >> nth=0'); await p.click('#einReihe button >> nth=0'); await p.fill('#einName', 'Haus'); await ok(p); assert.deepEqual(await namen(p), ['# Lohn', 'Lohn', 'Sonderzahlung', '# Haus', 'Stellplatz', 'Garage', '# Kapitalerträge', 'Zinsen', 'Dividenden', 'Andere Erträge']);
    await tipp(p, 'Andere Erträge'); await p.click('#einReihe button >> nth=0'); await ok(p); assert.equal((await namen(p))[6], 'Andere Erträge'); await tipp(p, 'Andere Erträge'); await p.selectOption('#einKat', 'kapital'); await ok(p); assert.ok(!(await user(p)).einnahmen.some(k => k.id === 'andere'));
    // Ausblenden ab dem Monat, ein Monat mit Betrag zeigt den Posten weiter
    const s1 = await summen(p); await tipp(p, 'Zinsen'); assert.equal(await p.textContent('#einAus'), 'Ab Februar 2027 ausblenden'); await p.click('#einAus'); assert.ok(!(await namen(p)).includes('Zinsen')); assert.match(await p.textContent('.ein-aus summary'), /\(1\)/); await bild('5-ausgeblendet');
    for (const [y, m, da] of [[2026, 5, true], [2027, 0, true], [2027, 2, true], [2027, 3, false], [2027, 11, false]]) { await gehe(p, y, m); assert.equal((await namen(p)).includes('Zinsen'), da, y + '-' + m); } assert.deepEqual(await summen(p), s1);
    await p.click('.ein-plus'); await p.fill('#einName', 'zinsen'); await p.fill('#einBetrag', '1'); await p.selectOption('#einKat', 'kapital'); await ok(p); assert.match(await meldung(p, 'einName'), /ausgeblendet/); await p.keyboard.press('Escape');
    await p.click('.ein-aus summary'); await p.click('[data-ein-zeigen=zinsen]'); assert.ok((await namen(p)).includes('Zinsen')); await gehe(p, 2027, 2); await tipp(p, 'Zinsen'); assert.equal(await p.textContent('#einAus'), 'Ab April 2027 ausblenden'); await p.keyboard.press('Escape');
    // Löschen: ohne Beträge sofort, mit Beträgen erst nach der Warnung und in allen Jahren
    await tipp(p, 'Garage'); await p.click('#einWeg'); assert.equal(await offen(p), 0); assert.ok(!(await namen(p)).includes('Garage')); await tipp(p, 'Zinsen'); await p.click('#einWeg');
    assert.match(await p.textContent('.ein-warnung'), /^3 Beträge gehen verloren, zusammen €35,30, aus 2026 und 2027\./); await bild('6-loeschen'); await p.keyboard.press('Escape'); assert.deepEqual(await summen(p), s1); await tipp(p, 'Zinsen'); await p.click('#einWeg'); await ok(p);
    u = await user(p); assert.ok(!(await namen(p)).includes('Zinsen')); assert.ok(!JSON.stringify(u.plan).includes('zinsen')); const s2 = await summen(p); assert.deepEqual([s2[0][10], s2[0][11], s2[1][2], s2[1][0]], [3000, 3042.5, 3000, s1[1][0]]); assert.equal(u.plan['2027-03'].posten['k1-0'], 410);
    // Notiz: Kachel, leeren, kopieren, Jahre, offenes Feld beim Schließen
    await gehe(p, 2027, 0); await p.fill('#einNotiz', ' <i>inkl. Bonus</i> '); await p.keyboard.press('Escape'); assert.equal(await p.textContent('.kpi-notiz'), '📝 <i>inkl. Bonus</i>'); await bild('7-kachel'); await gehe(p, 2027, 1); assert.equal(await p.inputValue('#einNotiz'), ''); await p.waitForFunction(() => !document.querySelector('.kpi-notiz'));
    await gehe(p, 2026, 6); await p.click('#einNotiz'); await p.keyboard.type('nur Notiz'); await p.evaluate(() => beimVerlassen()); assert.equal((await user(p)).plan['2026-07'].notiz, 'nur Notiz'); await p.evaluate(() => { closeIncomeModal(); deleteMonth(); }); assert.deepEqual((await user(p)).plan['2026-07'], { posten: {}, notiz: 'nur Notiz' });
    await gehe(p, 2027, 0); await p.evaluate(() => { closeIncomeModal(); deleteMonth(); }); assert.equal((await user(p)).plan['2027-01'].notiz, '<i>inkl. Bonus</i>');
    await p.evaluate(() => { budgetCopyPending = { sourceMonth: 2, sourceYear: 2027, copyIncome: true }; performBudgetCopy(); }); u = await user(p); assert.deepEqual([u.plan['2027-01'].notiz, u.plan['2027-01'].posten['k1-0'], u.plan['2027-01'].einnahmen.gehalt], ['<i>inkl. Bonus</i>', 410, 3100]);
    assert.deepEqual(await p.evaluate(() => { setMonatsNotiz(2029, 4, 'x'); const r = [jahrHatInhalt(2029), jahrInhaltText(2029)]; setMonatsNotiz(2029, 4, ' '); return r.concat(jahrHatInhalt(2029)); }), [true, '1 Notiz', false]);
    // Die echte 5.2.1.1 rechnet mit den neuen Daten gleich und behält Notiz und Ausblenden
    await p.evaluate(() => { einnahmenAendern(l => { einFinde(l, 'dividenden').posten.bis = '2027-01'; }); }); const d = await user(p), s3 = await summen(p), q = await p.context().newPage(); await laden(q, '/alt'); assert.deepEqual(await summen(q), s3);
    await q.evaluate(() => { currentYear = 2027; currentMonth = 4; setMonatsEinnahme(2027, 4, 9, 'dividenden'); saveAllData(); flushPendingSave(); }); const e = await user(q); assert.equal(JSON.stringify(e.einnahmen), JSON.stringify(d.einnahmen)); assert.equal(e.plan['2027-01'].notiz, d.plan['2027-01'].notiz); await p.context().close(); console.log('ok  Ablauf ' + name);
  };
  // Zwei Fenster gleichzeitig: kein Betrag zählt unsichtbar mit, kein Posten doppelt
  const fenster = async () => {
    const a = await seite(390, 'light'), c = await a.context().newPage(); await laden(c, '/neu'); const still = x => x.evaluate(() => { savePending = true; });   // wie mitten in einer Eingabe
    await still(a); await still(c); await a.evaluate(() => { einLoeschen('andere'); }); await c.evaluate(() => { setMonatsEinnahme(2027, 5, 33, 'andere'); einnahmenAendern(l => { einFinde(l, 'zinsen').posten.name = 'Tagesgeld'; }); });
    await a.evaluate(() => einnahmenAendern(l => { const { kat, posten } = einFinde(l, 'zinsen'); kat.posten = kat.posten.filter(p => p !== posten); l[0].posten.push(posten); })); await a.evaluate(() => flushPendingSave()); await c.evaluate(() => flushPendingSave());
    const r = await c.evaluate(() => { const l = einnahmenKategorien(), ids = l.flatMap(k => k.posten.map(p => p.id)); return [ids.length === new Set(ids).size, ids.includes('andere'), ids.includes('zinsen'), monatsEinnahmen(2027, 5)]; }); assert.deepEqual(r, [true, true, true, 3033]);
    // Fehlt ein Posten, steht sein Betrag unter "Ohne Kategorie"
    await c.evaluate(() => { allData.users[1].einnahmen = [{ id: 'x', name: 'X', posten: [{ id: 'y', name: 'Y' }] }]; }); await gehe(c, 2027, 5); assert.deepEqual(await namen(c), ['Gehalt', '# X', 'Y', '# Ohne Kategorie', 'Andere Erträge', 'Dividenden', 'Zinsen']); await a.context().close(); console.log('ok  Zwei Fenster');
  };
  const r = await Promise.allSettled([ablauf('hell', 390, 'light'), ablauf('dunkel', 320, 'dark'), ablauf('mac', 1280, 'light'), fenster()]); await b.close(); srv.close();
  const schlecht = r.filter(x => x.status === 'rejected').map(x => x.reason.stack).concat(fehler); if (schlecht.length) { console.error(schlecht.join('\n---\n')); process.exit(1); } console.log('Alles ok');
})();
