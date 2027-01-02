// Browser-Test für v5.2.1.1: offenes Feld beim Schließen, genaue Cent, Sonderzeichen in Namen, Kategorien nur aus Symbolen.
// Start: node tests/v5_2_1_1.js [Bilderordner]. Läuft auch gegen die echte 5.2.1 (ae2a424), dort müssen die Fehler auftreten.
// Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright'), http = require('http'), assert = require('assert'), { execFileSync } = require('child_process');
const { bauen } = require('../bauen');
const KEY = 'gehaltsplaner_daten', bilder = process.argv[2];
const boese = '<img src=x onerror="window.boese=1">';
const fix = (id, katId, name, betrag, type = 'monatsausgabe') => ({ id, katId, name, betrag, type });
const stand = () => JSON.stringify({ format: 2, users: {
  1: { id: '1', name: 'Tina ' + boese, avatar: 'T', kategorienInitialized: true, einnahmenStandard: { 2026: { gehalt: 2500.5 } },
    kategorien: [{ id: 'k1', name: '🎁', tag: 'ausgaben', posten: [{ id: 'p1', name: '🚲' }] }, { id: 'k2', name: '🚗', tag: 'ausgaben', posten: [] }, { id: 'k3', name: 'Doppelt', tag: 'ausgaben', posten: [] }, { id: 'k4', name: 'Doppelt', tag: 'ausgaben', posten: [] }, { id: 'k5', name: 'A ' + boese, tag: 'ausgaben', posten: [] }, { id: 'k6', name: '⚠️ Notfall', tag: 'sparen', posten: [] }],
    plan: { '2027-01': { posten: { p1: 100.4 } }, '2027-02': { posten: { p1: 7 } } },
    fixkosten: { 2027: [fix('f1', 'k1', 'Monitor 27" Rate', 10), fix('f2', 'k2', "Tom's " + boese, 20.000000000000004), fix('f3', 'k3', 'Eins', 100, 'jahresausgabe'), fix('f4', 'k4', 'Zwei', 100, 'jahresausgabe'), fix('f5', 'k5', 'Drei', 100, 'jahresausgabe')] },
    sparkonten: { 2027: [fix('s1', 'k6', 'Topf "A" ' + boese, 50.25), fix('s2', 'weg', 'Alt', 1)] } },
  2: { id: '2', name: 'Uwe ' + boese, avatar: 'U', kategorienInitialized: true, kategorien: [], plan: {}, fixkosten: {}, sparkonten: {} } } });
const proben = [];
const probe = (nr, name, f) => proben.push({ nr, name, f });

// 11: tippen und schließen, ohne das Feld zu verlassen
const schliessen = async p => { await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide'))); return p.evaluate(k => JSON.parse(localStorage.getItem(k)).users[1], KEY); };
probe(11, 'Posten', async p => { await p.evaluate(() => openKatModal(0)); await p.fill('#posten_p1', '55.5'); assert.equal((await schliessen(p)).plan['2027-01'].posten.p1, 55.5); });
probe(11, 'Posten, App im Hintergrund, dann weitertippen', async p => {
  await p.evaluate(() => openKatModal(0)); await p.click('#posten_p1'); await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('12');
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).users[1].plan['2027-01'].posten.p1, KEY), 12);
  await p.keyboard.type('00'); await p.keyboard.press('Tab'); assert.equal(await p.inputValue('#posten_p1'), '1200'); const u = await schliessen(p); assert.equal(u.plan['2027-01'].posten.p1, 1200); assert.equal(u.plan['2027-02'].posten.p1, 7); });
probe(11, 'Einnahmen', async p => { await p.evaluate(() => openIncomeModal()); await p.fill('#monthlyIncome', '3000.25'); assert.equal((await schliessen(p)).plan['2027-01'].einnahmen.gehalt, 3000.25); });
probe(11, 'Standard-Gehalt', async p => { await p.evaluate(() => openIncomeModal()); await p.evaluate(() => { for (let e = document.getElementById('standardGehaltInput'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await p.locator('#standardGehaltInput').evaluate(f => { f.focus(); f.value = '2700'; f.dispatchEvent(new Event('input', { bubbles: true })); }); assert.equal((await schliessen(p)).einnahmenStandard[2027].gehalt, 2700); });
// Muss auch vorher schon stimmen (nr 0): nichts Falsches speichern
probe(0, 'Unlesbar und unberührt bleibt alles', async p => {
  await p.evaluate(() => openKatModal(0)); await p.click('#posten_p1'); await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('12-5'); assert.equal((await schliessen(p)).plan['2027-01'].posten.p1, 100.4);
  await p.evaluate(() => { closeKatModal(); openIncomeModal(); }); await p.focus('#monthlyIncome'); const u = await schliessen(p); assert.equal(u.plan['2027-01'].einnahmen, undefined); assert.deepEqual(u.einnahmenStandard, { 2026: { gehalt: 2500.5 } }); });

// 13: Kennzahlen auf den Cent, Karten ergeben zusammen die Kennzahl (drei Jahresausgaben zu je 8,33)
const kpi = p => p.evaluate(() => { updateSummary(); return ['income', 'spent', 'remaining', 'saldo'].map(i => document.getElementById(i).textContent); });
probe(13, 'Kennzahlen', async p => { assert.deepEqual(await kpi(p), ['€2.500,50', '€156,39', '€50,25', '€2.293,86']); });
probe(13, 'Karten und Kennzahlen', async p => { const x = await p.evaluate(() => { updateSummary(); const z = t => Math.round(parseFloat(t.replace(/[€.]/g, '').replace(',', '.')) * 100); return [...document.querySelectorAll('.kat-card-total')].reduce((s, e) => s + z(e.textContent), 0) + 100 - z(document.getElementById('spent').textContent) - z(document.getElementById('remaining').textContent); }); assert.equal(x, 0); });   // 1 € liegt in einer gelöschten Kategorie ohne Karte
probe(13, 'Saldo um null', async p => {
  const mit = b => p.evaluate(b => { setMonatsEinnahme(2027, 0, b); updateSummary(); const s = document.getElementById('saldo'); return [s.textContent, s.style.color]; }, b);
  assert.deepEqual(await mit(206.24), ['-€0,40', 'rgb(239, 68, 68)']); assert.deepEqual(await mit(206.64), ['€0,00', 'rgb(16, 185, 129)']); });
probe(13, 'Schnellrechner', async p => {
  await p.evaluate(() => { const b = szBasisFromMonth(2027, 0); szList().push({ id: 'z', name: 'Z', income: b.income, basis: { y: 2027, m: 0 }, lines: b.lines, created: 1 }); switchTab(4); szOpenId = 'z'; renderSzenarien(); szEditIncome(2501); });
  assert.deepEqual(await p.evaluate(() => ['szAus', 'szSpar', 'szSaldo', 'szDeltaIncome', 'szDeltaAus', 'szDeltaQuote'].map(i => document.getElementById(i).textContent)), ['€156,39', '€50,25', '€2.294,36', '+0,50 € ggü. Ist', 'wie Ist', 'wie Ist']); });

probe(0, 'Krumme Monatsbeträge stehen mit zwei Stellen im Feld', async p => { assert.equal(await p.inputValue('#fix_f2'), '20'); });

// 15: Namen sind Text
probe(15, 'Fixkosten mit Anführungszeichen löschen', async p => { await p.evaluate(() => { switchTab(1); document.querySelectorAll('#fixkostenCategoryContainer .accordion-content').forEach(e => e.classList.add('active')); });
  await p.locator('#fixkostenCategoryContainer .fixkosten-item', { hasText: 'Monitor' }).locator('.btn-danger').click({ timeout: 1500 }); assert.equal(await p.locator('#fixkostenModal.active').count(), 0); assert.equal(await p.textContent('#deleteItemName'), 'Monitor 27" Rate'); });
probe(15, 'Sparkonten mit Anführungszeichen löschen', async p => { await p.evaluate(() => { switchTab(2); document.querySelectorAll('#sparkontenCategoryContainer .accordion-content').forEach(e => e.classList.add('active')); });
  await p.locator('#sparkontenCategoryContainer .fixkosten-item', { hasText: 'Topf' }).locator('.btn-danger').click({ timeout: 1500 }); assert.equal(await p.textContent('#deleteItemNameSparkonten'), 'Topf "A" ' + boese); });
probe(15, 'Kein Name läuft als Code', async p => { for (const t of [0, 1, 2, 3, 4]) await p.evaluate(t => switchTab(t), t); await p.evaluate(() => { document.getElementById('sparkontenMonthlyPerCategory') && updateSparkontenMonthlyDisplay(); document.body.insertAdjacentHTML('beforeend', createLegendHtml(['<img src=x onerror="window.boese=1">'], [1], ['#000'], 1) + createLegendHtmlGesamt(['<img src=x onerror="window.boese=1">'], [1], ['#000'], 1)); renderUserMenuGrid(); }); await p.waitForTimeout(80); await p.evaluate(() => { currentUser = null; showWelcomeScreen(); }); await p.waitForTimeout(80);
  assert.equal(await p.evaluate(() => window.boese), undefined); assert.equal(await p.locator('img[src="x"]').count(), 0); });

// 19: jede Kategorie für sich
probe(19, 'Symbole öffnen die richtige Kategorie', async p => { await p.evaluate(() => switchTab(1)); const k = p.locator('#fixkostenCategoryContainer .accordion-header'); await k.filter({ hasText: '🚗' }).click();
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#fixkostenCategoryContainer .accordion-header.active')].map(e => e.textContent.trim().slice(0, 2))), ['🚗']); });
probe(19, 'Gleiche Namen bleiben getrennt', async p => { await p.evaluate(() => switchTab(1)); assert.equal(await p.locator('#fixkostenCategoryContainer .accordion-header', { hasText: 'Doppelt' }).count(), 2); });
probe(19, 'Nach dem Speichern öffnet sich die richtige', async p => { await p.evaluate(() => { switchTab(1); openFixkostenModal(1); document.getElementById('modalBetrag').value = '21'; saveFixkostenFromModal(); }); await p.waitForTimeout(200); assert.match(await p.textContent('#fixkostenCategoryContainer .accordion-header.active'), /🚗/); });
probe(19, 'Kategorie mit ⚠️ im Namen gilt nicht als gelöscht', async p => { await p.evaluate(() => switchTab(2)); assert.equal(await p.locator('#sparkontenCategoryContainer .accordion-header', { hasText: 'Notfall' }).count(), 1); });
probe(19, 'Posten nur aus Symbolen sind verschieden', async p => { assert.deepEqual(await p.evaluate(() => [postenKey('🎁') === postenKey('🚗'), postenKey('Öl') === postenKey('Äl'), postenKey('Kfz-Steuer') === postenKey('kfz steuer')]), [false, false, true]); });

(async () => {
  const browser = await chromium.launch(require('./hilfen').ohneInternet), neu = bauen(), alt = execFileSync('git', ['show', 'ae2a424:index.html'], { cwd: __dirname + '/..', encoding: 'utf8', maxBuffer: 1e8 });
  let html, schlecht = 0;
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0), ort = 'http://localhost:' + srv.address().port;
  const lauf = async ({ f }, opt = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', serviceWorkers: 'block', ...opt });
    await ctx.route(u => !u.href.startsWith(ort), r => r.abort());
    const p = await ctx.newPage(), fehler = []; p.setDefaultTimeout(4000); p.on('pageerror', e => fehler.push(e.message));
    try {
      await p.goto(ort); await p.evaluate(([k, d]) => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem(k, d); }, [KEY, stand()]); await p.reload();
      await p.evaluate(() => { switchToUser('1'); switchTab(0); currentYear = 2027; currentMonth = 0; jahrAnzeigePruefen(); renderInputs(); renderFixkosten(); renderSparkonten(); }); await p.waitForTimeout(60);
      await f(p); assert.deepEqual(fehler, []); return '';
    } catch (e) { return e.message.split('\n').slice(0, 12).join(' | ').slice(0, 400); } finally { await ctx.close(); }
  };
  for (const t of proben) {
    html = neu; const a = await lauf(t); html = alt; const b = await lauf(t);
    const ok = !a && (t.nr === 0 ? !b : !!b); if (!ok) schlecht++;
    console.log(ok ? 'ok    ' : 'FEHLER', t.nr || '-', t.name, a ? '\n   neu: ' + a : '', ok ? '' : '\n   5.2.1: ' + (b || 'läuft durch'));
  }
  if (bilder) { html = neu; for (const [n, width, colorScheme] of [['320', 320, 'light'], ['390-dunkel', 390, 'dark']]) for (const t of [0, 1]) {
    const e = await lauf({ f: async p => { await p.evaluate(t => { switchTab(t); document.querySelectorAll('#fixkostenCategoryContainer .accordion-content').forEach(e => e.classList.add('active')); }, t); await p.waitForTimeout(200); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'zu breit'); await p.screenshot({ path: `${bilder}/${n}-${t}.png` }); } }, { viewport: { width, height: 844 }, colorScheme });
    if (e) { schlecht++; console.log('FEHLER Bild', n, t, e); } } }
  await browser.close(); srv.close(); process.exitCode = schlecht ? 1 : 0;
})();
