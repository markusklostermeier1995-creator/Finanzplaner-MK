// Browser-Test für v5.1.0: Jahre anlegen und entfernen, zwei Geräte mit nachgebauter Cloud, ohne Internet, Update von der echten 5.0.2.1.
// Start: node tests/v5_1_0.js [Durchgänge im Zufallsteil] [Startwert]. Alle Daten sind erfunden, die echte Cloud wird nie angesprochen.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite');
const root = path.join(__dirname, '..');
const neu = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const alt = execFileSync('git', ['show', '49a0664:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const RUNDEN = Number(process.argv[2] || 40); let saat = Number(process.argv[3] || 1);
const zufall = n => { saat = (saat * 1103515245 + 12345) % 2147483648; return Math.floor(saat / 2147483648 * n); };
const ok = t => console.log('ok  ' + t), KEY = 'gehaltsplaner_daten';
const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;
const token = 'x.' + Buffer.from('{"sub":"test-konto"}').toString('base64') + '.x';
// Kennzahlen aller Monate mehrerer Jahre, wie die App sie rechnet; an einer Kopie, damit das Nachsehen nichts verändert
const zahlen = jahre => {
  const echt = allData, y0 = currentYear, m0 = currentMonth, aus = {};
  allData = JSON.parse(JSON.stringify(echt));
  try {
    jahre.forEach(y => { for (let m = 0; m < 12; m++) {
      currentYear = y; currentMonth = m; const s = { ausgaben: 0, sparen: 0 }, f = getFixkostenTotal(), k = getSparkontenTotal();
      getKategorien().forEach(kat => activePosten(kat).forEach(p => { s[kat.tag] += planBetrag(y, m, p.id); }));
      aus[y + '-' + m] = [getMonthIncome(), s.ausgaben + f.total + k.total, s.sparen + f.totalSpar + k.totalSpar].map(v => Math.round(v * 100)).join('/');
    } });
  } finally { allData = echt; currentYear = y0; currentMonth = m0; }
  return aus;
};

(async () => {
  assert.equal(bauen(), neu, 'bitte "node bauen.js" ausführen'); assert.ok(neu.includes('const DATA_FORMAT = 3;'));
  let served = neu, netz = true, n = 0;
  const srv = http.createServer((q, r) => {
    if (!netz) return q.socket.destroy();
    if (q.url.includes('sw.js')) { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt/') ? alt : served);
  }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(), fehler = [];
  const stempel = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++n)).toISOString();
  const cloud = { data: null, updated_at: stempel() };
  // Ein Gerät; mitCloud: schon einmal mit der Cloud abgeglichen
  async function geraet(name, { ort = '/', mitCloud, daten = stand, datum } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE' }), g = { name, offline: false };
    await ctx.route(u => !u.href.startsWith(basis), r => {
      const q = r.request(), u = new URL(q.url());
      if (u.href.includes('Chart.js') && netz) return r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'window.Chart = class { destroy() {} };' });
      if (!u.host.includes('supabase') || g.offline || !netz) return r.abort();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.pathname.endsWith('/buchungen')) return json(200, []);
      if (!u.pathname.endsWith('/app_data')) return json(200, {});
      if (q.method() === 'PATCH') {
        if (u.searchParams.get('updated_at') !== 'eq.' + cloud.updated_at) return json(200, []);
        cloud.data = jsonb(q.postDataJSON().data); cloud.updated_at = stempel(); return json(200, [cloud]);
      }
      if (!cloud.data) return json(200, []);
      return json(200, [Object.assign({ dataFormat: cloud.data.dataFormat }, cloud)]);
    });
    const p = g.p = await ctx.newPage();
    if (datum) await p.clock.setFixedTime(new Date(datum));
    p.on('pageerror', e => fehler.push(name + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|MIME/.test(m.text())) fehler.push(name + ': ' + m.text()); });
    p.on('dialog', d => { fehler.push(name + ': Dialog ' + d.message()); d.accept(); });
    await p.goto(basis + ort);
    await p.evaluate(([d, t]) => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); if (t) localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: 9999999999, email: 'test@example.com' })); }, [JSON.stringify(daten), mitCloud ? token : '']);
    await p.reload();
    if (mitCloud) {
      if (!cloud.data) cloud.data = jsonb({ dataFormat: 3, data: await p.evaluate(() => allData) });
      await p.evaluate(() => cloudDownloadStart()); await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
      await p.waitForTimeout(700);
    }
    g.ev = (f, a) => p.evaluate(f, a);
    g.an = () => g.ev(() => switchToUser('1'));
    g.jahre = () => g.ev(() => jahreListe());
    g.zahlen = j => p.evaluate(`(${zahlen})(${JSON.stringify(j)})`);
    g.stand = () => g.ev(() => { flushPendingSave(); return cloudCanonical(allData); });
    g.sichern = async () => { await g.ev(() => flushPendingSave()); await g.ev(() => cloudAutoUploadRun()); };
    g.zurueck = () => g.ev(() => { cloudLastRemoteCheck = 0; return cloudCheckRemote(true); }).catch(() => {});   // lädt dabei eventuell neu
    g.anlegen = async (jahr, quelle) => { await g.ev(() => openJahrModal()); await p.selectOption('#jahrNeu', String(jahr)); if (quelle !== undefined) await p.selectOption('#jahrQuelle', String(quelle)); await p.click('#jahrAnlegenKnopf'); };
    g.jahr = async (tab, jahr) => { await p.click(`#tab${tab} .jahr-wahl`); await p.click(`#jahreListe .jahr-auf:has-text("${jahr}")`); };   // seit 5.1.3
    g.entfernen = async jahr => { await g.ev(j => { jahrEntfernenFragen(j); }, jahr); await p.click('#cloudConfirmOk'); };
    await g.an();
    return g;
  }
  const teile = {
    // Bestand: gleiche Zahlen wie 5.0.2.1, nur angesehene Jahre verschwinden aus der Auswahl
    async bestand() {
      const a = await geraet('5.0.2.1', { ort: '/alt/' });
      await a.ev(() => { [2029, 2035, 2022].forEach(y => { currentYear = y; renderInputs(); renderFixkosten(); renderSparkonten(); }); currentYear = 2031; setStandardEinnahme(2031, 4000); writeAllDataNow(); });
      const voll = await a.ev(k => localStorage.getItem(k), KEY), alle = Array.from({ length: 16 }, (_, i) => 2020 + i), vorher = await a.zahlen(alle);
      const g = await geraet('neu'); await g.ev(([k, d]) => { clearTimeout(saveTimeout); savePending = false; localStorage.setItem(k, d); }, [KEY, voll]); await g.p.reload(); await g.p.waitForTimeout(700);
      assert.equal(await g.ev(k => localStorage.getItem(k), KEY), voll); await g.an(); await g.ev(() => { switchTab(1); switchTab(2); switchTab(0); goSection('settings'); switchTab(0); flushPendingSave(); });
      assert.equal(await g.ev(k => localStorage.getItem(k), KEY), voll); assert.deepEqual(await g.zahlen(alle), vorher);
      assert.deepEqual(await g.jahre(), [2024, 2025, 2026, 2027, 2031]);
      for (const tab of [0, 1, 2]) { await g.ev(t => switchTab(t), tab); await g.p.click(`#tab${tab} .jahr-wahl`); assert.deepEqual(await g.p.locator('#jahreListe strong').allTextContents(), ['2031', '2027', '2026', '2025', '2024']); await g.p.keyboard.press('Escape'); }
      ok('Bestand: 192 Monate gleich wie in 5.0.2.1, Jahre mit Inhalt da, nur angesehene nicht, Starten und Ansehen schreibt nichts');
    },
    // Anlegen über alle Wege, mit Vorlage und leer
    async anlegen() {
      const g = await geraet('Anlegen', { datum: '2027-03-05T10:00:00' }), { p, ev } = g, J = [2024, 2025, 2026, 2027];
      assert.deepEqual(await ev(() => [currentYear, currentMonth, document.getElementById('monthSelect4a').value, document.getElementById('jahrHinweis').style.display]), [2027, 2, '2', 'none']);
      const vorher = await g.zahlen(J), roh = await g.stand();
      await p.selectOption('#monthSelect4a', '11'); await p.click('.period-arrow >> nth=1');   // Dezember 2027 -> Jahr 2028 gibt es noch nicht
      assert.ok(await p.isVisible('#jahrModal')); assert.equal(await p.inputValue('#jahrNeu'), '2028'); assert.equal(await p.inputValue('#jahrQuelle'), '2027');
      await p.click('#jahrModal button:text("Abbrechen")'); assert.deepEqual([await g.jahre(), await ev(() => currentYear), await g.stand()], [J, 2027, roh]);
      await p.click('#tab0 .jahr-neu-knopf'); assert.ok(await p.isVisible('#jahrModal')); assert.equal(await p.textContent('#yearSelect4a'), '2027'); await p.keyboard.press('Escape'); assert.ok(!await p.isVisible('#jahrModal'));
      await ev(() => { const k = allData.users[1]; k.fixkosten[2027].push({ id: 'einzel', katId: 'k2', name: 'Kurs', type: 'monatsausgabe', betrag: 40, scope: 'year' }); k.kategorien[1].posten.push({ id: 'nur27', name: 'Messe', von: '2027-05', bis: '2027-05' }); k.plan['2027-05'].posten.nur27 = 60; saveAllData(); });
      const mitExtras = await g.zahlen(J);
      await p.click('.period-arrow >> nth=1');
      assert.match(await p.textContent('#jahrInfoWerte'), /^69 Beträge .*Nicht dabei, weil sie 2028 nicht gelten: Messe\./); assert.match(await p.textContent('#jahrEinkommenText'), /November/); assert.match(await p.textContent('#jahrEinzelnText'), /Kurs/); assert.ok(!/Fitnessstudio/.test(await p.textContent('#jahrEinzelnText')));
      await p.check('#jahrMitEinkommen'); await p.check('#jahrMitEinzelnen'); await p.click('#jahrAnlegenKnopf');
      assert.deepEqual(await ev(() => [currentYear, currentMonth, document.getElementById('yearSelect4a').value]), [2028, 0, '2028']); assert.deepEqual(await g.jahre(), [...J, 2028]);
      const z = await g.zahlen([...J, 2028]); J.forEach(y => { for (let m = 0; m < 12; m++) assert.equal(z[y + '-' + m], mitExtras[y + '-' + m]); });
      // 2028 = 2027 ohne das beendete Fitnessstudio (bis Juni) und ohne die Messe im Mai
      for (let m = 0; m < 12; m++) { const q = z['2027-' + m].split('/').map(Number), w = [q[0], q[1] - (m < 6 ? 2990 : 0) - (m === 4 ? 6000 : 0), q[2]].join('/'); assert.equal(z['2028-' + m], w, 'Monat ' + m); }
      // Jeder Monat bleibt einzeln anpassbar
      await p.selectOption('#monthSelect4a', '4'); await p.waitForTimeout(60); await ev(() => { const e = document.getElementById('posten_k2-0'); e.value = 999; e.dispatchEvent(new Event('change', { bubbles: true })); });
      assert.deepEqual(await ev(() => [3, 4, 5].map(m => planBetrag(2028, m, 'k2-0')).concat(planBetrag(2027, 4, 'k2-0'))), [395, 999, 405, 400]);
      await g.anlegen(2029, ''); assert.deepEqual(await ev(() => [currentYear, Object.keys(allData.users[1].plan).some(k => k.startsWith('2029')), serienList('fixkosten').map(i => i.name)]), [2029, false, ['Miete', 'Kfz-Versicherung', 'Musik']]);
      await g.anlegen(2023, 2024); assert.deepEqual([await g.jahre(), await ev(() => currentYear)], [[2023, ...J, 2028, 2029], 2023]); assert.deepEqual(await g.zahlen(J), mitExtras);
      await ev(() => flushPendingSave()); await p.reload(); await g.an(); assert.deepEqual(await g.jahre(), [2023, ...J, 2028, 2029]);
      await ev(() => { openBudgetCopyModal(); closeBudgetCopyModal(); openSzNew(); closeSzNew(); }); for (const id of ['budgetCopySourceYear', 'szNewYear']) assert.deepEqual(await ev(i => [...document.getElementById(i).options].map(o => +o.value), id), [2023, ...J, 2028, 2029]);
      assert.notDeepEqual(vorher, mitExtras);
      ok('Anlegen: über Pfeil, Knopf und Liste, mit Werten oder leer, Vorschau stimmt, andere Jahre gleich, Monate einzeln änderbar');

      // Der letzte Betrag wird gelöscht: Jahr bleibt. Jahreswechsel unter Fixkosten nimmt die Budgetplanung mit.
      const l = await geraet('Leeren'); await l.ev(() => { const u = allData.users[1]; setStandardEinnahme(2040, 10); flushPendingSave(); currentYear = 2040; jahrAnzeigePruefen(); delete u.einnahmenStandard[2040]; writeAllDataNow(); }); await l.p.reload(); await l.an(); assert.ok((await l.jahre()).includes(2040));
      await l.jahr(0, 2024); await l.p.selectOption('#monthSelect4a', '0'); await l.ev(() => switchTab(1)); await l.jahr(1, 2027); await l.ev(() => switchTab(0)); await l.p.waitForTimeout(60);
      const v24 = await l.zahlen([2024]); await l.ev(() => { allData.users[1].plan['2027-01'].posten['k2-0'] = 1; inputsDirty = true; renderInputs(); }); await l.p.waitForTimeout(60); await l.ev(() => { const e = document.getElementById('posten_k1-0'); e.value = 12; e.dispatchEvent(new Event('change', { bubbles: true })); });
      assert.deepEqual(await l.ev(() => [document.getElementById('yearSelect4a').value, planBetrag(2027, 0, 'k1-0'), planBetrag(2027, 0, 'k2-0')]), ['2027', 12, 1]); assert.deepEqual(await l.zahlen([2024]), v24);
      ok('Geleertes Jahr bleibt, Jahreswechsel unter Fixkosten gilt auch in der Budgetplanung');

      // Neuer Benutzer, neues Kalenderjahr
      const b = await geraet('Neujahr', { datum: '2028-02-01T09:00:00' }); assert.deepEqual(await b.ev(() => [currentYear, currentMonth]), [2027, 1]); await b.p.click('#jahrHinweis button'); await b.p.click('#jahrAnlegenKnopf');
      assert.deepEqual(await b.ev(() => [currentYear, currentMonth, document.getElementById('jahrHinweis').style.display]), [2028, 1, 'none']);
      await b.ev(() => { currentYear = 2025; document.getElementById('newUserName').value = 'Neu'; createUser(); }); assert.deepEqual([await b.jahre(), await b.ev(() => currentYear)], [[2028], 2028]);
      await b.ev(() => openJahrModal()); assert.deepEqual(await b.ev(() => [...document.getElementById('jahrQuelle').options].map(o => o.text)), ['2028 (nichts zu übernehmen)', 'Leer beginnen']); await b.p.click('#jahrAnlegenKnopf'); await b.ev(() => flushPendingSave()); assert.deepEqual(await b.jahre(), [2028, 2029]);
      await b.an(); assert.deepEqual(await b.jahre(), [2024, 2025, 2026, 2027, 2028]);
      ok('Neues Kalenderjahr wird angeboten, neuer Benutzer beginnt mit dem laufenden Jahr, Benutzer haben eigene Jahre');
    },
    // Zufällige Reihen, Jahre anlegen und entfernen: die Zahlen aller übrigen Jahre bleiben gleich
    async zufallsteil() {
      const g = await geraet('Zufall'), zahl = { an: 0, weg: 0 };
      for (let i = 0; i < RUNDEN; i++) {
        if (i % 10 === 0) { await g.ev(d => { allData = zuAktuellemFormat(d); jahreGesehen = {}; currentUser = '1'; currentYear = 2026; }, stand); }
        await g.ev(x => {
          const j = jahreListe(), y = j[x[0] % j.length], kind = x[1] % 2 ? 'fixkosten' : 'sparkonten'; currentYear = y; currentMonth = x[2] % 12;
          const l = serienList(kind), d = { katId: 'k' + (1 + x[3] % 6), name: 'E' + x[3] + x[4], type: x[3] % 2 ? 'monatsausgabe' : 'jahresausgabe', betrag: 1 + x[4], bis: x[2] % 4 ? '' : (y + x[3] % 3) + '-05' };
          const w = x[5] % 7;
          if (w < 3) serienSaveItem(kind, w ? x[3] % (l.length + 1) - 1 : -1, d, ['year', 'from', 'all'][w ? x[4] % 3 : x[4] % 2]);
          else if (w === 3 && l.length) serienDeleteItem(kind, x[3] % l.length, ['year', 'from', 'all'][x[4] % 3]);
          else if (w === 4) setStandardEinnahme(y, 1000 + x[4]); else if (w === 5) setMonatsEinnahme(y, currentMonth, x[4] * 9); else planMonatAnlegen(y, currentMonth).posten['k2-0'] = x[4];
          saveAllData();
        }, Array.from({ length: 6 }, () => zufall(97)));
        await g.ev(() => flushPendingSave());
        const jahre = await g.jahre(), weg = jahre.length > 1 && zufall(2), y = weg ? jahre[zufall(jahre.length)] : 2020 + zufall(14);
        if (!weg && jahre.includes(y)) continue;
        const rest = jahre.filter(j => j !== y), vorher = await g.zahlen(rest);
        if (weg) await g.ev(y => jahrEntfernen(y), y); else await g.ev(([y, q, a, b]) => jahrAnlegen(y, q, a, b), [y, zufall(4) ? jahre[zufall(jahre.length)] : null, !!zufall(2), !!zufall(2)]);
        zahl[weg ? 'weg' : 'an']++;
        const wo = `Runde ${i}: ${y} ${weg ? 'entfernt' : 'angelegt'}`;
        assert.deepEqual(await g.zahlen(rest), vorher, wo); assert.deepEqual(await g.jahre(), weg ? rest : [...jahre, y].sort(), wo);
        assert.ok(await g.ev(() => jahreListe().every(j => ['fixkosten', 'sparkonten'].every(k => { const ids = ((allData.users[1][k] || {})[j] || []).map(i => i.id); return new Set(ids).size === ids.length; }))), wo + ', doppelte Kennung');
      }
      assert.ok(zahl.an > 5 && zahl.weg > 5);
      ok(`Zufallsteil: ${zahl.an}-mal angelegt, ${zahl.weg}-mal entfernt, Zahlen der übrigen Jahre immer gleich`);
    },
    // Entfernen mit Rückfrage, Buchungen schützen das Jahr
    async entfernen() {
      const g = await geraet('Entfernen'), { ev, p } = g; await g.anlegen(2028, 2027);
      await ev(() => openJahrePop()); await p.click('[aria-label="2028 entfernen"]'); assert.match(await p.textContent('#cloudConfirmBody'), /69 Beträge/); await p.click('#cloudConfirmModal button:text("Abbrechen")'); assert.ok((await g.jahre()).includes(2028));
      await p.click('[aria-label="2028 entfernen"]'); await p.click('#cloudConfirmOk'); assert.deepEqual([await g.jahre(), await ev(() => currentYear), await p.locator('.jahr-zeile').count()], [[2024, 2025, 2026, 2027], 2027, 4]);
      await ev(() => flushPendingSave()); await p.reload(); await g.an(); assert.deepEqual(await g.jahre(), [2024, 2025, 2026, 2027]);
      await g.anlegen(2028, ''); assert.equal(await ev(() => Object.keys(allData.users[1].plan).filter(k => k.startsWith('2028')).length), 0); await g.entfernen(2028);
      await ev(() => buchungAnlegen({ profil: '1', datum: '2026-04-02', betrag: 5, art: 'ausgabe', ziel: { art: 'posten', id: 'k2-0' } })); await ev(() => jahrEntfernenFragen(2026)); assert.ok(!await p.isVisible('#cloudConfirmModal')); assert.ok((await g.jahre()).includes(2026));
      for (const y of [2024, 2025, 2027]) await g.entfernen(y); await ev(() => openJahrePop()); assert.deepEqual([await g.jahre(), await p.locator('.jahr-weg').count()], [[2026], 0]);
      ok('Entfernen: nur nach Rückfrage, auch nach Neustart weg, neu anlegbar, geschützt mit Buchungen, das letzte Jahr bleibt');
    },
    // Zwei Geräte und ohne Internet
    async geraete() {
      const mac = await geraet('Mac', { mitCloud: true }), iphone = await geraet('iPhone', { mitCloud: true }), zustand = g => g.ev(() => cloudState);
      const kommt = (g, y, da) => g.p.waitForFunction(([y, da]) => typeof allData !== 'undefined' && document.readyState === 'complete' && !!currentUser && jahreListe().includes(y) === da, [y, da], { timeout: 8000 });
      const c0 = cloud.updated_at; for (const g of [mac, iphone]) { await g.sichern(); await g.zurueck(); } assert.deepEqual([cloud.updated_at, await zustand(mac), await zustand(iphone)], [c0, 'idle', 'idle']);
      // Nacheinander
      await mac.anlegen(2028, 2027); await mac.sichern(); await iphone.zurueck(); await kommt(iphone, 2028, true); await iphone.p.waitForTimeout(700); assert.deepEqual(await iphone.zahlen([2028]), await mac.zahlen([2028]));
      // Gleichzeitig und offline dasselbe Jahr gleich angelegt: kein Konflikt
      mac.offline = iphone.offline = true;
      await mac.anlegen(2029, 2028); await iphone.anlegen(2029, 2028); await mac.sichern(); await iphone.sichern(); assert.equal(await mac.stand(), await iphone.stand());
      mac.offline = iphone.offline = false; await mac.sichern(); await iphone.zurueck(); await iphone.sichern();
      assert.deepEqual([await zustand(mac), await zustand(iphone), await iphone.ev(() => cloudDirty), (await iphone.jahre()).slice(-2)], ['idle', 'idle', false, [2028, 2029]]);
      // Verschieden angelegt: Rückfrage, beide Stände bleiben
      mac.offline = iphone.offline = true; await mac.anlegen(2030, 2029); await iphone.anlegen(2030, '');
      mac.offline = iphone.offline = false; await mac.sichern(); const c1 = JSON.stringify(cloud); await iphone.zurueck(); await iphone.sichern();
      assert.equal(await zustand(iphone), 'conflict'); assert.equal(JSON.stringify(cloud), c1); assert.ok(await iphone.p.isVisible('#cloudSyncBanner')); assert.ok(await iphone.ev(() => jahreListe().includes(2030) && !MONTHS.some((_, m) => Object.keys(planMonat(2030, m).posten).length)));
      await iphone.ev(() => cloudDownloadStart()); await Promise.all([iphone.p.waitForNavigation(), iphone.p.click('#cloudConfirmOk')]); await iphone.p.waitForTimeout(700); await iphone.an(); assert.ok(await iphone.ev(() => MONTHS.some((_, m) => Object.keys(planMonat(2030, m).posten).length)));
      // Mac entfernt das Jahr, das am iPhone gerade offen ist
      await iphone.ev(() => { document.getElementById('yearSelect4a').value = 2030; switchYear(); }); await mac.entfernen(2030); await mac.sichern(); await iphone.zurueck(); await kommt(iphone, 2030, false);
      assert.deepEqual(await iphone.ev(() => [currentYear, document.getElementById('yearSelect4a').value]), [2029, '2029']);
      ok('Zwei Geräte: gleiches Jahr gleichzeitig offline ohne Konflikt, verschieden angelegt mit Rückfrage, entferntes Jahr verschwindet sauber');

      // 5.0.2.1 daneben: ändert etwas und lässt die Jahre stehen
      const altes = await geraet('5.0.2.1', { ort: '/alt/', mitCloud: true }); await altes.ev(() => { allData.users[1].plan['2024-01'].posten['k1-0'] = 55; saveAllData(); }); await altes.sichern();
      await mac.p.waitForTimeout(2100); await mac.ev(() => document.activeElement.blur()); await mac.zurueck(); await mac.p.waitForFunction(() => typeof allData !== 'undefined' && planBetrag && currentUser && planBetrag(2024, 0, 'k1-0') === 55, null, { timeout: 8000 });
      assert.deepEqual((await mac.jahre()).slice(-2), [2028, 2029]); assert.deepEqual(await mac.ev(() => allData.users[1].jahre), { 2028: true, 2029: true, 2030: false });
      ok('5.0.2.1 auf dem anderen Gerät: Abgleich läuft weiter, angelegte und entfernte Jahre bleiben so');
    },
    // Update über "Installieren", danach ohne Internet starten und ein Jahr anlegen
    async update() {
      served = alt; const g = await geraet('Update'), { p, ev } = g;
      await p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent)); const vorher = await ev(k => { writeAllDataNow(); return localStorage.getItem(k); }, KEY);
      served = neu; await ev(() => checkForAppUpdate(false)); await p.click('#appUpdateBannerBtn'); await Promise.all([p.waitForEvent('load'), p.click('#cloudConfirmOk')]);
      await p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent)); await p.waitForTimeout(600);
      netz = false; await p.reload(); assert.match(await p.title(), /v5\.1\.\d/); assert.equal(await ev(k => localStorage.getItem(k), KEY), vorher);
      await g.an(); await g.anlegen(2028, 2027); await ev(() => flushPendingSave()); await p.reload(); await g.an(); assert.deepEqual(await g.jahre(), [2024, 2025, 2026, 2027, 2028]); netz = true;
      ok('Update von 5.0.2.1 installiert, Daten gleich, ohne Internet gestartet und ein Jahr angelegt');
    }
  };
  try {
    await Promise.all(['bestand', 'anlegen', 'zufallsteil', 'entfernen', 'geraete'].map(t => teile[t]().catch(e => { e.message = t + ': ' + e.message; throw e; })));
    await teile.update();   // schaltet das Netz ab, deshalb allein
    assert.deepEqual(fehler, []); ok('Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
