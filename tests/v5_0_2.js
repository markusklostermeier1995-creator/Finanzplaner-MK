// Browser-Test für v5.0.2 (Performance): gleiche Bedienung in der echten 5.0.1 und in der neuen Version, alles Sichtbare und alle Daten müssen gleich sein.
// Start: node tests/v5_0_2.js [Schritte] [Startwert]. Chart.js ist nachgebaut und merkt sich, was gezeichnet wird.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen');
const root = path.join(__dirname, '..');
const neu = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const alt = execFileSync('git', ['show', '0cf7813:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const V = /<title>Gehaltsplaner Pro v([0-9.]+) /.exec(neu)[1];
const { stand } = require('./testseite'), { fastGleich } = require('./hilfen');
const SCHRITTE = Number(process.argv[2] || 250); let saat = Number(process.argv[3] || 1);
const zufall = n => { saat = (saat * 1103515245 + 12345) % 2147483648; return Math.floor(saat / 2147483648 * n); };
const ok = t => console.log('ok  ' + t);
const CHART = `window.Chart = class { constructor(c, o) { this.c = c; this.gezeichnet = JSON.stringify([o.data.labels, o.data.datasets[0].data]); window.zeichnungen = (window.zeichnungen || 0) + 1; } destroy() { this.weg = true; } };`;
// Zweiter Benutzer mit anderen Beträgen, damit ein vertauschter Stand auffällt
const daten = JSON.parse(JSON.stringify(stand)); daten.users[2] = JSON.parse(JSON.stringify(daten.users[1]));
Object.assign(daten.users[2], { id: '2', name: 'Test Theo' });
['fixkosten', 'sparkonten'].forEach(k => Object.values(daten.users[2][k]).flat().forEach(e => { e.betrag += 7; }));

(async () => {
  assert.equal(bauen(), neu, 'index.html passt nicht zu src/, bitte "node bauen.js" ausführen');
  assert.ok(neu.includes('const DATA_FORMAT = 5;')); ok('index.html entspricht src/');
  let chartDa = true, netz = true, served = null, chartWarten = 0;
  const srv = http.createServer((q, r) => {
    if (!netz) return q.socket.destroy();
    if (q.url.includes('sw.js')) { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(served || (q.url.startsWith('/alt/') ? alt : neu));
  }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  const oeffnen = async (ort, mitDaten) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' });
    await ctx.route(u => !u.href.startsWith(basis), async r => {
      if (!r.request().url().includes('Chart.js') || !chartDa || !netz) return r.abort();
      if (chartWarten) await new Promise(f => setTimeout(f, chartWarten));
      r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: CHART }).catch(() => {});
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => fehler.push(ort + ': ' + e.message)); p.on('dialog', d => { fehler.push(ort + ': Dialog ' + d.message()); d.dismiss(); });
    await p.goto(basis + ort);
    if (mitDaten) { await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); }, JSON.stringify(daten)); await p.reload(); }
    return p;
  };
  try {
    // 1. Gleiche zufällige Bedienung in beiden Versionen
    const a = await oeffnen('/alt/', true), n = await oeffnen('/neu/', true), beide = f => Promise.all([a, n].map(f));
    await beide(p => p.waitForFunction(() => window.Chart));
    await beide(p => p.evaluate(() => { let z = 0; window.serienNewId = () => 's_' + (++z); window.generateId = () => 'id_' + (++z); }));
    const bild = () => {
      flushPendingSave();
      const sichtbar = e => e.getClientRects().length > 0, echt = k => { const c = typeof fixkostenChartCache === 'undefined' ? {} : k === 'fixkosten' ? fixkostenChartCache : sparkontenChartCache, alt = c.data; c.data = null;   // den Zwischenspeicher gab es bis 5.0.2
        const d = k === 'fixkosten' ? precomputeFixkostenChartData() : precomputeSparkontenChartData(); c.data = alt; return d; };
      const diagramme = {}, richtig = {};
      document.querySelectorAll('canvas').forEach(c => {
        if (!sichtbar(c) || !c.chart) return;
        diagramme[c.id] = c.chart.gezeichnet;
        const d = echt(c.id.startsWith('fix') ? 'fixkosten' : 'sparkonten'), t = /Chart(Jahres|Monats|Gesamt)/.exec(c.id)[1].toLowerCase();
        richtig[c.id] = d ? JSON.stringify([d[t + 'Labels'], d[t + 'Values']]) : null;
      });
      const legenden = Array.from(document.querySelectorAll('[id*="ChartLegend"]')).filter(sichtbar).map(e => e.innerText);
      const kopie = document.querySelector('.tab-content.active').cloneNode(true);
      kopie.querySelectorAll('[id*="ChartLegend"], #kategorieDeleteWarning, #jahrHinweis, #jahreKarte, .jahr-neu-knopf, #fixkostenModal, #sparkontenModal, .serie-zeile, #yearSelect4a, #yearFixkostenSelect, #yearSparkontenSelect').forEach(e => e.remove());   // Jahresauswahl seit 5.1.0 anders
      // Seit 5.2.1 ist der Name im Kategorie-Fenster ein Knopf und der Hinweis darunter anders: verglichen werden Name, Feld und Betrag
      kopie.querySelectorAll('#categoriesContainer .subcategory-box').forEach(b => { const i = b.querySelector('input'); if (i) b.replaceWith(b.querySelector('label, .posten-name').textContent + ' ' + i.id + '=' + i.getAttribute('value') + (i.readOnly ? ' fest' : '') + '; '); });
      kopie.querySelectorAll('#income, #spent, #remaining, #saldo, #fixkostenKpiValue').forEach(e => { e.textContent = ''; });   // stehen in kpi
      kopie.querySelectorAll('#categoriesContainer > .category-section:not(.kat-card)').forEach(e => e.remove());
      return { daten: localStorage.getItem('gehaltsplaner_daten'), tab: kopie.id === 'tab4' ? 'Release Notes' : kopie.outerHTML.replace(/<canvas[^>]*>/g, '<canvas>').replace(/v5(\.\d+)+/g, 'VERSION').replace(/<!--[\s\S]*?-->/g, '').replace(/(id="\w+ScopeHint">)[^<]*/g, '$1').replace(/onBudgetInputChange\(this\)/g, 'onBudgetInputChange()').replace(/<span id="autosaveText">([^<]*)<\/span>/, '$1').replace(/Einkommen/g, 'Einnahmen').replace(/\s+/g, ' ').replace(/\d+:\d\d:\d\d/g, 'UHRZEIT'), kpi: ['income', 'spent', 'remaining', 'saverate', 'fixkostenKpiValue', 'saldo'].map(i => document.getElementById(i).textContent), jahr: currentYear, monat: currentMonth, diagramme, richtig, legenden };
    };
    // Reihen "ab Jahr" ändern und löschen sich seit 5.2.0.1 bewusst anders, das prüft tests/v5_2_0_1.js
    const aktionen = {
      monat: d => { switchTab(0); if (currentYear * 12 + currentMonth === (d ? 2027 * 12 + 11 : 2024 * 12)) return; stepMonth(d ? 1 : -1); },   // nur in vorhandenen Jahren (seit 5.1.0 fragt die App sonst). Monat und Jahr lassen sich nur in der Budgetplanung wechseln
      jahr: x => { switchTab(0); const s = document.getElementById('yearSelect4a'); s.value = 2024 + x % 4; switchYear(); },
      tab: x => switchTab(x % 4), menue: x => goSection(['users', 'settings', 'calc', 'notes', 'budget'][x % 5]),
      benutzer: x => switchToUser(String(1 + x % 2)),
      betrag: x => { const l = document.querySelectorAll('#categoriesContainer input:not([readonly])'); if (!l.length) return; const e = l[x % l.length]; e.value = x * 1.25; e.dispatchEvent(new Event('change', { bubbles: true })); },
      einkommen: x => { document.getElementById('monthlyIncome').value = x % 3 ? 2000 + x : ''; window.setMonthlyIncome ? setMonthlyIncome() : einnahmeGeaendert(document.getElementById('monthlyIncome')); },
      // Seit 5.2.4 wählt das Fenster Monate statt Jahre (tests/v5_2_4.js). Hier bekommt die neue Version dieselbe Änderung direkt, für ganze Jahre.
      fixkosten: x => { switchTab(1); const l = serienList('fixkosten'), i = x % (l.length + 1) - 1; if (i >= 0 && l[i].scope === 'from') return; openFixkostenModal(i, i < 0); const g = id => document.getElementById(id); g('modalName').value = 'Fix ' + x; g('modalBetrag').value = 5 + x; if (i < 0) g('modalCategory').selectedIndex = 1 + x % 3;
        if (g('modalScope')) { g('modalScope').value = x % 2 ? 'from' : 'year'; saveFixkostenFromModal(); return; }
        const d = { type: g('modalType').value, katId: g('modalCategory').value, category: undefined, name: 'Fix ' + x, betrag: 5 + x, bis: bisFromModal('modalBisMonat', 'modalBisJahr') }; if (!d.katId) return; serienSaveItem('fixkosten', i, d, x % 2 ? 'from' : 'year'); saveAllData(); closeFixkostenModal(); renderFixkosten(); renderInputs(); updateSummary(); showFixkostenSuccessMessage(`✓ "${d.name}" erfolgreich gespeichert!`); setTimeout(() => { const c = document.getElementById(gruppenId('fix', d)); if (c) { c.classList.add('active'); c.previousElementSibling.classList.add('active'); } }, 100); },
      sparkonto: x => { switchTab(2); const l = serienList('sparkonten'), i = x % (l.length + 1) - 1; if (i >= 0 && l[i].scope === 'from') return; openSparkontenModal(i, i < 0); const g = id => document.getElementById(id); g('sparkontenModalName').value = 'Spar ' + x; g('sparkontenModalBetrag').value = 5 + x; if (i < 0) g('sparkontenModalCategory').selectedIndex = 1 + x % 3;
        if (g('sparkontenModalScope')) { saveSparkontenFromModal(); return; }
        const d = { type: g('sparkontenModalType').value, katId: g('sparkontenModalCategory').value, category: undefined, name: 'Spar ' + x, betrag: 5 + x, bis: bisFromModal('sparkontenBisMonat', 'sparkontenBisJahr') }; if (!d.katId) return; serienSaveItem('sparkonten', i, d, 'year'); saveAllData(); closeSparkontenModal(); renderSparkonten(); renderInputs(); updateSummary(); showSparkontenSuccessMessage(`✓ "${d.name}" erfolgreich gespeichert!`); setTimeout(() => { const c = document.getElementById(gruppenId('spar', d)); if (c) { c.classList.add('active'); c.previousElementSibling.classList.add('active'); } }, 100); },
      fixWeg: x => { switchTab(1); const l = serienList('fixkosten'); if (l.length > 2 && l[x % l.length].scope !== 'from') deleteFixkosten(x % l.length); },
      sparWeg: x => { switchTab(2); const l = serienList('sparkonten'); if (l.length > 1 && l[x % l.length].scope !== 'from') deleteSparkonten(x % l.length); },
      vollbild: x => { const i = x % 2; switchTab(1 + i); (i ? toggleSparkontenChartSize : toggleFixkostenChartSize)(); },
      vollbildZu: () => { if (isFixkostenChartFullscreen) toggleFixkostenChartSize(); if (isSparkontenChartFullscreen) toggleSparkontenChartSize(); },
      kategorieWeg: x => { if (x % 6 === 0 && getKategorien().length > 4) { switchTab(3); openKategorieDeleteModal(getKategorien()[x % getKategorien().length].id); confirmDeleteKategorie(); } },
    };
    await beide(p => p.evaluate(() => { currentYear = 2024; currentMonth = 0; switchToUser('1'); }));   // 5.0.1 begann immer im Januar 2024
    const namen = Object.keys(aktionen), zahl = {}; let besser = 0, diagramme = 0, aufgefrischt = 0;
    for (let i = 0; i < SCHRITTE; i++) {
      const name = namen[zufall(namen.length)], x = zufall(100), wo = `Schritt ${i}: ${name}(${x})`;
      if (!/vollbild/.test(name)) await beide(p => p.evaluate(`(${aktionen.vollbildZu})()`));
      await beide(p => p.evaluate(`(${aktionen[name]})(${x})`));
      await beide(p => p.waitForTimeout(140));   // Summen kommen nach 100 ms
      const [va, vn] = await beide(p => p.evaluate(bild));
      // Seit 5.2.0.2 rechnet die neue Version die Kennzahlen auch nach dem Speichern eines Sparkontos neu. Die alte muss nach dem Auffrischen dasselbe zeigen.
      if (/spar/.test(name) && String(vn.kpi) !== String(va.kpi)) { await a.evaluate(() => renderInputs()); await a.waitForTimeout(140); va.kpi = (await a.evaluate(bild)).kpi; aufgefrischt++; }
      // Seit 5.2.1.1 genaue Cent, Kennungen der Kategorien über die ID, Löschen ohne Namen im Aufruf
      vn.kpi = vn.kpi.map((t, i) => fastGleich(t, va.kpi[i], i === 4 ? 0.06 : 0.56));
      for (const v of [va, vn]) v.tab = v.tab.replace(/accordion-(?!header|content|toggle)[\w-]+/g, 'KATEGORIE').replace(/(openDeleteConfirm(?:Sparkonten)?\(event, \d+)[^)]*\)/g, '$1)');
      // Seit 5.2.4 stehen die Fenster außerhalb der Tabs, und die Zeile nennt den Monat
      for (const v of [va, vn]) v.tab = v.tab.replace(/<!-- Fixkosten Modal -->/g, '').replace(/>(pro Monat|im Monat \(1\/12\)|im [A-Zä][a-zä]+ \d{4})</g, '>MONAT<').replace(/\s+/g, ' ').replace(/Tippe einen Eintrag an[^<]*/, '');
      vn.tab = fastGleich(vn.tab, va.tab, 0.06);
      for (const v of [va, vn]) for (const d of [v.diagramme, v.richtig]) for (const id in d) if (d[id]) d[id] = d[id].replace(/\d+\.\d+/g, z => String(+(+z).toFixed(2)));
      vn.legenden = vn.legenden.map((t, i) => fastGleich(t, va.legenden[i], 0.06));
      for (const k of ['daten', 'tab', 'kpi', 'jahr', 'monat']) assert.deepEqual(vn[k], va[k], wo + ', anders: ' + k);
      for (const id in va.diagramme) {
        diagramme++;
        if (vn.diagramme[id] === va.diagramme[id]) continue;
        // Einzige erlaubte Abweichung: 5.0.1 zeigte hier einen veralteten Stand (bekannter Fehler), die neue Version den richtigen oder keinen
        assert.notEqual(va.diagramme[id], va.richtig[id], wo + ', Diagramm in 5.0.1 war richtig: ' + id);
        assert.ok(vn.diagramme[id] === undefined || vn.diagramme[id] === vn.richtig[id] || vn.richtig[id] === null || vn.richtig[id] === '[[],[]]', wo + ', Diagramm falsch: ' + id); besser++;
      }
      for (const id in vn.diagramme) assert.ok(va.diagramme[id], wo + ', zusätzliches Diagramm: ' + id);
      if (!Object.keys(va.diagramme).some(id => va.diagramme[id] !== vn.diagramme[id])) assert.deepEqual(vn.legenden, va.legenden, wo + ', Legenden');
      zahl[name] = (zahl[name] || 0) + 1;
    }
    assert.ok(Object.keys(zahl).length === namen.length && diagramme > 50);
    const [za, zn] = await beide(p => p.evaluate(() => window.zeichnungen));
    ok(`${SCHRITTE} zufällige Schritte: Daten, Ansichten und Kennzahlen gleich, ${diagramme} sichtbare Diagramme verglichen (${besser} in 5.0.1 veraltet), ${aufgefrischt} Kennzahlen erst nach Auffrischen gleich, gezeichnet ${za} -> ${zn}`);

    // 2. Anmelden und Monat wechseln zeichnet nichts Unsichtbares, Tab öffnen schon
    const p = await oeffnen('/neu/', true); await p.waitForFunction(() => window.Chart);
    await p.evaluate(() => { switchToUser('1'); stepMonth(1); }); await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => window.zeichnungen || 0), 0);
    await p.evaluate(() => switchTab(1)); assert.equal(await p.evaluate(() => window.zeichnungen), 3);
    ok('Diagramme werden erst beim Öffnen des Tabs gezeichnet');

    // 3. Diagramm-Bibliothek kommt spät oder gar nicht
    chartWarten = 1200;
    const s = await oeffnen('/neu/', false); await s.evaluate(d => { localStorage.setItem('haushaltsbuch_multiuser', d); localStorage.removeItem('gehaltsplaner_daten'); clearTimeout(saveTimeout); savePending = false; }, JSON.stringify(daten));
    await s.reload({ waitUntil: 'commit' }); await s.waitForFunction(() => typeof switchToUser === 'function' && allData.users[1]); await s.evaluate(() => { switchToUser('1'); switchTab(1); });
    assert.equal(await s.evaluate(() => typeof Chart), 'undefined');
    await s.waitForFunction(() => document.getElementById('fixkostenChartGesamt').chart);
    chartWarten = 0; chartDa = false;
    const o = await oeffnen('/neu/', true); await o.waitForFunction(() => window.Chart && window.Chart.doughnut); await o.evaluate(() => { switchToUser('1'); switchTab(1); });
    assert.match(await o.textContent('#fixkostenCategoryContainer'), /Miete/); chartDa = true;
    ok('Diagramm-Bibliothek kommt spät: Diagramm erscheint; kommt nicht: App läuft');

    // 4. Release Notes vollständig, neueste zuerst
    await p.evaluate(() => goSection('notes'));
    const notes = await p.innerText('#releaseNotesHost');
    assert.ok(notes.includes('v' + V) && /v5\.0\.1/.test(notes) && /v4\.0\.7/.test(notes)); assert.equal(notes.split('(aktuell)').length, 2);
    const karten = h => h.slice(h.indexOf('id="releaseNotesSrc"')).split('</script>')[0].split('<!-- v5.0.1:')[1].trimEnd();
    assert.equal(karten(neu), karten(alt).replace('; border-width: 3px', '').replace(' (aktuell)', ''));   // nur die Markierung des bisher neuesten Eintrags entfällt ok('Release Notes: neuer Eintrag oben, alte unverändert');

    // 5. Update von der echten 5.0.1 über "Installieren", danach Start ohne Internet
    served = alt;
    const u = await oeffnen('/app/', true); await u.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent));
    await u.evaluate(() => { switchToUser('1'); flushPendingSave(); }); const vorher = await u.evaluate(() => { writeAllDataNow(); return localStorage.getItem('gehaltsplaner_daten'); });
    served = neu; await u.evaluate(() => checkForAppUpdate(false)); await u.click('#appUpdateBannerBtn');
    await Promise.all([u.waitForEvent('load'), u.click('#cloudConfirmOk')]);
    await u.waitForFunction(() => window.Chart && /^✓/.test(document.getElementById('appOfflineStatus').textContent)); await u.waitForTimeout(600);
    netz = false; await u.reload(); await u.waitForFunction(() => window.Chart && window.Chart.prototype.destroy); await u.waitForTimeout(600);
    assert.ok((await u.title()).includes('v' + V + ' ')); assert.equal(await u.evaluate(() => localStorage.getItem('gehaltsplaner_daten')), vorher);
    await u.evaluate(() => { switchToUser('1'); switchTab(1); }); assert.ok(await u.evaluate(() => !!document.getElementById('fixkostenChartMonats').chart));
    ok('Update von 5.0.1 installiert, Start ohne Internet mit Diagrammen, Daten Zeichen für Zeichen gleich');
    assert.deepEqual(fehler, []); ok('Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
