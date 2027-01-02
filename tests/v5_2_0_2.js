// Browser-Test für v5.2.0.2: zwei Fenster, falsche Eingaben, Monat leeren und kopieren, Warnung bei Kategorien, Speicherfehler, veraltete Anzeige.
// Vergleich mit der echten 5.2.0.1. Start: node tests/v5_2_0_2.js [Zufallsläufe] [Startwert]. Alle Daten sind erfunden, das Internet ist gesperrt, die Cloud ist nachgebaut.
const { chromium } = require('playwright'), { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen');
const root = path.join(__dirname, '..'), laeufe = +process.argv[2] || 400, start = +process.argv[3] || 1;
const neu = bauen(), alt = execFileSync('git', ['show', '09cb5c5:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const KEY = 'gehaltsplaner_daten', tests = [], test = (name, f) => tests.push([name, f]);
const stand = () => ({ format: 2, users: { 1: { id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true,
  kategorien: [{ id: 'k1', name: 'Wohnen', tag: 'ausgaben', posten: [{ id: 'k1-0', name: 'Strom' }, { id: 'k1-1', name: 'Gas' }] }, { id: 'k2', name: 'Sparen', tag: 'sparen', posten: [{ id: 'k2-0', name: 'Urlaub' }] }, { id: 'k3', name: 'Leer', tag: 'ausgaben', posten: [] }],
  plan: { '2026-12': { posten: { 'k1-0': 80 } }, '2027-01': { posten: { 'k1-0': 400, 'k1-1': 50, 'k2-0': 100 }, einnahmen: { gehalt: 3500, zinsen: 12 } }, '2027-02': { posten: { 'k1-0': 70 } } },
  einnahmen: [{ id: 'gehalt', name: 'Gehalt' }], einnahmenStandard: { 2026: { gehalt: 3000 } }, fixkosten: { 2027: [{ id: 'f1', katId: 'k1', name: 'Miete', type: 'monatsausgabe', betrag: 900 }] }, sparkonten: { 2027: [{ id: 'p1', katId: 'k2', name: 'ETF', type: 'monatsausgabe', betrag: 200 }] },
  szenarien: [{ id: 's1', name: 'Idee', basis: null, income: 3000, lines: [{ id: 'l1', katId: 'k1', name: 'Miete', betrag: 950, quelle: 'neu' }] }] } } });
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  // cloud = { data, stamp, geschrieben } nachgebaut, sonst kein Internet
  const umgebung = async cloud => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(basis), async r => {
      const q = r.request(), u = decodeURIComponent(q.url()); if (!cloud || !u.includes('supabase')) return r.abort();
      const gib = (b, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(b) });
      if (q.method() === 'OPTIONS') return gib({}); if (!u.includes('/app_data')) return gib(u.includes('/buchungen') ? [] : { id: 'test' });
      if (q.method() === 'GET') return gib([{ updated_at: cloud.stamp, data: cloud.data, dataFormat: 4 }]);
      if (!u.includes('updated_at=eq.' + cloud.stamp)) return gib([]);
      cloud.data = JSON.parse(q.postData()).data; cloud.stamp = 't' + ++cloud.geschrieben; return gib([{ updated_at: cloud.stamp }]);
    });
    return ctx;
  };
  const fenster = async (ctx, ort, daten) => {
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.dialoge = [];
    p.on('pageerror', e => fehler.push(e.stack)); p.on('dialog', d => { p.dialoge.push(d.message()); d.accept(); });
    await p.goto(basis + ort);
    if (daten) { await p.evaluate(([k, d]) => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem(k, d); }, [KEY, JSON.stringify(daten)]); await p.reload(); }
    await p.evaluate(() => { switchToUser('1'); currentYear = 2027; currentMonth = 0; jahrAnzeigePruefen(); renderInputs(); flushPendingSave(); }); await p.waitForTimeout(60); return p;
  };
  const einzeln = async (ort, d = stand()) => fenster(await umgebung(), ort, d);
  const betrag = async (p, id, v) => { const k = +id[1] - 1; await p.evaluate(k => openKatModal(k), k); await p.fill('#posten_' + id, String(v)); await p.click('#katModal .modal-close, #katModal button[onclick*="closeKatModal"]'); };
  const tippen = async (p, feld, text) => { await p.click(feld); await p.evaluate(s => document.querySelector(s).select(), feld); await p.keyboard.type(text); };
  const gespeichert = p => p.evaluate(k => { flushPendingSave(); return JSON.parse(localStorage.getItem(k)).users[1]; }, KEY);
  const posten = async p => (await gespeichert(p)).plan['2027-01'].posten;
  const zahl = (p, id) => p.textContent('#' + id);

  test('4: zwei Fenster überschreiben sich nicht, das andere zeigt den neuen Stand', async () => {
    for (const ort of ['/alt', '/neu']) {
      const ctx = await umgebung(), a = await fenster(ctx, ort, stand()), b = await fenster(ctx, ort);
      await betrag(a, 'k1-0', 444); await gespeichert(a); await b.waitForTimeout(300); if (ort === '/neu') await b.waitForFunction(() => planBetrag(2027, 0, 'k1-0') === 444 && document.getElementById('posten_k1-0').value === '444');
      await betrag(b, 'k2-0', 111); const d = await posten(b); assert.deepEqual([d['k1-0'], d['k2-0']], ort === '/alt' ? [400, 111] : [444, 111]);
      if (ort === '/neu') { await a.waitForFunction(() => document.getElementById('posten_k2-0').value === '111'); assert.equal(await zahl(a, 'spent'), await zahl(b, 'spent')); }
    }
  });
  test('4: offenes Fenster in B, A ändert dieselbe Liste; danach stimmen beide', async () => {
    const ctx = await umgebung(), a = await fenster(ctx, '/neu', stand()), b = await fenster(ctx, '/neu');
    await b.evaluate(() => { switchTab(1); openFixkostenModal(0); }); await b.fill('#modalBetrag', '950');
    await a.evaluate(() => { serienSaveItem('fixkosten', -1, { type: 'monatsausgabe', katId: 'k1', category: undefined, name: 'Netz', betrag: 30, bis: '' }, 'year'); setMonatsEinnahme(2027, 1, 9, 'zinsen'); delete allData.users[1].plan['2027-02'].posten['k1-0']; saveAllData(); flushPendingSave(); });
    await b.waitForTimeout(1500); assert.equal(await b.inputValue('#modalBetrag'), '950'); await b.click('#fixkostenModal .fixkosten-modal-btn-save');
    const d = await gespeichert(b); assert.deepEqual(d.fixkosten[2027].map(i => i.name + i.betrag), ['Miete950', 'Netz30']); assert.deepEqual(d.plan['2027-02'], { posten: {}, einnahmen: { zinsen: 9 } });
    for (const p of [a, b]) await p.waitForFunction(() => cloudCanonical(allData) === cloudCanonical(JSON.parse(localStorage.gehaltsplaner_daten)) && serienList('fixkosten').length === 2, null, { timeout: 9000 });
  });
  test('4: Jahr entfernt, Benutzer gelöscht, Ansicht bleibt, abgemeldetes Fenster', async () => {
    const ctx = await umgebung(), d = stand(); d.users[1].jahre = { 2028: true }; const a = await fenster(ctx, '/neu', d), b = await fenster(ctx, '/neu');
    await b.evaluate(() => { currentYear = 2028; jahrAnzeigePruefen(); switchTab(3); }); await a.evaluate(() => { jahrEntfernen(2028); jahrNeuZeichnen(); flushPendingSave(); });
    await b.waitForFunction(() => currentYear === 2027); assert.equal(await b.evaluate(() => lastActiveTab), 3); await b.evaluate(() => { saveAllData(); flushPendingSave(); }); assert.deepEqual(await b.evaluate(() => jahreListe()), [2026, 2027]);
    await a.evaluate(() => { deleteCurrentUser(); flushPendingSave(); }); await b.waitForFunction(() => currentUser === null && document.getElementById('welcomeTab').classList.contains('active')); assert.equal(await b.evaluate(k => Object.keys(JSON.parse(localStorage.getItem(k)).users).length, KEY), 0);
    await a.evaluate(() => { createNewUser('Neu'); flushPendingSave(); }); await b.waitForFunction(() => /Neu/.test(document.getElementById('welcomeUserButtons').textContent));
  });
  test('4: Cloud bekommt beide Änderungen, kein falscher Konflikt', async () => {
    const cloud = { data: { dataFormat: 4, data: stand() }, stamp: 't0', geschrieben: 0 }, ctx = await umgebung(cloud), a = await fenster(ctx, '/neu', stand());
    await a.evaluate(k => { localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: 'x.' + btoa('{"sub":"test"}') + '.x', expires_at: 9e9 })); cloudSaveMeta('t0', localStorage.getItem(k)); }, KEY); const b = await fenster(ctx, '/neu');
    await betrag(a, 'k1-0', 444); await gespeichert(a); await b.waitForTimeout(400); await betrag(b, 'k2-0', 111); await gespeichert(b);
    await Promise.all([a, b].map(p => p.evaluate(() => cloudAutoUploadRun()))); await a.evaluate(() => cloudAutoUploadRun()); await b.evaluate(() => cloudAutoUploadRun());
    const pl = cloud.data.data.users[1].plan['2027-01'].posten; assert.deepEqual([pl['k1-0'], pl['k2-0']], [444, 111]); for (const p of [a, b]) assert.notEqual(await p.evaluate(() => cloudState), 'conflict');
  });
  test('4: Zufall, ' + laeufe + ' Läufe: getrennte Änderungen beider Fenster bleiben alle', async () => {
    const p = await einzeln('/neu'); const r = await p.evaluate(([laeufe, start]) => {
      let g = start * 7919 % 2147483647; const R = n => (g = g * 16807 % 2147483647) % n, falsch = [], kopie = x => JSON.parse(JSON.stringify(x));
      for (let l = 0; l < laeufe; l++) {
        const basis = { users: { 1: { plan: {}, fix: [], namen: ['a', 'b'] } } }, u = basis.users[1]; for (let i = 0; i < 12; i++) { u.plan['m' + i] = { posten: { x: 1, y: 2 } }; u.fix.push({ id: 'f' + i, betrag: i, name: 'n' }); }
        const a = kopie(basis), b = kopie(basis), soll = kopie(basis);
        for (let i = 0; i < 12; i++) { const wer = R(2) ? [a, soll] : [b, soll], art = R(6), v = R(900), zwei = R(900);   // je Platz ändert ein Fenster, bei art 4 beide verschiedene Felder
          const f = (x, t) => t(x.users[1]), eintrag = z => z.fix.find(e => e.id === 'f' + i);
          if (art === 0) wer.forEach(x => f(x, z => { z.plan['m' + i].posten.x = v; })); if (art === 1) wer.forEach(x => f(x, z => { delete z.plan['m' + i]; }));
          if (art === 2) wer.forEach(x => f(x, z => { z.fix = z.fix.filter(e => e.id !== 'f' + i); })); if (art === 3) wer.forEach(x => f(x, z => { z.fix.push({ id: 'neu' + i, betrag: v }); }));
          if (art === 4) { [a, soll].forEach(x => f(x, z => { eintrag(z).betrag = v; z.plan['m' + i].posten.x = v; })); [b, soll].forEach(x => f(x, z => { eintrag(z).name = 'N' + zwei; z.plan['m' + i].posten.y = zwei; z.plan['m' + i].einnahmen = { zinsen: zwei }; })); } }
        const sortiert = x => { x.users[1].fix.sort((c, d) => c.id < d.id ? -1 : 1); return cloudCanonical(x); };
        if (sortiert(staendeZusammenfuehren(basis, a, b)) !== sortiert(soll) || sortiert(staendeZusammenfuehren(basis, b, a)) !== sortiert(soll)) falsch.push(l);
      } return falsch.length; }, [laeufe, start]); assert.equal(r, 0);
  });
  test('5: falsch getippter Betrag behält den alten', async () => {
    for (const [ort, soll] of [['/alt', undefined], ['/neu', 400]]) {
      const p = await einzeln(ort); await p.evaluate(() => openKatModal(0)); await tippen(p, '#posten_k1-0', '12-5'); await p.keyboard.press('Tab');
      if (ort === '/neu') { assert.equal(await p.inputValue('#posten_k1-0'), '400'); assert.ok(await p.evaluate(() => document.getElementById('posten_k1-0').classList.contains('betrag-falsch'))); assert.match(await p.textContent('body'), /Es bleibt bei €400,00/); }
      assert.equal((await posten(p))['k1-0'], soll);
    }
    const p = await einzeln('/neu'); await p.evaluate(() => openKatModal(0)); await tippen(p, '#posten_k1-0', '1-'); await p.evaluate(() => closeKatModal()); assert.equal((await posten(p))['k1-0'], 400);
    await p.evaluate(() => openKatModal(0)); await p.fill('#posten_k1-0', ''); await p.keyboard.press('Tab'); assert.equal((await posten(p))['k1-0'], undefined);   // leeren löscht weiterhin
    await p.fill('#posten_k1-1', '-20.5'); await p.keyboard.press('Tab'); assert.equal((await posten(p))['k1-1'], -20.5); await p.evaluate(() => closeKatModal());
    // Schnellrechner
    await p.evaluate(() => { goSection('calc'); openSzenario('s1'); }); const zeile = '#szHost input[oninput*="szEditLine"]'; await tippen(p, zeile, '12-5'); await p.keyboard.press('Tab'); assert.equal(await p.inputValue(zeile), '950'); await tippen(p, '#szIncome', '3-'); await p.keyboard.press('Tab'); assert.equal(await p.inputValue('#szIncome'), '3000');
    await p.fill(zeile, '800'); await p.waitForTimeout(250); let sz = (await gespeichert(p)).szenarien[0]; assert.deepEqual([sz.income, sz.lines[0].betrag], [3000, 800]);
    await p.evaluate(() => openSzLine()); await p.fill('#szLineName', 'X'); await tippen(p, '#szLineAmount', '4-4'); await p.evaluate(() => saveSzLine()); sz = (await gespeichert(p)).szenarien[0]; assert.equal(sz.lines.length, 1);
  });
  test('6 und 24: Monat leeren und kopieren', async () => {
    for (const [ort, nachher] of [['/alt', undefined], ['/neu', { gehalt: 3500, zinsen: 12 }]]) {
      let p = await einzeln(ort); await p.click('#clearMonthWrap button'); const text = await p.textContent('#deleteMonthModal'); if (ort === '/neu') assert.match(text, /Einnahmen, Fixkosten und Sparkonten bleiben/), assert.doesNotMatch(text, /Auch die Einnahmen/);
      await p.click('#deleteMonthModal .btn-danger'); const d = await gespeichert(p); assert.deepEqual((d.plan['2027-01'] || {}).einnahmen, nachher); assert.deepEqual((d.plan['2027-01'] || { posten: {} }).posten, {}); await p.waitForTimeout(50); assert.equal(await zahl(p, 'income'), ort === '/alt' ? '€3.000,00' : '€3.512,00');
      await p.evaluate(() => { currentMonth = 1; renderInputs(); deleteMonth(); }); assert.equal((await gespeichert(p)).plan['2027-02'], undefined);
      p = await einzeln(ort); await p.evaluate(() => openBudgetCopyModal()); await p.selectOption('#budgetCopySourceMonth', '11'); await p.selectOption('#budgetCopySourceYear', '2026'); await p.check('#budgetCopyIncomeCheck'); await p.evaluate(() => executeBudgetCopy()); await p.evaluate(() => confirmBudgetCopyOverwrite());
      const e = (await gespeichert(p)).plan['2027-01']; assert.deepEqual(e, { posten: { 'k1-0': 80 }, einnahmen: ort === '/alt' ? { zinsen: 12 } : { gehalt: 3500, zinsen: 12 } });
      const kop = ja => p.evaluate(ja => { currentMonth = 1; budgetCopyPending = { sourceMonth: 0, sourceYear: 2027, copyIncome: ja }; performBudgetCopy(); }, ja); if (ort === '/neu') { await kop(false); assert.equal((await gespeichert(p)).plan['2027-02'].einnahmen, undefined); await kop(true); assert.deepEqual((await gespeichert(p)).plan['2027-02'].einnahmen, { gehalt: 3500 }); }
    }
  });
  test('7: Kategorie löschen nennt die Beträge', async () => {
    const lesen = async (p, k) => { await p.evaluate(k => openKategorieDeleteModal(k), k); return p.evaluate(() => { const w = document.getElementById('kategorieDeleteWarning'); return w.style.display === 'none' ? '' : w.innerText.replace(/\s+/g, ' ').trim(); }); };
    const d = stand(); d.users[1].fixkosten = {}; let p = await einzeln('/alt', d); assert.equal(await lesen(p, 'k1'), '');
    p = await einzeln('/neu', d); await p.evaluate(() => switchTab(3)); assert.equal(await lesen(p, 'k1'), '⚠️ Das wird mit der Kategorie gelöscht, in allen Jahren: • 4 Beträge aus der Budgetplanung (2026, 2027)'); assert.match(await lesen(p, 'k2'), /1 Betrag aus der Budgetplanung \(2027\) • 1 Sparkonten/); assert.equal(await lesen(p, 'k3'), '');
    await lesen(p, 'k1'); await p.evaluate(() => confirmDeleteKategorie()); assert.deepEqual((await gespeichert(p)).plan['2026-12'].posten, {});
  });
  test('8: Speichern klappt nicht: Warnung, Export, neuer Versuch', async () => {
    const sperre = p => p.evaluate(k => { window.echt = Storage.prototype.setItem; Storage.prototype.setItem = function (n, v) { if (n === k) throw new DOMException('voll', 'QuotaExceededError'); return window.echt.call(this, n, v); }; }, KEY);
    const p = await einzeln('/neu'); await sperre(p); await betrag(p, 'k1-0', 555); await p.waitForSelector('#speicherBanner', { state: 'visible' }); assert.match(await p.textContent('.autosave-line'), /nicht gespeichert/);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#speicherBanner button')]); const datei = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8')); assert.equal(datei.data.users[1].plan['2027-01'].posten['k1-0'], 555);
    assert.match((await p.evaluate(() => cloudUploadCore('t'))).error || '', /angemeldet|nicht speichern/); let geladen = false; p.once('framenavigated', () => { geladen = true; });
    await p.evaluate(() => { Storage.prototype.setItem = window.echt; }); await p.waitForSelector('#speicherBanner', { state: 'hidden', timeout: 7000 }); assert.equal(geladen, false); assert.match(await p.textContent('.autosave-line'), /automatisch gespeichert/); await p.reload(); await p.evaluate(() => switchToUser('1')); assert.equal(await p.evaluate(() => planBetrag(2027, 0, 'k1-0')), 555);
  });
  test('9: Budgetplanung ist sofort aktuell', async () => {
    for (const ort of ['/alt', '/neu']) {
      const p = await einzeln(ort), karte = i => p.evaluate(i => { switchTab(0); return document.getElementById('katTotal_' + i).textContent; }, i), n = ort === '/neu';
      await p.evaluate(() => { switchTab(2); openSparkontenModal(0); }); await p.fill('#sparkontenModalBetrag', '250'); await p.click('#sparkontenModal .sparkonten-modal-btn-save'); await p.waitForTimeout(50); assert.equal(await karte(1), n ? '€350,00' : '€300,00');
      await p.evaluate(() => { switchTab(1); executeDeleteAllFixkosten(2027, 'year'); switchTab(2); executeDeleteAllSparkonten(2027, 'year'); }); await p.waitForTimeout(50); assert.deepEqual([await karte(0), await karte(1)], n ? ['€450,00', '€100,00'] : ['€1.350,00', '€300,00']);
      if (n) assert.deepEqual([await zahl(p, 'spent'), await zahl(p, 'remaining')], ['€450,00', '€100,00']);
    }
  });
  let schlecht = 0;
  await Promise.all([0, 1, 2].map(async () => { for (let t; (t = tests.shift());) try { await t[1](); console.log('ok  ' + t[0]); } catch (e) { schlecht++; console.log('FEHLER ' + t[0] + '\n' + e.stack.slice(0, 1100)); } }));
  if (fehler.length) { schlecht++; console.log('Seitenfehler', fehler); }
  await browser.close(); srv.close(); process.exitCode = schlecht ? 1 : 0;
})();
