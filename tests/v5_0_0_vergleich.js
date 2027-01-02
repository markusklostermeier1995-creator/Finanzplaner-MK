// Vergleichstest für v5.0.0: dieselben erfundenen Daten in der echten 4.30.0 (aus Git) und in der neuen Version.
// Vergleicht alle angezeigten Zahlen Monat für Monat, erst nach der Umstellung, dann nach vielen zufälligen Bedienschritten.
// Start: node tests/v5_0_0_vergleich.js [Anzahl Datensätze] [Startwert]
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), { fastGleich } = require('./hilfen');
const root = path.join(__dirname, '..');
const neu = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const alt = execFileSync('git', ['show', 'c7e514d:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const ANZAHL = Number(process.argv[2] || 6), START = Number(process.argv[3] || 1), SCHRITTE = 40;
const M = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const JAHRE = [2025, 2026, 2027, 2028];   // 2028 ohne eigene Daten: Serien werden fortgeführt

function zufall(seed) { let a = seed * 7919; return n => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; }
const gilt = (p, ym) => (!p.von || ym >= p.von) && (!p.bis || ym <= p.bis) && !(p.aus || []).includes(ym);
function daten(seed) {
  const z = zufall(seed), geld = () => z(50000) / 100;
  const user = { id: '1', name: 'Test ' + seed, avatar: 'T', kategorienInitialized: true, kategorien: [], monthlyStandard: {}, fixkosten: {}, sparkonten: {}, data: {}, szenarien: [] };
  if (z(2)) user.income = 2000 + z(1000);   // Gehalt aus sehr alten Ständen
  const katNamen = ['Wohnen & Haus', 'Müll/Abfall', 'Auto "Blitz"', 'Rücklagen', 'Depot', "Omas Haus"];
  katNamen.forEach((name, i) => {
    const posten = [];
    for (let j = 0; j < z(5); j++) posten.push({ id: `p${i}-${j}`, name: ['Öl', 'Strom', 'Übrige', 'Kfz 1', 'Spaß'][j] });
    // derselbe Name nacheinander in zwei Zeiträumen, mit Lücke
    posten.push({ id: `p${i}-a`, name: 'Wechsel', von: '2025-03', bis: '2026-02', aus: ['2025-07'] }, { id: `p${i}-b`, name: 'Wechsel', von: '2026-03' });
    user.kategorien.push({ id: 'k' + i, name, tag: i === 3 || i === 4 ? 'sparen' : 'ausgaben', posten });
  });
  user.budgetOrder = ['k3', 'k0'];
  const katVon = tag => { const l = user.kategorien.filter(k => k.tag === tag); return l[z(l.length)].name; };
  [2025, 2026, 2027].forEach(y => {
    if (z(3)) user.monthlyStandard[y] = 2000 + z(200000) / 100;
    user.data[y] = {};
    M.forEach((m, mi) => {
      if (!z(5)) return;   // Monat ohne Daten
      const md = user.data[y][m] = {};
      if (!z(4)) md.monthlyIncome = 1500 + geld();
      user.kategorien.forEach(k => { md[k.name] = {}; k.posten.forEach(p => { if (gilt(p, `${y}-${String(mi + 1).padStart(2, '0')}`) && z(4)) md[k.name][p.name] = z(3) ? geld() : 0; }); });
      if (!z(3)) md['Gelöschte Kategorie'] = { Rest: 12.5 };   // unsichtbarer Rest
    });
    [['fixkosten', 'ausgaben'], ['sparkonten', 'sparen']].forEach(([kind, tag]) => {
      user[kind][y] = [];
      for (let i = 0; i < 1 + z(4); i++) {
        const it = { type: z(2) ? 'monatsausgabe' : 'jahresausgabe', category: z(8) ? katVon(tag) : 'Längst weg', name: `${kind}-${y}-${i}`, betrag: 1 + geld() };
        if (!z(4)) it.bis = `${y}-0${1 + z(9)}`;
        user[kind][y].push(it);
      }
      user[kind][2025].filter(i => i.sid).forEach(i => y > 2025 && user[kind][y].push({ ...i, betrag: z(2) ? i.betrag : geld() + 1, ...(z(2) ? { ov: true } : { betrag: i.betrag }) }));
      if (y === 2025) user[kind][y].push({ type: 'monatsausgabe', category: katVon(tag), name: kind + '-Serie', betrag: 1 + geld(), sid: 's' + kind, scope: 'from', von: 2025, bis: '' });
    });
  });
  user.szenarien.push({ id: 's1', name: 'Szenario', basis: { y: 2026, m: 3 }, income: 3000, lines: [
    { id: 'l1', kat: 'Depot', name: 'ETF', betrag: 300, quelle: 'spar' }, { id: 'l2', kat: 'Wohnen & Haus', name: 'Miete', betrag: 900, quelle: 'fix' }, { id: 'l3', kat: 'Längst weg', name: 'Alt', betrag: 50, quelle: 'neu' }] });
  return { users: { 1: user } };
}
// Läuft in beiden Versionen gleich: liest nur, was die App anzeigt
function anzeige(jahre) {
  const text = id => (document.getElementById(id) || {}).textContent, aus = {};
  const kats = getKategorien();
  for (const y of jahre) for (let m = 0; m < 12; m++) {
    currentYear = y; currentMonth = m;
    renderInputs(); buildInputCache(); updateSummary(); renderFixkosten(); renderSparkonten();
    aus[y + '-' + (m + 1)] = {
      kpi: ['income', 'spent', 'remaining', 'saverate', 'saldo', 'fixkostenKpiValue', 'incomeHint'].map(text),
      karten: [...document.querySelectorAll('.kat-card')].map(c => c.querySelector('.kat-card-name').textContent + ' ' + c.querySelector('.kat-card-meta').textContent + ' ' + c.querySelector('.kat-card-total').textContent),
      felder: [...document.querySelectorAll('#categoriesContainer .subcategory-box')].map(b => b.querySelector('label, .posten-name').textContent + '=' + (b.querySelector('input') || {}).value),
      listen: ['fixkostenCategoryContainer', 'sparkontenCategoryContainer'].map(id => { const k = document.getElementById(id).cloneNode(true); k.querySelectorAll('.serie-zeile').forEach(e => e.remove()); return k.textContent.replace(/\s+/g, ' ').replace(/im Monat \(1\/12\)|im [A-Z][a-zä]+ \d{4}(?= ✕)/g, 'pro Monat'); }),   // seit 5.2.4 steht der Monat dabei und was sich später ändert
      leer: monthHasManualAmounts(y, m),
      rechner: (b => { const t = szTotals(b.income, b.lines); return [t.income, t.aus.toFixed(2), t.spar.toFixed(2), t.quote, b.lines.length]; })(szBasisFromMonth(y, m))
    };
  }
  aus.szenario = szList().map(s => { const t = szTotals(s.income, s.lines); const d = document.createElement('div'); d.innerHTML = szEditorHtml(s); return [t, d.textContent.replace(/\s+/g, ' ').replace('Einkommen', 'Einnahmen')]; });   // heißt seit 5.2.0 Einnahmen
  aus.namen = kats.map(k => [k.name, k.tag, k.posten.map(p => p.name + postenRangeText(p))]);
  return aus;
}
// Ein Bedienschritt; w = Zufallszahlen, damit beide Versionen exakt dasselbe tun
function schritt([art, a, b, c, d, n]) {
  const u = allData.users[currentUser], kats = getKategorien(), kat = kats[a % kats.length];
  const set = (id, v) => { document.getElementById(id).value = v; };
  currentYear = 2025 + (c % 4); currentMonth = d % 12;
  renderInputs(); buildInputCache();
  const akt = kat ? activePosten(kat) : [], pp = akt[b % (akt.length || 1)];
  const kind = b % 2 ? 'fixkosten' : 'sparkonten', fix = kind === 'fixkosten', liste = serienList(kind);
  const serieDialog = idx => {
    fix ? openFixkostenModal(idx, idx < 0) : openSparkontenModal(idx, idx < 0);
    const vor = fix ? 'modal' : 'sparkontenModal', sel = document.getElementById(vor + 'Category'), sc = document.getElementById(vor + 'Scope');
    if (sel.options.length < 2) return;
    sel.selectedIndex = 1 + a % (sel.options.length - 1);
    if (!sc) {   // seit 5.2.4 wählt das Fenster Monate statt Jahre, das prüft tests/v5_2_4.js. Hier dieselbe Änderung fürs ganze Jahr
      const it = liste[idx], daten = { type: d % 2 ? 'monatsausgabe' : 'jahresausgabe', katId: sel.value, category: undefined, name: 'Eintrag ' + n, betrag: (a * 7 % 900) + 1.25, bis: it && it.bis || '' };
      (fix ? closeFixkostenModal : closeSparkontenModal)(); serienSaveItem(kind, idx, daten, ['year', 'from', 'all'][b % (it && it.scope === 'from' ? 3 : 2)]); saveAllData(); renderFixkosten(); renderSparkonten(); renderInputs(); updateSummary(); return;
    }
    sc.selectedIndex = b % sc.options.length;
    set(vor + 'Type', d % 2 ? 'monatsausgabe' : 'jahresausgabe'); set(vor + 'Name', 'Eintrag ' + n); set(vor + 'Betrag', (a * 7 % 900) + 1.25);
    fix ? saveFixkostenFromModal() : saveSparkontenFromModal();
  };
  const reihe = i => liste[i] && liste[i].scope === 'from';   // Reihen ändern und löschen sich seit 5.2.0.1 bewusst anders, das prüft tests/v5_2_0_1.js
  switch (art) {
    case 0: case 1: {   // Betrag ändern
      const f = [...document.querySelectorAll('#categoriesContainer input:not([readonly])')];
      if (f.length) { f[a % f.length].value = (b * 13 % 700) + 0.5; onBudgetInputChange(); } return 'Betrag'; }
    case 2: if (kat) { openKategorieModal(kat.id); set('kategorieModalName', 'Kat ' + n); saveKategorieFromModal(); } return 'Kategorie umbenennen';
    case 3: if (pp) { openPostenModal(kat.id, pp.id); set('postenModalName', 'Posten ' + n); savePostenFromModal(); } return 'Posten umbenennen';
    case 4: if (kat) { openPostenModal(kat.id); set('postenModalName', b % 3 ? 'Posten neu ' + n : 'Monatlich'); if (document.getElementById('postenModalBetrag')) set('postenModalBetrag', '0'); postenScopePreset(['month', 'year', 'from'][b % 3]); savePostenFromModal(); } return 'Posten neu';
    case 5: if (pp) { deletePosten(kat.id, pp.id); set('postenDeleteScope', ['month', 'year', 'from', 'all'][d % 4]); confirmDeletePosten(); } return 'Posten löschen';
    case 6: budgetCopyPending = { sourceMonth: a % 12, sourceYear: 2025 + b % 3, copyIncome: !!(d % 2) }; performBudgetCopy(); return 'Monat kopieren';
    case 7: set('monthlyIncome', a % 3 ? 1000 + b : ''); window.setMonthlyIncome ? setMonthlyIncome() : einnahmeGeaendert(document.getElementById('monthlyIncome')); return 'Einkommen Monat';
    case 8: set('standardGehaltInput', 2000 + a); saveStandardGehaltInline(); return 'Standard';
    case 9: serieDialog(-1); return kind + ' neu';
    case 10: if (liste.length && !reihe(a % liste.length)) serieDialog(a % liste.length); return kind + ' ändern';
    case 11: if (liste.length && !reihe(a % liste.length)) { const i = a % liste.length; (fix ? openDeleteConfirm : openDeleteConfirmSparkonten)({ stopPropagation() {} }, i, 'x'); const s = document.getElementById(fix ? 'deleteScope' : 'deleteScopeSparkonten'); if (s.options.length) s.selectedIndex = b % s.options.length; (fix ? confirmDelete : confirmDeleteSparkonten)(); } return kind + ' löschen';
    case 12: deleteMonth(); return 'Monat leeren';
    case 13: if (kats.length > 3) { openKategorieDeleteModal(kat.id); confirmDeleteKategorie(); } return 'Kategorie löschen';
    case 14: openKategorieModal(); set('kategorieModalName', 'Neue Kat ' + n); document.querySelector(`input[name="kategorieTag"][value="${a % 2 ? 'sparen' : 'ausgaben'}"]`).checked = true; saveKategorieFromModal(); return 'Kategorie neu';
    case 15: resetToStandardIncome(); return 'Standard wiederherstellen';
    case 16: if (liste.some((_, i) => reihe(i))) return 'alle löschen übersprungen'; deleteAllInYear(kind, currentYear, a % 2 ? 'from' : 'year'); saveAllData(); return kind + ' alle löschen';
    case 17: saveMonth(); return 'Monat speichern';
  }
}

// Nennt Monat, Feld und beide Werte der ersten Abweichungen
function gleich(neu, alt, wo) {
  const diff = [];
  const geh = (n, a, pfad) => {
    if (diff.length > 7 || JSON.stringify(n) === JSON.stringify(a)) return;
    if (n && a && typeof n === 'object' && typeof a === 'object') new Set([...Object.keys(n), ...Object.keys(a)]).forEach(k => geh(n[k], a[k], pfad + '/' + k));
    else diff.push(`${pfad}: 4.30.0 ${JSON.stringify(a)} | neu ${JSON.stringify(n)}`);
  };
  // Seit 5.2.1.1 genaue Cent: ganze Euro höchstens 0,50 daneben, Summen aus Jahresausgaben wenige Cent
  Object.keys(alt).forEach(k => { const n = neu[k], a = alt[k]; if (!n || !a.kpi) return; n.kpi = n.kpi.map((t, i) => fastGleich(t, a.kpi[i], i === 5 ? 0.06 : 0.56)); n.listen = n.listen.map((t, i) => fastGleich(t, a.listen[i], 0.06)); });
  geh(neu, alt, ''); assert.ok(!diff.length, wo + '\n' + diff.join('\n'));
}

(async () => {
  const browser = await chromium.launch(require('./hilfen').ohneInternet), errs = [];
  async function app(html, stand) {
    const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/leer' ? '<html></html>' : html); }).listen(0);
    const url = 'http://localhost:' + srv.address().port + '/', ctx = await browser.newContext();
    await ctx.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
    const p = await ctx.newPage();
    p.on("pageerror", e => { if (!/MIME type/.test(e.message)) errs.push(e.message); }); p.on("dialog", d => d.accept());   // Diagramm-CDN und sw.js gibt es hier nicht
    p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|404|Failed to load|createFixkostenChart|MIME type/.test(m.text())) errs.push(m.text()); });
    await p.goto(url + 'leer'); await p.evaluate(d => localStorage.setItem('haushaltsbuch_multiuser', d), JSON.stringify(stand));
    await p.goto(url); await p.evaluate(() => { switchToUser('1'); });
    p.ende = async () => { await ctx.close(); srv.closeAllConnections(); srv.close(); };
    return p;
  }
  const ohneSzenario = o => { const k = JSON.parse(JSON.stringify(o)); delete k.szenario; return k; };
  let monate = 0, schritte = 0;
  try {
    for (let seed = START; seed < START + ANZAHL; seed++) {
      const stand = daten(seed), a = await app(alt, stand), b = await app(neu, stand);
      const info = await b.evaluate(() => JSON.parse(localStorage.getItem('gp_umstellung')));
      assert.deepEqual(info.abweichungen, []); assert.equal(info.monate, 36);
      assert.equal(await b.evaluate(() => localStorage.getItem('haushaltsbuch_multiuser')), JSON.stringify(stand), 'alter Stand unverändert');
      let va = await a.evaluate(anzeige, JAHRE), vb = await b.evaluate(anzeige, JAHRE);
      assert.ok(va['2026-4'].kpi[1] !== '€0,00' && va.szenario.length === 1);
      gleich(vb, va, 'Datensatz ' + seed + ' nach der Umstellung'); monate += 48;
      const z = zufall(seed + 1000), log = [];
      for (let n = 0; n < SCHRITTE; n++) {
        const w = [z(18), z(997), z(997), z(997), z(997), n];
        const ra = await a.evaluate(schritt, w), rb = await b.evaluate(schritt, w);
        assert.equal(rb, ra); log.push(w + ' ' + ra); schritte++;
        // Szenarien verlieren in 4.30.0 beim Umbenennen ihre Kategorie (Fehler, den die IDs beheben): hier nicht vergleichen
        if (n % 5 === 4) { va = ohneSzenario(await a.evaluate(anzeige, JAHRE)); vb = ohneSzenario(await b.evaluate(anzeige, JAHRE)); gleich(vb, va, `Datensatz ${seed}, Schritt ${n}:\n` + log.slice(-5).join('\n')); monate += 48; }
      }
      await a.evaluate(() => flushPendingSave()); await b.evaluate(() => flushPendingSave());
      await a.reload(); await b.reload(); for (const p of [a, b]) await p.evaluate(() => switchToUser('1'));
      gleich(ohneSzenario(await b.evaluate(anzeige, JAHRE)), ohneSzenario(await a.evaluate(anzeige, JAHRE)), 'Datensatz ' + seed + ' nach Neustart'); monate += 48;
      await a.ende(); await b.ende();
      console.log('ok  Datensatz ' + seed);
    }
    assert.deepEqual([...new Set(errs)], []);
    console.log(`ok  ${monate} Monatsansichten gleich wie in 4.30.0, ${schritte} Bedienschritte`);
  } finally { await browser.close(); }
})().catch(e => { console.error(String(e.stack || e).slice(0, 5000)); process.exit(1); });
