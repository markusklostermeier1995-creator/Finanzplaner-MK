// Browser-Test für v5.2.4: Fixkosten und Sparkonten "nur im Juni" oder "dauerhaft ab Juni". Vergleich mit der echten 5.2.3.
// Start: node tests/v5_2_4.js [Bilderordner oder -] [Zufallsläufe] [Startwert]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright'), { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen');
const root = path.join(__dirname, '..'), bilder = process.argv[2] === '-' ? '' : process.argv[2], laeufe = +process.argv[3] || 200, start = +process.argv[4] || 1;
const neu = bauen(), alt = execFileSync('git', ['show', '41dfe02:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const tests = [], test = (name, f) => tests.push([name, f]);
const E = (id, kat, name, betrag, mehr) => Object.assign({ id, katId: kat, type: 'monatsausgabe', name, betrag }, mehr), R = { scope: 'from', von: 2026 };
const stand = () => ({ format: 2, users: { 1: { id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true, budgetOrder: ['k1', 'k2', 'k3'],
  kategorien: [{ id: 'k1', name: 'Wohnen', tag: 'ausgaben', posten: [{ id: 'k1-0', name: 'Strom' }] }, { id: 'k2', name: 'Depot', tag: 'sparen', posten: [] }, { id: 'k3', name: 'Abos', tag: 'ausgaben', posten: [] }],
  plan: { '2027-06': { posten: { 'k1-0': 78 } } }, einnahmen: [{ id: 'gehalt', name: 'Gehalt' }], einnahmenStandard: { 2026: { gehalt: 3000 } }, jahre: { 2026: true, 2027: true, 2028: true },
  fixkosten: Object.fromEntries([2026, 2027, 2028].map(y => [y, [E('m', 'k1', 'Miete', 890, R), E('v', 'k1', 'Kfz', 480, Object.assign({}, R, { type: 'jahresausgabe' }))].concat(y === 2027 ? [E('e', 'k3', 'Zeitung', 20)] : [])])),
  sparkonten: Object.fromEntries([2026, 2027, 2028].map(y => [y, [E('s', 'k2', 'ETF', 250, R)]])) } } });
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  const oeffnen = async (ort = '/neu', daten = stand(), w = 390, farbe = 'light') => {
    const p = await (await browser.newContext({ viewport: { width: w, height: 844 }, colorScheme: farbe, locale: 'de-DE', serviceWorkers: 'block' })).newPage(); p.setDefaultTimeout(6000);
    p.on('pageerror', e => fehler.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /error/.test(m.text()) && !/Chart is not/.test(m.text())) fehler.push(m.text()); }); p.on('dialog', d => { fehler.push(d.message()); d.accept(); });
    await p.route(u => !u.href.startsWith(basis), r => r.abort()); await p.clock.setFixedTime(new Date('2027-06-05T10:00:00'));
    await p.goto(basis + ort); await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('gehaltsplaner_daten', d); }, JSON.stringify(daten));
    await p.reload(); await p.evaluate(() => { switchToUser('1'); currentMonth = 5; jahrOeffnen(2027); }); return p;
  };
  const neustart = async p => { await p.evaluate(() => flushPendingSave()); await p.reload(); await p.evaluate(() => { switchToUser('1'); currentMonth = 5; jahrOeffnen(2027); }); };
  // Betrag je Monat, so wie ihn die Kennzahlen rechnen; null = zählt nicht
  const werte = (p, id, von, bis, kind = 'fixkosten') => p.evaluate(([id, a, b, kind]) => { const l = []; for (let k = a; k <= b; k++) { const y = Math.floor(k / 12), it = ((allData.users[1][kind] || {})[y] || serienVorlage(kind, y)).find(i => i.id === id); l.push(it && serieAktiv(it, y, k % 12) ? serieMonatsbetrag(it, k % 12) : null); } return l.join(); }, [id, von[0] * 12 + von[1] - 1, bis[0] * 12 + bis[1] - 1, kind]);
  const F = '#fixkostenModal ', S = '#sparkontenModal ', folge = (p, m = F) => p.textContent(m + '.posten-folge'), wahl = (p, m = F) => p.innerText(m + '[aria-checked=true] strong'), ok = (p, m = F) => p.click(m + 'button:text-is("Speichern")');
  const tab = async (p, name, m = 1) => { await p.evaluate(m => { document.querySelectorAll('.accordion-content').forEach(a => a.classList.add('active')); if (!document.getElementById('tab' + m).classList.contains('active')) switchTab(m); document.querySelectorAll('.accordion-content').forEach(a => a.classList.add('active')); }, m); await p.locator('#tab' + m + ' .fixkosten-item', { hasText: name }).first().click({ position: { x: 20, y: 12 } }); };
  const budget = async (p, kat, name) => { if (!await p.isVisible('#katModal')) { await p.evaluate(() => switchTab(0)); await p.locator('#categoriesContainer .kat-card', { hasText: kat }).click(); } await p.locator('#katModalBody .subcategory-box', { hasText: name }).click({ position: { x: 20, y: 12 } }); };
  const mw = (p, w, m = F) => p.selectOption(m + '[data-teil=monat]', String(w - 1)), jw = (p, j, m = F) => p.selectOption(m + '[data-teil=jahr]', String(j)), dauerhaft = (p, m = F) => p.click(m + '[data-teil=ab]'), nur = (p, m = F) => p.click(m + '[data-teil=nur]');

  for (const [w, farbe] of [[390, 'light'], [390, 'dark'], [320, 'light'], [1280, 'light']]) test('Ablauf ' + w + ' ' + farbe, async () => {
    const p = await oeffnen('/neu', stand(), w, farbe);
    const bild = async n => { assert.ok(await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('.active > .fixkosten-modal, .active > .sparkonten-modal')].every(e => e.scrollWidth <= e.clientWidth + 1)), 'zu breit ' + n); assert.ok(!/undefined|NaN|\bnull\b/.test(await p.evaluate(() => document.body.innerText)), n); if (bilder) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(bilder, `${n}-${w}-${farbe}.png`) }); } };
    // Budgetplanung: nur im Juni, zurück in die Kategorie
    await budget(p, 'Wohnen', 'Miete'); assert.equal(await p.textContent('#modalTitle'), 'Miete'); assert.equal(await wahl(p), 'Nur im Juni 2027'); assert.equal(await p.inputValue('#modalBetrag'), '890'); assert.equal(await p.isVisible('#modalName'), false);
    await p.fill('#modalBetrag', '1000'); assert.equal(await folge(p), '€1.000,00 gilt nur im Juni 2027. Danach gilt wieder €890,00.'); await bild('1-nur'); await ok(p);
    assert.ok(await p.isVisible('#katModal')); assert.match(await p.locator('#katModalBody .posten-fix', { hasText: 'Miete' }).innerText(), /nur im Juni anders/); assert.match(await p.innerText('#katModal'), /1\.118,00/); await bild('2-kategorie');
    assert.equal(await werte(p, 'm', [2027, 4], [2027, 8]), '890,890,1000,890,890'); await neustart(p); assert.equal(await werte(p, 'm', [2027, 4], [2028, 1]), '890,890,1000,890,890,890,890,890,890,890');
    // ✕ nimmt es zurück, Escape führt in die Kategorie, Kennzahl stimmt sofort
    await budget(p, 'Wohnen', 'Miete'); assert.match(await p.innerText(F + '.serie-verlauf'), /bisher: €890,00[\s✕]*nur Juni 2027: €1\.000,00/); await p.click(F + '.serie-verlauf button'); await p.keyboard.press('Escape'); assert.ok(await p.isVisible('#katModal')); assert.ok(!await p.isVisible('#fixkostenModal')); assert.equal(await werte(p, 'm', [2027, 5], [2027, 7]), '890,890,890');
    await p.evaluate(() => closeKatModal()); assert.match(await p.textContent('#fixkostenKpiValue'), /950,00/);
    // Mieterhöhung, gilt auch 2028 und in einem neuen Jahr
    await budget(p, 'Wohnen', 'Miete'); await dauerhaft(p); await p.fill('#modalBetrag', '950'); assert.equal(await folge(p), '€950,00 gilt ab Juni 2027. Bis Mai 2027 bleibt alles, wie es ist.'); await ok(p); await p.evaluate(() => closeKatModal());
    assert.equal(await werte(p, 'm', [2027, 5], [2028, 2]), '890,950,950,950,950,950,950,950,950,950'); assert.equal(await werte(p, 'm', [2026, 12], [2026, 12]), '890'); assert.equal(await werte(p, 'm', [2029, 1], [2029, 1]), '950');
    // Tab: dasselbe Fenster, früherer Monat, die spätere Änderung bleibt; Name und Ende
    await tab(p, 'Miete'); assert.equal(await wahl(p), 'Dauerhaft ab Juni 2027'); await mw(p, 3); assert.equal(await p.inputValue('#modalBetrag'), '890'); await p.fill('#modalBetrag', '900'); assert.equal(await folge(p), '€900,00 gilt ab März 2027 bis Mai 2027. Danach bleibt es bei €950,00. Bis Februar 2027 bleibt alles, wie es ist.');
    await p.click(F + '.serie-mehr'); assert.ok(await p.isVisible('#modalBisJahr')); await bild('3-mehr'); await p.fill('#modalName', 'Wohnung'); await ok(p); assert.equal(await werte(p, 'm', [2027, 2], [2027, 7]), '890,900,900,900,950,950'); assert.deepEqual(await p.evaluate(() => [2026, 2027, 2028].map(y => allData.users[1].fixkosten[y][0].name)), ['Wohnung', 'Wohnung', 'Wohnung']);
    assert.equal(await p.textContent('#successMsgFixkosten'), '✓ "Wohnung" erfolgreich gespeichert!'); await p.waitForTimeout(150); assert.ok(await p.locator('#tab1 .fixkosten-item', { hasText: 'Wohnung' }).isVisible()); await tab(p, 'Wohnung'); await p.evaluate(() => document.querySelector('.serie-verlauf').scrollIntoView({ block: 'center' })); await bild('4-verlauf'); await p.click(F + '.fixkosten-modal-btn-cancel');
    // Enddatum: Jahr sofort da, ein gewähltes Jahr setzt den Monat
    await tab(p, 'Wohnung'); await p.click(F + '.serie-mehr'); await p.selectOption('#modalBisJahr', '2028'); assert.equal(await p.inputValue('#modalBisMonat'), '12'); await p.selectOption('#modalBisMonat', '3'); await ok(p); assert.equal(await werte(p, 'm', [2028, 2], [2028, 5]), '950,950,,'); assert.equal(await werte(p, 'm', [2029, 1], [2029, 1]), ''); assert.equal(await werte(p, 'm', [2027, 2], [2027, 7]), '890,900,900,900,950,950');
    // Jahresausgabe: je Jahr
    await tab(p, 'Kfz'); assert.equal(await p.isVisible(F + '[data-teil=monat]'), false); assert.equal(await wahl(p), 'Dauerhaft ab 2027'); await p.fill('#modalBetrag', '600'); assert.equal(await folge(p), '€600,00 gilt ab 2027. Bis 2026 bleibt alles, wie es ist.'); await bild('5-jahr'); await ok(p); assert.equal(await werte(p, 'v', [2026, 12], [2027, 1]), '40,50'); assert.equal(await werte(p, 'v', [2029, 1], [2029, 1]), '50');
    await tab(p, 'Kfz'); await nur(p); await p.fill('#modalBetrag', '720'); assert.equal(await folge(p), '€720,00 gilt nur 2027. Danach gilt wieder €600,00.'); await ok(p); assert.equal(await werte(p, 'v', [2027, 12], [2028, 1]), '60,50');
    // Neu ab August, zählt vorher nicht
    await p.click('button:has-text("+ Neue Fixkosten")'); assert.equal(await p.textContent(F + '[data-teil=wann]'), 'Ab wann?'); await p.selectOption('#modalCategory', 'k3'); await p.fill('#modalName', 'Musik'); await mw(p, 8); await p.fill('#modalBetrag', '20'); assert.equal(await folge(p), '€20,00 gilt ab August 2027. Davor zählt der Eintrag nicht.'); await bild('6-neu');
    const summe = () => p.evaluate(() => getFixkostenTotal().totalGesamt), vor = await summe(); await ok(p); assert.equal(await summe(), vor); const id = await p.evaluate(() => allData.users[1].fixkosten[2027].find(i => i.name === 'Musik').id); assert.equal(await werte(p, id, [2027, 6], [2027, 9]), ',,20,20'); assert.equal(await werte(p, id, [2028, 1], [2028, 1]), '20'); assert.match(await p.locator('#tab1 .fixkosten-item', { hasText: 'Musik' }).innerText(), /beginnt August 2027/); await p.waitForTimeout(150); await p.evaluate(() => scrollTo(0, 600)); await bild('7-tab');
    // Sparkonto aus der Budgetplanung: im Juni aussetzen
    await budget(p, 'Depot', 'ETF'); await p.fill('#sparkontenModalBetrag', '0'); assert.equal(await folge(p, S), '€0,00 gilt nur im Juni 2027. Danach gilt wieder €250,00.'); await bild('8-spar'); await ok(p, S); assert.ok(await p.isVisible('#katModal')); await p.evaluate(() => closeKatModal()); assert.equal(await werte(p, 's', [2027, 5], [2027, 7], 'sparkonten'), '250,0,250'); assert.equal(await p.textContent('#remaining'), '€0,00');
    const r = await p.evaluate(() => [szBasisFromMonth(2027, 5), szBasisFromMonth(2027, 6)].map(b => b.lines.filter(l => l.name === 'ETF')[0].betrag)); assert.deepEqual(r, [0, 250]);
  });

  test('Eintrag nur für ein Jahr, früherer Beginn, Ende, Typ, Fehlertexte', async () => {
    const p = await oeffnen();
    await tab(p, 'Zeitung'); assert.match(await folge(p), /steht nur in 2027\. Soll er danach weiterlaufen, tippe auf „Dauerhaft“/); await p.click(F + '.serie-mehr'); await p.fill('#modalName', 'Blatt'); await ok(p); assert.equal(await p.evaluate(() => allData.users[1].fixkosten[2028].length), 2);   // nur umbenannt: bleibt ein Jahr
    await tab(p, 'Blatt'); await nur(p); await p.fill('#modalBetrag', '25'); await ok(p); assert.equal(await werte(p, 'e', [2027, 5], [2028, 1]), '20,25,20,20,20,20,20,20,');
    await tab(p, 'Blatt'); await mw(p, 9); await dauerhaft(p); assert.equal(await folge(p), 'Der Betrag bleibt: €20,00 im September 2027. Der Eintrag läuft dann auch nach 2027 weiter.'); await ok(p); assert.equal(await werte(p, 'e', [2027, 6], [2028, 1]), '25,20,20,20,20,20,20,20'); assert.equal(await werte(p, 'e', [2029, 1], [2029, 1]), '20');
    // Neuer Eintrag für einen Monat
    await p.click('button:has-text("+ Neue Fixkosten")'); await p.selectOption('#modalCategory', 'k3'); await p.fill('#modalName', 'Kurs'); await nur(p); assert.equal(await p.isVisible('#modalBisMonat'), false); await mw(p, 8); await ok(p); assert.ok(await p.isVisible('#fixkostenModal')); await p.fill('#modalBetrag', '80'); await ok(p);
    const id = n => p.evaluate(n => allData.users[1].fixkosten[2027].find(i => i.name === n).id, n), kurs = await id('Kurs'); assert.equal(await werte(p, kurs, [2027, 7], [2028, 8]), ',80,,,,,,,,,,,,');
    await tab(p, 'Kurs'); assert.equal(await p.inputValue(F + '[data-teil=monat]'), '7'); await mw(p, 10); await p.fill('#modalBetrag', '90'); assert.match(await folge(p), /endet vorher/); await ok(p); assert.ok(await p.isVisible('#modalBisMonat')); assert.ok(await p.isVisible('#fixkostenModal'));
    await p.selectOption('#modalBisMonat', ''); await ok(p); assert.equal(await werte(p, kurs, [2027, 7], [2027, 11]), ',80,80,90,90');
    await tab(p, 'Kurs'); await mw(p, 3); await nur(p); assert.match(await folge(p), /beginnt erst im August 2027/); await p.fill('#modalBetrag', '70'); await dauerhaft(p); assert.equal(await folge(p), '€70,00 gilt ab März 2027 bis Juli 2027. Danach bleibt es bei €80,00.'); await ok(p); assert.equal(await werte(p, kurs, [2027, 2], [2027, 10]), ',70,70,70,70,70,80,80,90');
    // Ende vor dem Beginn
    await tab(p, 'Kurs'); await p.click(F + '.serie-mehr'); await p.selectOption('#modalBisMonat', '1'); await ok(p); assert.ok(await p.isVisible('#fixkostenModal')); await p.keyboard.press('Escape'); assert.equal(await werte(p, kurs, [2027, 3], [2027, 3]), '70');
    // Monat zu Jahr und zurück gilt fürs ganze Jahr, 2026 bleibt
    await tab(p, 'Miete'); await p.fill('#modalBetrag', '950'); await ok(p); await tab(p, 'Miete'); await p.click(F + '.serie-mehr'); await p.selectOption('#modalType', 'jahresausgabe'); await p.fill('#modalBetrag', '12000'); assert.match(await folge(p), /^€12\.000,00 gilt ab 2027\. Bis 2026/); await ok(p); assert.equal(await werte(p, 'm', [2026, 12], [2027, 2]), '890,1000,1000'); assert.equal(await werte(p, 'm', [2028, 1], [2028, 1]), '1000'); assert.ok(!await p.evaluate(() => /stufen|nurMonat/.test(JSON.stringify(allData.users[1].fixkosten[2027][0]))));
    await tab(p, 'Miete'); await p.click(F + '.serie-mehr'); await p.selectOption('#modalType', 'monatsausgabe'); await p.fill('#modalBetrag', '900'); await ok(p); assert.equal(await werte(p, 'm', [2027, 1], [2027, 2]), '900,900');
    // Anderes Jahr im selben Fenster, Liste zeigt den Jahreswechsel, ✕ nimmt ihn zurück
    await tab(p, 'Miete'); await jw(p, 2028); await mw(p, 1); await p.fill('#modalBetrag', '999'); await ok(p); assert.equal(await werte(p, 'm', [2027, 12], [2028, 2]), '900,999,999'); await tab(p, 'Miete'); assert.match(await p.innerText(F + '.serie-verlauf'), /ab Januar 2028: €999,00/); await p.click(F + '.serie-verlauf button'); assert.equal(await werte(p, 'm', [2027, 12], [2028, 2]), '900,900,900'); await p.keyboard.press('Escape');
    // Namen mit HTML bleiben Text
    await tab(p, 'Miete'); await p.click(F + '.serie-mehr'); await p.fill('#modalName', '<img src=x onerror=alert(1)>'); await ok(p); assert.equal(await p.locator('#tab1 img').count(), 0);
  });
  test('"Nur 2027" aus älteren Ständen: dauerhaft machen', async () => {
    const d = stand(); Object.assign(d.users[1].fixkosten[2027][0], { betrag: 930, ov: true }); const p = await oeffnen('/neu', d);
    await tab(p, 'Miete'); await p.fill('#modalBetrag', '970'); await ok(p); assert.equal(await werte(p, 'm', [2027, 5], [2028, 1]), '930,970,970,970,970,970,970,970,970');
    const q = await oeffnen('/neu', d); await tab(q, 'Miete'); await dauerhaft(q); assert.match(await folge(q), /€930,00 gilt ab Juni 2027/); await ok(q); assert.equal(await werte(q, 'm', [2027, 5], [2028, 1]), '930,930,930,930,930,930,930,930,930');
  });
  test('Neues Jahr und Jahr entfernen', async () => {
    const p = await oeffnen(); await p.evaluate(() => { serieStufeSetzen('fixkosten', 2027, 5, 'e', 30); serieNurSetzen('fixkosten', 2027, 6, 'e', 99); serieStufeSetzen('fixkosten', 2027, 5, 'm', 950); serieNurSetzen('fixkosten', 2027, 11, 'm', 1); jahrAnlegen(2029, 2027, false, true); jahrAnlegen(2025, 2027, false, true); });
    assert.equal(await werte(p, 'e-2029', [2029, 1], [2029, 12]), Array(12).fill(30).join()); assert.equal(await werte(p, 'e-2025', [2025, 1], [2025, 12]), Array(12).fill(20).join()); assert.equal(await werte(p, 'm', [2029, 1], [2029, 12]), Array(12).fill(950).join());
    await p.evaluate(() => { jahrEntfernen(2028); jahrEntfernen(2029); jahrEntfernen(2026); }); assert.equal(await werte(p, 'm', [2027, 5], [2028, 1]), '890,950,950,950,950,950,950,1,950');
    // Ein Jahr, in dem nur ein Eintrag mit späterem Beginn steht, ist angelegt
    assert.ok(await p.evaluate(() => { const u = allData.users[1]; u.jahre = {}; u.plan = {}; u.fixkosten = { 2027: [{ id: 'x', katId: 'k1', type: 'monatsausgabe', name: 'X', betrag: 5, scope: 'from', von: 2027, start: '2027-08' }] }; u.sparkonten = {}; u.einnahmenStandard = { 2026: { gehalt: 1 } }; jahreGesehen = {}; return jahreListe().includes(2027); }));
  });
  // Vorhandene Daten: jede Kennzahl jedes Monats wie in 5.2.3, und Öffnen schreibt nichts
  test('Zufallsstände: alle Zahlen wie in 5.2.3', async () => {
    const [a, b] = [await oeffnen('/alt'), await oeffnen('/neu')];
    const lauf = ([n, start]) => { let g = start * 7919 % 2147483647; const R = n => (g = g * 16807 % 2147483647) % n, aus = []; let nr = 0; serienNewId = () => 's' + nr++;
      for (let l = 0; l < n; l++) {
        const u = allData.users[1]; ['fixkosten', 'sparkonten'].forEach(k => { u[k] = {}; }); delete u.reihen; delete u.serienEnde; u.jahre = { 2026: true, 2027: true }; jahreGesehen = {};
        for (let s = 0; s < 12; s++) { const kind = R(3) ? 'fixkosten' : 'sparkonten'; currentYear = 2026 + R(3); currentMonth = R(12); const liste = serienList(kind), i = R(liste.length + 2), sc = ['year', 'from', 'all'][R(3)];
          const d = { type: R(4) ? 'monatsausgabe' : 'jahresausgabe', katId: kind === 'fixkosten' ? (R(2) ? 'k1' : 'k3') : 'k2', category: undefined, name: 'N' + R(9), betrag: R(5) ? R(99999) / 100 : String(R(999)), bis: R(4) ? '' : (2026 + R(3)) + '-' + String(1 + R(12)).padStart(2, '0') };
          if (i >= liste.length) serienSaveItem(kind, -1, d, sc === 'all' ? 'from' : sc); else if (R(6)) serienSaveItem(kind, i, d, liste[i].scope === 'from' ? sc : sc === 'all' ? 'year' : sc); else serienDeleteItem(kind, i, sc); if (!R(5) && jahreListe().length < 5) jahrAnlegen(Math.max(...jahreListe()) + 1, 2027, false, !!R(2)); }
        const vorher = cloudCanonical(u), z = [];
        jahreListe().concat(2032).forEach(y => { for (let m = 0; m < 12; m++) { currentYear = y; currentMonth = m; const f = getFixkostenTotal(), s = getSparkontenTotal(); z.push(JSON.stringify([f, s, precomputeFixkostenChartData(), precomputeSparkontenChartData(), szBasisFromMonth(y, m).lines.map(x => [x.name, x.betrag])])); } delete u.fixkosten[2032]; delete u.sparkonten[2032]; });
        aus.push(vorher + jahreListe() + z.join());
      } return aus; };
    const n = Math.round(laeufe / 2), x = await a.evaluate(lauf, [n, start]), y = await b.evaluate(lauf, [n, start]); assert.equal(x.length, n); assert.ok(x[0].length > 5000); x.forEach((t, i) => assert.ok(t === y[i], 'Stand ' + i));
    // Alle Fenster öffnen und schließen: Daten unverändert
    const unv = await b.evaluate(() => { currentYear = 2027; const v = cloudCanonical(allData); serienList('fixkosten').forEach((_, i) => { openFixkostenModal(i); closeFixkostenModal(); openFixkostenModal(i); serieTeil('[data-teil=ab]').click(); serieFeld('Betrag').value = '123'; serieFeld('Betrag').oninput(); closeFixkostenModal(); }); return v === cloudCanonical(allData); }); assert.ok(unv);
  });
  // Zufall gegen ein einfaches Rechenmodell: ein Betrag je Monat über fünf Jahre
  test('Zufall: ' + laeufe + ' Läufe gegen ein Rechenmodell', async () => {
    const p = await oeffnen(); const r = await p.evaluate(([laeufe, start]) => {
      let g = start * 104729 % 2147483647; const R = n => (g = g * 16807 % 2147483647) % n, fehler = []; let schritte = 0;
      for (let l = 0; l < laeufe && fehler.length < 4; l++) {
        const u = allData.users[1]; u.jahre = { 2026: true, 2027: true }; delete u.reihen; u.fixkosten = { 2026: [{ id: 'm', katId: 'k1', type: 'monatsausgabe', name: 'M', betrag: 100, scope: 'from', von: 2026 }] }; jahreGesehen = {}; ensureSerienForYear('fixkosten', 2027);
        const N = 72, basis = Array(N).fill(100), nur = {}, was = []; let max = 2027;   // basis = Stand ohne einzelne Monate
        for (let s = 0; s < 14; s++) {
          const art = R(8), k = R((max - 2025) * 12), y = 2026 + Math.floor(k / 12), m = k % 12, b = 1 + R(6);
          if (art === 0 && max < 2030) { max++; jahrAnlegen(max, null); was.push('Jahr ' + max); }
          else if (art < 4) { serieNurSetzen('fixkosten', y, m, 'm', b); if (b === basis[k]) delete nur[k]; else nur[k] = b; was.push('nur ' + k + '=' + b); }
          else { serieNurSetzen('fixkosten', y, m, 'm', null); serieStufeSetzen('fixkosten', y, m, 'm', b); delete nur[k]; const alt = basis[k]; for (let j = k; j < N && basis[j] === alt; j++) basis[j] = b; was.push('ab ' + k + '=' + b); }
          allData = JSON.parse(JSON.stringify(allData));
          for (let j = 0; j < N; j++) { const yy = 2026 + Math.floor(j / 12), it = (allData.users[1].fixkosten[yy] || serienVorlage('fixkosten', yy)).find(i => i.id === 'm'), soll = nur[j] !== undefined ? nur[j] : basis[j]; if (!it || serieBetrag(it, j % 12) !== soll) { fehler.push([l, was.join(' '), j, soll, it && serieBetrag(it, j % 12)]); break; } }
          schritte++;
        }
      } return { fehler: fehler.slice(0, 3), schritte };
    }, [laeufe, start]); assert.deepEqual(r.fehler, []); assert.equal(r.schritte, laeufe * 14);
  });
  test('Pflicht-Update: Datenversion 5, 5.2.3 nimmt neue Stände nicht an', async () => {
    const a = await oeffnen('/alt'), b = await oeffnen('/neu'); assert.equal(await b.evaluate(() => DATA_FORMAT), 5); assert.equal(await a.evaluate(() => dataFormatTooNew(5)), true); assert.equal(await b.evaluate(() => dataFormatTooNew(4)), false);
  });
  let schlecht = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let t; (t = tests.shift());) try { await t[1](); console.log('ok  ' + t[0]); } catch (e) { schlecht++; console.log('FEHLER ' + t[0] + '\n' + e.stack.slice(0, 1100)); } }));
  if (fehler.length) { schlecht++; console.log('Seitenfehler', [...new Set(fehler)].slice(0, 5)); }
  await browser.close(); srv.close(); process.exitCode = schlecht ? 1 : 0;
})();
