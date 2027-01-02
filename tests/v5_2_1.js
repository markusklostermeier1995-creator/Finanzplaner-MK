// Browser-Test für v5.2.1: Posten direkt in der Budgetplanung bearbeiten, neuer Posten mit Betrag, Name von Fixkosten und Sparkonten.
// Start: node tests/v5_2_1.js [Bilderordner]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright'), http = require('http'), assert = require('assert');
const { bauen } = require('../bauen');
const KEY = 'gehaltsplaner_daten', bilder = process.argv[2];
const monate = (y, o) => Object.fromEntries([...Array(12)].map((_, m) => [y + '-' + String(m + 1).padStart(2, '0'), { posten: Object.assign({}, o) }]));
const stand = () => {
  const miete = { id: 'f1', katId: 'k1', name: 'Miete', type: 'monatsausgabe', betrag: 890, scope: 'from', von: 2026 };
  const d = { format: 2, users: { 1: { id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true,
    kategorien: [{ id: 'k1', name: 'Wohnen', tag: 'ausgaben', posten: [{ id: 'k1-0', name: 'Strom' }] }, { id: 'k2', name: 'Leben', tag: 'ausgaben', posten: [{ id: 'k2-0', name: 'Lebensmittel' }, { id: 'k2-1', name: 'Freizeit' }, { id: 'k2-2', name: 'Kleidung' }, { id: 'k2-3', name: 'Kurs', von: '2027-02', bis: '2027-05', aus: ['2027-04'] }] }, { id: 'k3', name: 'Depot', tag: 'sparen', posten: [] }],
    plan: Object.assign(monate(2026, { 'k2-0': 380 }), monate(2027, { 'k1-0': 78, 'k2-0': 400, 'k2-1': 120 })), einnahmenStandard: { 2026: { gehalt: 3350 } },
    fixkosten: { 2026: [Object.assign({}, miete)], 2027: [Object.assign({}, miete, { betrag: 900, ov: true }), { id: 'f2', katId: 'k1', name: 'Versicherung', type: 'jahresausgabe', betrag: 540, bis: '2027-12' }] }, sparkonten: { 2027: [{ id: 'p1', katId: 'k3', name: 'ETF', type: 'monatsausgabe', betrag: 200, scope: 'from', von: 2027 }] } } } };
  d.users[1].plan['2027-06'].posten['k2-1'] = 200; return d;
};
(async () => {
  const html = bauen(), srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0), ort = 'http://localhost:' + srv.address().port, b = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  try { for (const [n, width, colorScheme] of [['hell', 390, 'light'], ['dunkel', 320, 'dark'], ['mac', 1280, 'light']]) {
    const ctx = await b.newContext({ viewport: { width, height: 844 }, colorScheme, locale: 'de-DE', serviceWorkers: 'block' }); await ctx.route(u => !u.href.startsWith(ort), r => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => fehler.push(e.stack)); p.on('dialog', d => { fehler.push('Dialog: ' + d.message()); d.accept(); });
    await p.goto(ort); await p.evaluate(([k, d]) => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem(k, d); }, [KEY, JSON.stringify(stand())]); await p.reload();
    const gehe = async (y, m) => { await p.evaluate(([y, m]) => { if (activeKatIdx !== null) closeKatModal(); switchTab(0); currentYear = y; currentMonth = m; jahrAnzeigePruefen(); renderInputs(); }, [y, m]); await p.waitForTimeout(40); };
    const bild = async t => { await p.waitForTimeout(120); const x = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.modal.active .modal-content')].map(m => m.scrollWidth - m.clientWidth - 1)]); assert.ok(x.every(v => v <= 0), 'zu breit ' + t + ' ' + x); if (bilder) await p.screenshot({ path: `${bilder}/${n}-${t}.png` }); };
    const gespeichert = () => p.evaluate(k => { flushPendingSave(); return JSON.parse(localStorage.getItem(k)).users[1]; }, KEY), plan = async (id, ...m) => { const u = await gespeichert(); return m.map(x => ((u.plan[x] || { posten: {} }).posten[id])); };
    const kat = t => p.locator('#categoriesContainer .kat-card', { hasText: t }).click(), tipp = t => p.locator('#katModalBody .posten-name', { hasText: t }).click(), ok = () => p.click('#postenModal .btn-primary'), folge = () => p.textContent('#postenFolge'), wahl = i => p.locator('#postenBereich button').nth(i).click();
    const auf = () => p.locator('#postenModal.active').count(), katAuf = () => p.locator('#katModal.active').count(), fehlt = f => p.textContent('#posten' + f + 'Fehler');
    await p.evaluate(() => { switchToUser('1'); }); await gehe(2027, 2);

    // Name und Betrag nur für diesen Monat
    await kat('Leben'); await bild('1-kategorie'); await tipp('Lebensmittel'); assert.equal(await p.inputValue('#postenModalBetrag'), '400,00'); assert.match(await folge(), /in allen Monaten/); await bild('2-posten');
    await p.fill('#postenModalName', 'Einkaufen'); await p.fill('#postenModalBetrag', '1.420,50'); assert.equal(await folge(), '„Lebensmittel“ heißt dann überall „Einkaufen“. €1.420,50 gilt nur im März 2027.'); await ok();
    assert.equal(await auf(), 0); assert.equal(await katAuf(), 1); assert.match(await p.textContent('#katModalSum'), /1\.540,50/); assert.deepEqual(await plan('k2-0', '2026-03', '2027-02', '2027-03', '2027-04'), [380, 400, 1420.5, 400]); await bild('3-gespeichert');
    // Nur der Name: Der Betrag bleibt, auch wenn keiner eingetragen ist. Name ist Text, kein HTML
    await tipp('Kleidung'); await p.fill('#postenModalName', '<i>Mode</i>'); await p.keyboard.press('Enter'); assert.equal(await auf(), 0); assert.equal(await p.locator('#katModalBody i').count(), 0); assert.deepEqual(await plan('k2-2', '2027-03'), [undefined]);
    // Ab diesem Monat, der Juni wird vorher genannt
    await tipp('Freizeit'); await p.fill('#postenModalBetrag', '150'); await wahl(1); assert.equal(await folge(), '€150,00 gilt von März 2027 bis Dezember 2027. Juni 2027 (bisher €200,00) wird überschrieben.'); await bild('4-ab'); await ok(); assert.deepEqual(await plan('k2-1', '2027-02', '2027-03', '2027-06', '2027-12'), [120, 150, 150, 150]);
    // "Ab" ohne neuen Betrag verteilt den heutigen; 0 löscht; Posten mit Zeitraum und Lücke
    await tipp('Kurs'); assert.match(await folge(), /Februar 2027 bis Mai 2027, mit Lücken/); await p.fill('#postenModalBetrag', '-20,5'); await wahl(1); await ok(); assert.deepEqual(await plan('k2-3', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'), [undefined, -20.5, undefined, -20.5, undefined]); await tipp('Kurs'); await p.fill('#postenModalBetrag', '0'); await ok(); assert.deepEqual(await plan('k2-3', '2027-03', '2027-05'), [undefined, -20.5]);
    await tipp('Einkaufen'); await wahl(1); await ok(); assert.deepEqual(await plan('k2-0', '2027-02', '2027-12'), [400, 1420.5]);
    // Falsche Eingaben, Danebentippen, Escape
    await tipp('Freizeit'); await p.fill('#postenModalName', ' '); await ok(); assert.equal(await fehlt('Name'), 'Bitte einen Namen eingeben.'); await p.fill('#postenModalName', 'einkaufen'); await ok(); assert.match(await fehlt('Name'), /gibt es in Leben/); await bild('5-fehler'); await p.fill('#postenModalName', 'Hobby');
    for (const t of ['12-5', 'abc', '1,2,3', '1,200.50', '-']) { await p.fill('#postenModalBetrag', t); await ok(); assert.match(await fehlt('Betrag'), /47,80/, t); } await p.mouse.click(3, 3); assert.equal(await auf(), 1);
    await p.keyboard.press('Escape'); assert.equal(await auf(), 0); assert.equal(await katAuf(), 1); assert.equal((await gespeichert()).kategorien[1].posten[1].name, 'Freizeit'); await tipp('Freizeit'); await p.mouse.click(3, 3); assert.equal(await auf(), 0);
    assert.deepEqual(await p.evaluate(() => ['47,80', '47.8', '1.200,50', '1.200', '0,5', ',5', '€ 12', '', '0.500'].map(betragLesen)), [47.8, 47.8, 1200.5, 1200, 0.5, 0.5, 12, 0, 0.5]);
    // Das Betragsfeld geht weiter direkt, eine offene Eingabe zählt beim Antippen des Namens. Löschen und Abbrechen führen zurück
    await p.fill('#posten_k2-1', '33'); await tipp('Freizeit'); assert.equal(await p.inputValue('#postenModalBetrag'), '33,00'); await p.click('#postenLoeschen'); assert.ok(await p.locator('#postenDeleteModal').isVisible()); await p.locator('#postenDeleteModal button', { hasText: 'Abbrechen' }).click(); assert.equal(await katAuf(), 1); await tipp('Freizeit'); await p.click('#postenLoeschen'); await p.evaluate(() => confirmDeletePosten()); assert.equal(await p.locator('#posten_k2-1').count(), 0); assert.deepEqual(await plan('k2-1', '2027-03', '2027-05'), [undefined, 150]);

    // Neuer Posten: Betrag ist Pflicht, 0 erlaubt
    const neu = async (name, betrag, zeit) => { await p.evaluate(() => katAddPosten()); await p.fill('#postenModalName', name); if (zeit) await p.evaluate(z => postenScopePreset(z), zeit); if (betrag !== undefined) await p.fill('#postenModalBetrag', betrag); await ok(); }, idVon = async name => (await gespeichert()).kategorien[1].posten.find(x => x.name === name).id;
    await p.evaluate(() => katAddPosten()); assert.ok(!(await p.locator('#postenLoeschen').isVisible()) && !(await p.locator('#postenBereich').isVisible())); await bild('6-neu'); await p.keyboard.press('Escape');
    await neu('Geschenk'); assert.match(await fehlt('Betrag'), /0 ist auch erlaubt/); await bild('7-pflicht'); await p.fill('#postenModalBetrag', '25'); await ok(); assert.equal(await p.inputValue('#posten_' + await idVon('Geschenk')), '25'); assert.deepEqual(await plan(await idVon('Geschenk'), '2027-02', '2027-03', '2027-04'), [undefined, 25, undefined]);
    await neu('Nichts', '0'); assert.deepEqual(await plan(await idVon('Nichts'), '2027-03'), [undefined]); await neu('Sport', '30', 'from'); assert.deepEqual(await plan(await idVon('Sport'), '2027-02', '2027-03', '2027-12', '2028-01'), [undefined, 30, 30, undefined]); await neu('Tee', '5', 'year'); assert.deepEqual(await plan(await idVon('Tee'), '2026-12', '2027-01', '2027-12'), [undefined, 5, 5]); assert.deepEqual(await p.evaluate(() => jahreListe()), [2026, 2027]); await neu('Tee', '5'); assert.match(await fehlt('Name'), /gibt es/); await p.keyboard.press('Escape');

    // Fixkosten und Sparkonten: nur der Name, in allen Jahren; der Betrag führt in den Tab
    await gehe(2027, 2); await kat('Wohnen'); await p.locator('.posten-fix', { hasText: 'Miete' }).click({ position: { x: 20, y: 60 } }); assert.ok(!(await p.locator('#postenModalBetrag').isVisible())); await p.fill('#postenModalName', 'Warmmiete'); assert.equal(await folge(), '„Miete“ heißt dann überall „Warmmiete“. Der Betrag bleibt: €900,00 im Monat.'); await bild('8-fix'); await ok(); let u = await gespeichert();
    assert.deepEqual([2026, 2027].map(y => { const f = u.fixkosten[y].find(x => x.id === 'f1'); return [f.name, f.betrag, !!f.ov]; }), [['Warmmiete', 890, false], ['Warmmiete', 900, true]]); await tipp('Warmmiete'); await ok(); assert.deepEqual((await gespeichert()).fixkosten, u.fixkosten);   // ohne Änderung bleibt alles gleich
    await tipp('Versicherung'); await p.fill('#postenModalName', 'Hausrat'); assert.equal(await folge(), '„Versicherung“ heißt dann 2027 „Hausrat“. Der Betrag bleibt: €540,00 im Jahr.'); await ok(); u = await gespeichert(); assert.deepEqual(u.fixkosten[2027][1], { id: 'f2', katId: 'k1', name: 'Hausrat', type: 'jahresausgabe', betrag: 540, bis: '2027-12' });
    await tipp('Hausrat'); await p.click('#postenZumTab'); assert.ok(await p.locator('#tab1').isVisible()); assert.equal(await p.inputValue('#modalName'), 'Hausrat'); await bild('9-tab'); await p.evaluate(() => closeFixkostenModal()); await gehe(2027, 2); assert.equal(await katAuf(), 0);
    await kat('Depot'); await tipp('ETF'); await p.click('#postenZumTab'); assert.ok(await p.locator('#tab2').isVisible()); assert.equal(await p.inputValue('#sparkontenModalName'), 'ETF'); await p.evaluate(() => closeSparkontenModal());
    // Dezember im letzten Jahr: keine Auswahl. Dezember davor: über die Jahresgrenze
    await gehe(2027, 11); await kat('Wohnen'); await tipp('Strom'); assert.ok(!(await p.locator('#postenBereich').isVisible())); await p.keyboard.press('Escape'); await gehe(2026, 11); await kat('Wohnen'); await tipp('Strom'); await p.fill('#postenModalBetrag', '90'); await wahl(1); assert.match(await folge(), /von Dezember 2026 bis Dezember 2027/); await ok(); assert.deepEqual(await plan('k1-0', '2026-11', '2026-12', '2027-12'), [undefined, 90, 90]);
    await p.reload(); await p.evaluate(() => switchToUser('1')); assert.deepEqual(await plan('k1-0', '2026-12'), [90]); console.log('ok  ' + n); await ctx.close();
  } } finally { await b.close(); srv.close(); }
  assert.deepEqual(fehler, []);
})().catch(e => { console.error(e.stack.slice(0, 1200)); process.exit(1); });
