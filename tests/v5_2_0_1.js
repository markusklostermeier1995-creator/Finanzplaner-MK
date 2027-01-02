// Browser-Test für v5.2.0.1: Fixkosten und Sparkonten über mehrere Jahre. Vergleich mit der echten 5.2.0.
// Start: node tests/v5_2_0_1.js [Zufallsläufe] [Startwert]. Alle Daten sind erfunden, das Internet ist gesperrt.
const { chromium } = require('playwright'), { execFileSync } = require('child_process');
const http = require('http'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen');
const root = path.join(__dirname, '..'), laeufe = +process.argv[2] || 150, start = +process.argv[3] || 1;
const neu = bauen(), alt = execFileSync('git', ['show', 'eaa4809:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const tests = [], test = (name, f) => tests.push([name, f]);
const mitMiete = { 2026: [{ id: 's1', type: 'monatsausgabe', name: 'Miete', betrag: 900, scope: 'from', von: 2026 }] };
const stand = (kind, liste, extra) => { const kat = kind === 'fixkosten' ? 'k1' : 'k2'; Object.values(liste).flat().forEach(i => { i.katId = kat; }); return { format: 2, users: { 1: Object.assign({ id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true,
  kategorien: [{ id: 'k1', name: 'Wohnen', tag: 'ausgaben', posten: [] }, { id: 'k2', name: 'Sparen', tag: 'sparen', posten: [] }], plan: {}, einnahmen: [{ id: 'gehalt', name: 'Gehalt' }], einnahmenStandard: { 2026: { gehalt: 3000 } }, fixkosten: {}, sparkonten: {}, jahre: { 2026: true, 2027: true }, [kind]: liste }, extra) } }; };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  const oeffnen = async (ort, daten) => {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', serviceWorkers: 'block' })).newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => fehler.push(e.message)); p.on('dialog', d => { fehler.push(d.message()); d.accept(); });
    await p.route(u => !u.href.startsWith(basis), r => r.abort()); await p.clock.setFixedTime(new Date('2027-01-05T10:00:00'));
    await p.goto(basis + ort); await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('gehaltsplaner_daten', d); }, JSON.stringify(daten));
    await p.reload(); await p.evaluate(() => switchToUser('1')); return p;
  };
  // Bedienung über die echten Fenster. Seit 5.2.4 gibt es dort keine Auswahl nach Jahren mehr (tests/v5_2_4.js); geprüft wird dann die Funktion darunter
  const P = { fixkosten: ['#modalScope', '#modalName', '#modalBetrag', '#modalBisMonat', '#modalBisJahr', '#fixkostenModal .fixkosten-modal-btn-save', '#modalType'], sparkonten: ['#sparkontenModalScope', '#sparkontenModalName', '#sparkontenModalBetrag', '#sparkontenBisMonat', '#sparkontenBisJahr', '#sparkontenModal .sparkonten-modal-btn-save', '#sparkontenModalType'] };
  const aendern = async (p, kind, y, { name, betrag, bis, scope, typ }) => {
    const [g, n, b, bm, bj, ok, t] = P[kind];
    if (!await p.$(g)) return p.evaluate(([k, y, x]) => {
      jahrOeffnen(y); const it = serienList(k)[0];
      serienSaveItem(k, 0, { type: x.typ || it.type, katId: it.katId, category: undefined, name: x.name || it.name, betrag: x.betrag || it.betrag, bis: x.bis === undefined ? it.bis || '' : x.bis ? ymStr(x.bis[0], x.bis[1] - 1) : '' }, x.scope || 'year'); saveAllData();
    }, [kind, y, { name, betrag, bis, scope, typ }]);
    await p.evaluate(([k, y]) => { switchTab(k === 'fixkosten' ? 1 : 2); jahrOeffnen(y); k === 'fixkosten' ? openFixkostenModal(0) : openSparkontenModal(0); }, [kind, y]);
    if (name) await p.fill(n, name); if (betrag) await p.fill(b, String(betrag)); if (typ) await p.selectOption(t, typ);
    if (bis !== undefined) { await p.selectOption(bm, bis ? String(bis[1]) : ''); if (bis) await p.selectOption(bj, String(bis[0])); }
    if (scope) await p.selectOption(g, scope); await p.click(ok);
  };
  const anlegen = (p, y) => p.evaluate(y => { jahrAnlegen(y, null); jahrNeuZeichnen(); }, y);
  const loeschen = (p, kind, y, scope) => p.evaluate(([k, y, s]) => { jahrOeffnen(y); serienDeleteItem(k, 0, s); saveAllData(); }, [kind, y, scope]);
  // Was im Jahr steht, so wie es im Januar und im Dezember zählt
  const jahr = (p, kind, y) => p.evaluate(([k, y]) => { jahrOeffnen(y); return serienList(k).map(i => i.name + ' ' + i.betrag + (serieAktiv(i, y, 0) ? '' : ' beendet') + (i.ov ? ' angepasst' : '')).join(); }, [kind, y]);

  for (const kind of ['fixkosten', 'sparkonten']) {
    const S = (liste = mitMiete, extra) => stand(kind, JSON.parse(JSON.stringify(liste)), extra);
    test(kind + ': "Nur" im ersten Jahr geändert oder gelöscht, neues Jahr hat den Eintrag (Fehler 1)', async () => {
      for (const [ort, soll] of [['/alt', ''], ['/neu', 'Miete 900']]) {
        const d = S({ 2027: [Object.assign({}, mitMiete[2026][0], { von: 2027 })] });
        let p = await oeffnen(ort, d); await aendern(p, kind, 2027, { betrag: 950 }); await anlegen(p, 2028);
        assert.equal(await jahr(p, kind, 2027), 'Miete 950 angepasst'); assert.equal(await jahr(p, kind, 2028), soll);
        p = await oeffnen(ort, d); await loeschen(p, kind, 2027, 'year'); await anlegen(p, 2028); assert.equal(await jahr(p, kind, 2028), soll); assert.equal(await jahr(p, kind, 2027), '');
        p = await oeffnen(ort, d); await p.evaluate(k => { deleteAllInYear(k, 2027, 'year'); jahrNeuZeichnen(); }, kind); await anlegen(p, 2028); assert.equal(await jahr(p, kind, 2028), soll);
      }
      // Erhöhung ab 2027, dann nur 2027 angepasst: 2028 hat die Erhöhung, nicht den Wert aus 2026
      let p = await oeffnen('/neu', S()); await aendern(p, kind, 2027, { betrag: 920, scope: 'from' }); await aendern(p, kind, 2027, { betrag: 950 }); await anlegen(p, 2028); assert.equal(await jahr(p, kind, 2028), 'Miete 920');
      // Nach dem Neustart genauso, und wirklich überall löschen bleibt möglich
      await p.evaluate(() => flushPendingSave()); await p.reload(); await p.evaluate(() => switchToUser('1')); await anlegen(p, 2029); assert.equal(await jahr(p, kind, 2029), 'Miete 920');
      await loeschen(p, kind, 2027, 'from'); await anlegen(p, 2030); assert.deepEqual([await jahr(p, kind, 2026), await jahr(p, kind, 2028), await jahr(p, kind, 2030)], ['Miete 900', '', '']);
      assert.equal(await p.evaluate(() => JSON.stringify(allData.users[1].reihen || null)), 'null');
    });
    test(kind + ': Spätere Erhöhung bleibt (Fehler 2)', async () => {
      for (const [ort, soll] of [['/alt', 'Miete warm 900'], ['/neu', 'Miete warm 950']]) { const p = await oeffnen(ort, S()); await aendern(p, kind, 2027, { betrag: 950, scope: 'from' }); await aendern(p, kind, 2026, { name: 'Miete warm', scope: 'from' }); assert.equal(await jahr(p, kind, 2027), soll); }
      const p = await oeffnen('/neu', S()); await aendern(p, kind, 2027, { betrag: 950, scope: 'from' }); await aendern(p, kind, 2026, { betrag: 10920, typ: 'jahresausgabe', scope: 'from' });
      assert.equal(await p.evaluate(k => { const i = allData.users[1][k][2027][0]; return i.type + i.betrag; }, kind), 'monatsausgabe950');
      await aendern(p, kind, 2027, { name: 'Wohnung', scope: 'all' }); assert.deepEqual([await jahr(p, kind, 2026), await jahr(p, kind, 2027)], ['Wohnung 10920', 'Wohnung 950']);
      // Ohne Erhöhung dazwischen gilt die Änderung überall weiter; "Alle Jahre" ohne Änderung gleicht alle an
      const q = await oeffnen('/neu', S()); await q.evaluate(k => { jahrOeffnen(2027); ensureSerienForYear(k, 2027); }, kind); await aendern(q, kind, 2026, { betrag: 910, scope: 'from' }); assert.equal(await jahr(q, kind, 2027), 'Miete 910');
      await aendern(q, kind, 2027, { betrag: 950, scope: 'from' }); await aendern(q, kind, 2027, { scope: 'all' }); assert.equal(await jahr(q, kind, 2026), 'Miete 950');
    });
    test(kind + ': Enddatum gilt im Folgejahr (Fehler 3)', async () => {
      const kredit = { 2027: [Object.assign({}, mitMiete[2026][0], { von: 2027, bis: '2027-06' }), { id: 's2', type: 'monatsausgabe', name: 'Rest', betrag: 1, scope: 'from', von: 2027 }] };
      for (const scope of ['year', 'from', 'all']) for (const [ort, soll] of [['/alt', 'Rest 1'], ['/neu', 'Rest 1,Miete 900']]) { const p = await oeffnen(ort, S(kredit)); await anlegen(p, 2028); await aendern(p, kind, 2027, { bis: null, scope }); assert.equal(await jahr(p, kind, 2028), soll, scope); }
      for (const [ort, soll] of [['/alt', 'Miete 900'], ['/neu', 'Miete 900 beendet']]) { const p = await oeffnen(ort, S()); await anlegen(p, 2028); await aendern(p, kind, 2027, { bis: [2027, 6] }); assert.equal(await jahr(p, kind, 2028), soll); await anlegen(p, 2029); assert.equal(await jahr(p, kind, 2029), ort === '/neu' ? '' : 'Miete 900'); }
      // Zuvor einzeln angepasst, dann beendet; und Ende zusammen mit neuem Betrag nur für dieses Jahr
      for (const erst of [{ betrag: 950 }, null]) { const p = await oeffnen('/neu', S()); if (erst) await aendern(p, kind, 2027, erst); await aendern(p, kind, 2027, erst ? { bis: [2027, 6] } : { betrag: 950, bis: [2027, 6] }); await anlegen(p, 2028); assert.deepEqual([await jahr(p, kind, 2026), await jahr(p, kind, 2027), await jahr(p, kind, 2028)], ['Miete 900', 'Miete 950 angepasst', '']); }
      // Schon von Hand nachgetragen: nicht doppelt
      const p = await oeffnen('/neu', S(kredit)); await anlegen(p, 2028); await p.evaluate(k => { allData.users[1][k][2028].push({ id: 'h', type: 'monatsausgabe', katId: allData.users[1][k][2028][0].katId, name: 'Miete', betrag: 900 }); }, kind); await aendern(p, kind, 2027, { bis: null, scope: 'from' }); assert.equal(await jahr(p, kind, 2028), 'Rest 1,Miete 900');
    });
    test(kind + ': Stände aus 5.2.0', async () => {
      // Wert der Reihe schon verloren: neues Jahr bekommt den angepassten; ein vorhandenes Jahr und die Jahresliste bleiben, nichts wird geschrieben
      const ov = { 2026: [Object.assign({}, mitMiete[2026][0], { ov: true, betrag: 950 })], 2027: [], 2031: [{ id: 's2', type: 'monatsausgabe', name: 'Rest', betrag: 1, scope: 'from', von: 2026 }] }; ov[2026].push(Object.assign({}, ov[2031][0]));
      const [a, b] = [await oeffnen('/alt', S(ov)), await oeffnen('/neu', S(ov))], lesen = p => p.evaluate(() => { flushPendingSave(); return [jahreListe(), cloudCanonical(JSON.parse(localStorage.gehaltsplaner_daten))]; });
      assert.deepEqual(await lesen(b), await lesen(a)); await anlegen(b, 2028); assert.match(await jahr(b, kind, 2028), /Miete 950/); assert.equal(await jahr(b, kind, 2027), '');
      // Der alte Wert steht noch im Folgejahr: "Ab 2026" wirkt dort wie bisher
      const c = await oeffnen('/neu', S({ 2026: [Object.assign({}, mitMiete[2026][0], { ov: true, betrag: 950 })], 2027: [mitMiete[2026][0]] })); await aendern(c, kind, 2026, { betrag: 960, scope: 'from' }); assert.equal(await jahr(c, kind, 2027), 'Miete 960');
    });
    test(kind + ': Jahr entfernen, Kategorie löschen, 5.2.0 liest neue Stände', async () => {
      const p = await oeffnen('/neu', S()); await aendern(p, kind, 2027, { betrag: 950 }); await p.evaluate(() => { jahrEntfernen(2026); jahrNeuZeichnen(); }); await anlegen(p, 2028); assert.deepEqual([await jahr(p, kind, 2027), await jahr(p, kind, 2028)], ['Miete 950 angepasst', 'Miete 900']);
      const daten = await p.evaluate(() => JSON.parse(JSON.stringify(allData))); const a = await oeffnen('/alt', daten); assert.equal(await jahr(a, kind, 2027), 'Miete 950 angepasst'); await aendern(a, kind, 2027, { betrag: 970, scope: 'from' });
      const b = await oeffnen('/neu', await a.evaluate(() => JSON.parse(JSON.stringify(allData)))); await anlegen(b, 2029); assert.equal(await jahr(b, kind, 2029), 'Miete 970');
      await p.evaluate(k => { openKategorieDeleteModal(k === 'fixkosten' ? 'k1' : 'k2'); confirmDeleteKategorie(); }, kind); await anlegen(p, 2029); assert.equal(await jahr(p, kind, 2029), '');
    });
  }
  // Zufall: "Nur" ändert nie ein anderes Jahr, "Ab" nie ein früheres, weder angelegte noch künftige. Nach dem Speichern und Laden gilt dasselbe.
  test('Zufall: ' + laeufe + ' Läufe', async () => {
    const p = await oeffnen('/neu', stand('fixkosten', {}));
    const r = await p.evaluate(([laeufe, start]) => {
      let g = start * 7919 % 2147483647; const R = n => (g = g * 16807 % 2147483647) % n, fehler = []; let schritte = 0;
      const bild = () => { const b = {}; for (let y = 2024; y <= 2031; y++) b[y] = ((allData.users[1].fixkosten[y]) || serienVorlage('fixkosten', y)).filter(i => serieAktiv(i, y, 0)).map(i => [i.id, i.name, i.type, i.betrag].join('|')).sort().join(); return b; };
      for (let l = 0; l < laeufe; l++) {
        const u = allData.users[1]; u.fixkosten = {}; u.jahre = { 2025: true, 2026: true }; delete u.reihen; delete u.serienEnde; jahreGesehen = {};
        for (let s = 0; s < 14; s++) {
          const js = jahreListe(), y = currentYear = js[R(js.length)], liste = serienList('fixkosten'), vor = bild(), art = R(7), scope = ['year', 'from', 'all'][R(3)]; let was = '';
          if (art < 2 || !liste.length) { const sc = R(3) ? 'from' : 'year'; was = 'neu ' + sc; serienSaveItem('fixkosten', -1, { type: 'monatsausgabe', katId: 'k1', category: undefined, name: 'N' + l + '-' + s, betrag: 1 + R(90), bis: '' }, sc); const nach = bild(); js.filter(j => j < y).forEach(j => { if (vor[j] !== nach[j]) fehler.push([l, s, was, y, j]); }); }
          else if (art === 2) { if (js.length < 5) { jahrAnlegen(js[js.length - 1] + 1, null); was = 'Jahr'; const n = bild(); if (JSON.stringify(n) !== JSON.stringify(vor)) fehler.push([l, s, was, y, vor, n]); } }
          else {
            const i = R(liste.length), it = liste[i], sc = it.scope === 'from' ? scope : 'year', nurName = R(2); was = (art === 3 ? 'weg ' : nurName ? 'Name ' : 'Betrag ') + sc;
            if (art === 3) serienDeleteItem('fixkosten', i, sc);
            else serienSaveItem('fixkosten', i, { type: it.type, katId: it.katId, category: undefined, name: nurName ? 'U' + l + '-' + s : it.name, betrag: nurName ? it.betrag : 100 + R(900), bis: it.bis || '' }, sc);
            const nach = bild(); for (let j = 2024; j <= 2031; j++) if ((sc === 'year' && j !== y) || (sc === 'from' && j < y)) if (vor[j] !== nach[j]) fehler.push([l, s, was, y, j, vor[j], nach[j]]);
          }
          const a = JSON.stringify(bild()), liste1 = jahreListe().join(); allData = JSON.parse(JSON.stringify(allData)); jahreGesehen = {};
          if (JSON.stringify(bild()) !== a || jahreListe().join() !== liste1) fehler.push([l, s, was, 'nach Laden', liste1, jahreListe().join()]); schritte++;
        }
      }
      return { fehler: fehler.slice(0, 4), n: fehler.length, schritte };
    }, [laeufe, start]);
    assert.equal(r.n, 0, JSON.stringify(r)); assert.equal(r.schritte, laeufe * 14);
  });
  let schlecht = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let t; (t = tests.shift());) try { await t[1](); console.log('ok  ' + t[0]); } catch (e) { schlecht++; console.log('FEHLER ' + t[0] + '\n' + e.stack.slice(0, 900)); } }));
  if (fehler.length) { schlecht++; console.log('Seitenfehler', fehler); }
  await browser.close(); srv.close(); process.exitCode = schlecht ? 1 : 0;
})();
