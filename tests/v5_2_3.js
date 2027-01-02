// Browser-Test für v5.2.3: auch das letzte Jahr entfernen und neu anfangen. Alle Daten sind erfunden, das Internet ist gesperrt.
// Start: node tests/v5_2_3.js [Bilderordner]. Vergleicht das Ergebnis mit dem Lesen in der echten 5.2.2.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite'), bilder = process.argv[2], KEY = 'gehaltsplaner_daten';
const alt = execFileSync('git', ['show', '96d9393:index.html'], { cwd: path.join(__dirname, '..'), maxBuffer: 1e8 }).toString();
(async () => {
  const neu = bauen(), srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0), ort = 'http://localhost:' + srv.address().port, fehler = [], b = await chromium.launch(require('./hilfen').ohneInternet);
  const ablauf = async (name, width, colorScheme, heute) => {
    const ctx = await b.newContext({ viewport: { width, height: 844 }, colorScheme, locale: 'de-DE', serviceWorkers: 'block' }); await ctx.route(u => !u.href.startsWith(ort), r => r.abort());
    const seite = async wo => { const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => fehler.push(e.stack)); p.on('dialog', d => { fehler.push('Dialog ' + d.message()); d.accept(); }); await p.clock.setFixedTime(new Date(heute + '-03-05T10:00:00')); await p.goto(ort + wo); return p; };
    const p = await seite('/neu'), an = x => x.evaluate(() => switchToUser('1')), user = () => p.evaluate(k => { flushPendingSave(); return JSON.parse(localStorage.getItem(k)).users[1]; }, KEY);
    await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); }, JSON.stringify(stand)); await p.reload(); await an(p);
    const jahre = () => p.evaluate(() => jahreListe()), weg = async (y, ja = true) => { await p.click(`[aria-label="${y} entfernen"]`); if (!ja) return; await p.click('#cloudConfirmOk'); await p.waitForTimeout(50); };
    await p.evaluate(() => { allData.users[1].income = 999; setMonatsEinnahme(2026, 3, 12, 'zinsen'); setMonatsNotiz(2026, 3, 'Probe'); einnahmenAendern(l => { l[0].name = 'Lohn'; }); openJahrePop(); });
    for (const y of [2024, 2025, 2027]) { await weg(y, false); assert.match(await p.textContent('#cloudConfirmTitle'), new RegExp('^' + y + ' entfernen')); await p.click('#cloudConfirmOk'); }
    assert.deepEqual(await jahre(), [2026]); const vorher = await user();
    // Rückfrage nennt alles, Abbrechen ändert nichts
    await weg(2026, false); const t = await p.textContent('#cloudConfirmBody'); assert.match(t, /^2026 ist dein letztes Jahr \(\d+ Beträge, .*1 Notiz.*Fixkosten und Sparkonten.*leeren Jahr/s); assert.match(t, new RegExp('leeren Jahr ' + heute)); assert.ok(await p.evaluate(() => { const r = document.querySelector('#cloudConfirmModal .fixkosten-modal').getBoundingClientRect(); return [...document.querySelectorAll('#cloudConfirmModal button')].every(k => k.getBoundingClientRect().right <= r.right - 10); }), 'Knöpfe im Fenster'); if (bilder) { await p.waitForTimeout(500); await p.screenshot({ path: path.join(bilder, name + '-frage.png') }); }
    await p.keyboard.press('Escape'); await p.evaluate(() => closeCloudConfirm()); assert.deepEqual(await user(), vorher);
    if (!(await p.locator('#jahrePop.active').count())) await p.evaluate(() => openJahrePop());
    await weg(2026); assert.deepEqual(await jahre(), [heute]); assert.equal(await p.evaluate(() => currentYear), heute); assert.equal(await p.locator('.jahr-weg').count(), 0); if (bilder) await p.screenshot({ path: path.join(bilder, name + '-leer.png') });
    const u = await user(); assert.deepEqual([u.plan, u.fixkosten[2026], u.einnahmenStandard, u.income, u.jahre[heute]], [{}, undefined, {}, undefined, true]); assert.deepEqual([u.kategorien, u.einnahmen, u.szenarien], [vorher.kategorien, vorher.einnahmen, vorher.szenarien]);
    const leer = x => x.evaluate(() => { const r = []; [2025, 2026, 2027, 2028].forEach(y => { ['fixkosten', 'sparkonten'].forEach(k => r.push(serienVorlage(k, y).length)); MONTHS.forEach((_, m) => r.push(monatsEinnahmen(y, m), Object.keys(planMonat(y, m).posten).length)); }); return r.every(v => v === 0); }); assert.ok(await leer(p));
    await p.click('#jahrePop .jahr-auf'); await p.waitForTimeout(250); for (const i of ['income', 'spent', 'remaining', 'saldo']) assert.equal(await p.textContent('#' + i), '€0,00', i); assert.equal(await p.locator('#jahrHinweis').isVisible(), false);
    // Nach dem Neustart gleich, die echte 5.2.2 liest es genauso
    const text = await p.evaluate(k => localStorage.getItem(k), KEY); await p.reload(); await an(p); assert.deepEqual(await jahre(), [heute]); const q = await seite('/alt'); await an(q); assert.deepEqual(await q.evaluate(() => jahreListe()), [heute]); assert.ok(await leer(q)); await q.close(); assert.equal(await p.evaluate(k => localStorage.getItem(k), KEY), text);
    // Wieder anfangen: Gehalt, Betrag, Jahr anlegen. Dann geht es erneut, auch wenn das letzte Jahr das laufende ist
    await p.evaluate(h => { setStandardEinnahme(h, 2000); planMonatAnlegen(h, 0).posten['k2-0'] = 50; saveAllData(); openJahrModal(h + 1, 0); }, heute); await p.click('#jahrAnlegenKnopf'); assert.deepEqual(await jahre(), [heute, heute + 1]); assert.equal(await p.evaluate(h => monatsEinnahmen(h + 1, 0) + planBetrag(h + 1, 0, 'k2-0'), heute), 2050);
    await p.evaluate(() => openJahrePop()); await weg(heute + 1); await weg(heute); assert.deepEqual(await jahre(), [heute]); assert.ok(await leer(p)); assert.equal(await p.locator('.jahr-weg').count(), 0);
    // Buchungen schützen auch das letzte Jahr
    await p.evaluate(h => { window.jahrBuchungen = y => y === h ? 2 : 0; jahreListeZeigen(); }, heute); assert.equal(await p.locator('.jahr-weg').count(), 1); await p.click('.jahr-weg'); assert.equal(await p.locator('#cloudConfirmModal.active').count(), 0); assert.deepEqual(await jahre(), [heute]);
    await ctx.close(); console.log('ok  ' + name);
  };
  const r = await Promise.allSettled([ablauf('hell', 390, 'light', 2027), ablauf('dunkel', 320, 'dark', 2026), ablauf('mac', 1280, 'light', 2027)]); await b.close(); srv.close();
  const schlecht = r.filter(x => x.status === 'rejected').map(x => x.reason.stack).concat(fehler); if (schlecht.length) { console.error(schlecht.join('\n---\n')); process.exit(1); } console.log('Alles ok');
})();
