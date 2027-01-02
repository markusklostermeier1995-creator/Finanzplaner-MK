// Browser-Test für v5.2.0: Einnahmen aufteilen (Gehalt, Kapitalerträge, Andere Erträge). Vergleich mit der echten 5.1.5.
// Start: node tests/v5_2_0.js [Ordner für Bilder] [Zufallsstände] [Startwert]. Alle Daten sind erfunden, das Internet ist gesperrt, die Cloud nachgebaut.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { bauen } = require('../bauen'), { stand } = require('./testseite'), { fastGleich } = require('./hilfen');
const root = path.join(__dirname, '..'), bilder = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null;
const neu = bauen(), alt = execFileSync('git', ['show', '8de2d371:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
let saat = Number(process.argv[4] || 1); const ANZAHL = Number(process.argv[3] || 25);
const zufall = n => { saat = (saat * 1103515245 + 12345) % 2147483648; return Math.floor(saat / 2147483648 * n); };
const kopie = o => JSON.parse(JSON.stringify(o)), jsonb = o => Array.isArray(o) ? o.map(jsonb) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(o[k])])) : o;
const ok = t => console.log('ok  ' + t);
(async () => {
  assert.equal(neu, fs.readFileSync(path.join(root, 'index.html'), 'utf8'), 'bitte "node bauen.js" ausführen');
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/alt') ? alt : neu); }).listen(0);
  const basis = 'http://localhost:' + srv.address().port, browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  let n = 0; const stempel = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++n)).toISOString();
  const cloud = { data: null, updated_at: stempel(), geschrieben: 0 };
  const oeffnen = async (ort, { w = 390, farbe = 'light', daten = stand, token } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, colorScheme: farbe, locale: 'de-DE', serviceWorkers: 'block', deviceScaleFactor: bilder ? 2 : 1 });
    await ctx.route(u => !u.href.startsWith(basis), r => {
      const q = r.request(), u = new URL(q.url()); if (!token || !u.host.includes('supabase')) return r.abort();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.pathname.endsWith('/buchungen')) return json(200, []);
      if (!u.pathname.endsWith('/app_data')) return json(200, {});
      if (q.method() === 'PATCH') {
        if (u.searchParams.get('updated_at') !== 'eq.' + cloud.updated_at) return json(200, []);
        cloud.data = jsonb(q.postDataJSON().data); cloud.updated_at = stempel(); cloud.geschrieben++; return json(200, [cloud]);
      }
      return json(200, cloud.data ? [Object.assign({ dataFormat: cloud.data.dataFormat ?? null }, cloud)] : []);
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => fehler.push(e.message)); p.on('dialog', d => { if (!/^✅ Import erfolgreich/.test(d.message())) fehler.push('Dialog ' + d.message()); d.accept(); });
    await p.clock.setFixedTime(new Date('2027-03-05T10:00:00'));
    await p.goto(basis + ort);
    await p.evaluate(([d, t]) => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); if (t) localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: 9999999999, email: 'test@example.com' })); }, [JSON.stringify(daten), token]);
    await p.reload(); await p.evaluate(() => switchToUser('1')); await p.waitForTimeout(150); return p;
  };
  const zeile = p => p.evaluate(() => { updateSummary(); const t = id => document.getElementById(id).textContent; return { ein: t('income'), hinweis: t('incomeHint'), saldo: t('saldo') }; });
  const monat = (p, y, m) => p.evaluate(([y, m]) => { currentMonth = m; document.getElementById('monthSelect4a').value = m; jahrOeffnen(y); }, [y, m]);
  const gespeichert = p => p.evaluate(() => { flushPendingSave(); return JSON.parse(localStorage.getItem('gehaltsplaner_daten')); });
  const zahl = s => Number(s.replace(/[^\d,-]/g, '').replace(',', '.'));
  const teile = {
    // Zufällige Stände der 5.1.5: nichts wird beim Start umgeschrieben, alle Monate und der Schnellrechner rechnen gleich
    async gleich() {
      const a = await oeffnen('/alt'), b = await oeffnen('/neu'); let monate = 0;
      for (let i = 0; i < ANZAHL; i++) {
        const d = kopie(stand), u = d.users[1]; u.monthlyStandard = {};
        [2024, 2025, 2026, 2027].forEach(y => { if (zufall(2)) u.monthlyStandard[y] = 1000 + zufall(300000) / 100; Object.values(u.data[y]).forEach(md => { delete md.monthlyIncome; if (!zufall(3)) md.monthlyIncome = 500 + zufall(500000) / 100; Object.values(md).forEach(k => { if (k && typeof k === 'object') Object.keys(k).forEach(p => { k[p] = zufall(3) ? zufall(50000) / 100 : 0; }); }); }); });
        if (!zufall(4)) u.income = 1234.56;
        // So liegt der Stand nach 5.1.5 auf dem Gerät
        const text = await a.evaluate(d => { allData = zuAktuellemFormat(d); return JSON.stringify(allData); }, d);
        const rechnen = ([text, neueApp]) => {
          allData = JSON.parse(text); currentUser = '1'; const r = [];
          [2024, 2025, 2026, 2027, 2028].forEach(y => MONTHS.forEach((_, m) => { currentYear = y; currentMonth = m; const b = szBasisFromMonth(y, m); r.push([getMonthIncome(), b.income, szTotals(b.income, b.lines).saldo, neueApp ? monatsEinnahmen(y, m) : getMonthIncome()].join('/')); }));
          return r;
        };
        const [ra, rb] = [await a.evaluate(rechnen, [text, false]), await b.evaluate(rechnen, [text, true])];
        assert.deepEqual(rb, ra, 'Stand ' + i); monate += ra.length;
      }
      // Kacheln im echten Ablauf, mit dem Gerätespeicher der 5.1.5
      const c = await oeffnen('/alt'), d = await oeffnen('/neu'), roh = await c.evaluate(() => { flushPendingSave(); return localStorage.getItem('gehaltsplaner_daten'); });
      await d.evaluate(t => { clearTimeout(saveTimeout); savePending = false; localStorage.setItem('gehaltsplaner_daten', t); }, roh); await d.reload(); await d.evaluate(() => switchToUser('1')); await d.waitForTimeout(300);
      for (const [y, m] of [[2024, 0], [2026, 10], [2027, 2], [2027, 10]]) { await monat(c, y, m); await monat(d, y, m); await d.waitForTimeout(50); const neu = await zeile(d), alt = await zeile(c); for (const k of ['ein', 'saldo']) neu[k] = fastGleich(neu[k], alt[k], 0.56); assert.deepEqual(neu, alt); }
      assert.equal(await d.evaluate(() => { flushPendingSave(); return localStorage.getItem('gehaltsplaner_daten'); }), roh);
      ok(`${monate} Monate aus ${ANZAHL} Zufallsständen: Einnahmen, Saldo und Schnellrechner gleich wie in der echten 5.1.5, Start und Ansehen schreiben nichts um`);
    },
    async eintragen() {
      const p = await oeffnen('/neu'); await monat(p, 2027, 2); const vor = await zeile(p); assert.deepEqual([vor.ein, vor.hinweis], ['€3.350,00', 'Standard 2027']);
      await p.click('.kpi-click'); assert.equal(await p.textContent('#incomeModalMonth'), 'März 2027');
      assert.deepEqual(await p.$$eval('#einnahmenListe .posten-name', l => l.map(e => e.textContent)), ['Gehalt', 'Kapitalerträge', 'Zinsen', 'Dividenden', 'Andere Erträge']);
      const summe = () => p.textContent('#einnahmenSumme');
      await p.fill('#einnahme_zinsen', '11.8'); await p.press('#einnahme_zinsen', 'Tab'); assert.equal(await summe(), '€3.361,80');
      await p.fill('#einnahme_dividenden', '50'); await p.fill('#einnahme_andere', '20'); await p.fill('#monthlyIncome', '3400'); await p.press('#monthlyIncome', 'Tab');
      assert.equal(await summe(), '€3.481,80'); assert.equal(await p.textContent('[data-ein-kat="kapital"]'), '€61,80'); assert.equal(await p.textContent('#gehaltHinweis'), 'Abweichend nur in diesem Monat.');
      if (bilder) await p.screenshot({ path: path.join(bilder, 'ausgefuellt.png') });
      // Falsche Eingabe ändert nichts
      await p.fill('#einnahme_andere', '-5'); await p.press('#einnahme_andere', 'Tab'); assert.equal(await p.inputValue('#einnahme_andere'), '20');
      await p.click('#gehaltStandardKnopf'); assert.equal(await summe(), '€3.431,80'); assert.ok(!await p.isVisible('#gehaltStandardKnopf'));
      // Standard im selben Fenster ändern; offene Eingabe zählt auch bei Escape
      await p.fill('#standardGehaltInput', '3500'); await p.press('#standardGehaltInput', 'Tab'); assert.equal(await summe(), '€3.581,80');
      await p.fill('#einnahme_andere', '30'); await p.keyboard.press('Escape'); assert.ok(!await p.isVisible('#incomeModal'));
      const nach = await zeile(p); assert.deepEqual([nach.ein, nach.hinweis], ['€3.591,80', 'Standard 2027, dazu €91,80']); assert.equal(Math.round((zahl(nach.saldo) - zahl(vor.saldo)) * 100), 24180);
      const d = await gespeichert(p); assert.deepEqual(d.users[1].plan['2027-03'].einnahmen, { zinsen: 11.8, dividenden: 50, andere: 30 }); assert.deepEqual(d.users[1].einnahmen, [{ id: 'gehalt', name: 'Gehalt' }]);
      // Anderer Monat ist nicht betroffen, Zinsen haben keinen Standard; nach dem Neuladen steht alles da
      await p.click('[aria-label="Nächster Monat"]'); await p.waitForTimeout(150); assert.equal((await zeile(p)).ein, '€3.500,00'); await p.click('.kpi-click'); assert.equal(await p.inputValue('#einnahme_zinsen'), ''); await p.click('#incomeModal .btn-primary');
      await p.reload(); await p.evaluate(() => switchToUser('1')); await monat(p, 2027, 2); await p.waitForTimeout(100); assert.equal((await zeile(p)).ein, '€3.591,80');
      await p.click('.kpi-click'); for (const id of ['zinsen', 'dividenden', 'andere']) { await p.fill('#einnahme_' + id, ''); await p.press('#einnahme_' + id, 'Tab'); } assert.equal(await summe(), '€3.500,00'); assert.equal((await gespeichert(p)).users[1].plan['2027-03'].einnahmen, undefined);
      ok('Eintragen: Summe, Kachel und Saldo stimmen, Standard wirkt weiter, falsche Eingaben und Escape, andere Monate unberührt');
    },
    // Funde 6 und 14 der Fehlersuche: 0 € Gehalt, Standard entfernen, Betrag mit "Fertig" übernommen
    async nullen() {
      const p = await oeffnen('/neu'); await monat(p, 2027, 2); await p.click('.kpi-click'); await p.fill('#monthlyIncome', '0'); await p.click('#incomeModal .btn-primary');
      assert.deepEqual([(await zeile(p)).ein, (await zeile(p)).hinweis, (await gespeichert(p)).users[1].plan['2027-03'].einnahmen], ['€0,00', 'abweichend in diesem Monat', { gehalt: 0 }]);
      assert.equal(await p.evaluate(() => szBasisFromMonth(2027, 2).income), 0);
      await monat(p, 2027, 3); await p.evaluate(() => { budgetCopyPending = { sourceMonth: 2, sourceYear: 2027, copyIncome: true }; performBudgetCopy(); }); assert.equal(await p.evaluate(() => monatsEinnahmen(2027, 3)), 0);
      await p.evaluate(() => jahrAnlegen(2028, 2027, true, false)); assert.equal(await p.evaluate(() => monatsEinnahmen(2028, 2)), 0);
      await monat(p, 2027, 2); await p.click('.kpi-click'); assert.equal(await p.inputValue('#monthlyIncome'), '0'); await p.fill('#monthlyIncome', ''); await p.press('#monthlyIncome', 'Tab'); assert.equal(await p.textContent('#einnahmenSumme'), '€3.350,00');
      const std = async v => { await p.fill('#standardGehaltInput', v); await p.press('#standardGehaltInput', 'Tab'); return [await p.textContent('#einnahmenSumme'), await p.inputValue('#standardGehaltInput')]; };
      assert.deepEqual(await std(''), ['€3.200,00', '3200']);   // fällt auf 2026 zurück
      assert.deepEqual(await std('0'), ['€0,00', '']); assert.equal(await p.evaluate(() => getStandardInfo(2028).value), 0); assert.deepEqual(await std('-3'), ['€0,00', '']); assert.deepEqual(await std('3350'), ['€3.350,00', '3350']);
      ok('0 € Gehalt, Standard leeren und abschalten, Betrag zählt auch mit "Fertig"');
    },
    async kopieren() {
      const p = await oeffnen('/neu'); await p.evaluate(() => { setMonatsEinnahme(2027, 10, 12, 'zinsen'); setMonatsEinnahme(2027, 11, 7, 'dividenden'); setMonatsEinnahme(2026, 1, 9, 'andere'); saveAllData(); });
      // Monat kopieren mit Gehalt: nur Gehalt kommt mit, eigene Dividenden bleiben
      await monat(p, 2027, 11); await p.evaluate(() => { budgetCopyPending = { sourceMonth: 10, sourceYear: 2027, copyIncome: true }; performBudgetCopy(); });
      assert.deepEqual((await gespeichert(p)).users[1].plan['2027-12'].einnahmen, { dividenden: 7, gehalt: 4100 });
      // Schnellrechner nimmt die Summe
      assert.deepEqual(await p.evaluate(() => [szBasisFromMonth(2027, 10).income, szBasisFromMonth(2027, 11).income, szBasisFromMonth(2027, 0).income]), [4112, 4107, 3350]);
      // Neues Jahr: nur abweichendes Gehalt
      await p.click('#tab0 .jahr-neu-knopf'); assert.equal(await p.textContent('#jahrEinkommenText'), 'Auch abweichendes Gehalt: November, Dezember'); assert.match(await p.textContent('#jahrInfoReihen'), /Gehalt 3\.350,00 € im Monat\.$/);
      await p.check('#jahrMitEinkommen'); await p.click('#jahrAnlegenKnopf'); let d = await gespeichert(p); assert.deepEqual([10, 11].map(m => d.users[1].plan[`2028-${m + 1}`].einnahmen), [{ gehalt: 4100 }, { gehalt: 4100 }]);
      assert.equal(await p.evaluate(() => monatsEinnahmen(2028, 0)), 3350);
      // Jahr nur mit Dividenden gilt als eigenes Jahr und nennt sie vor dem Entfernen
      await p.evaluate(() => { setMonatsEinnahme(2029, 4, 15, 'dividenden'); saveAllData(); }); assert.ok((await p.evaluate(() => jahreListe())).includes(2029)); assert.match(await p.evaluate(() => jahrInhaltText(2029)), /1 Einnahme/);
      await p.evaluate(() => jahrEntfernen(2029)); d = await gespeichert(p); assert.equal(d.users[1].plan['2029-05'], undefined);
      // Monat leeren lässt die Einnahmen stehen (seit v5.2.0.2)
      await monat(p, 2027, 11); await p.evaluate(() => { showDeleteWarning(); confirmDeleteMonth(); }); assert.deepEqual((await gespeichert(p)).users[1].plan['2027-12'], { posten: {}, einnahmen: { dividenden: 7, gehalt: 4100 } });
      ok('Monat kopieren, neues Jahr, Jahr entfernen, Monat leeren und Schnellrechner');
    },
    async abgleich() {
      cloud.data = jsonb({ app: 'x', appVersion: '5.1.5', dataFormat: 3, data: await (await oeffnen('/alt')).evaluate(() => allData) });
      const geraet = async ort => { const p = await oeffnen(ort, { token: 'x.' + Buffer.from('{"sub":"test-konto"}').toString('base64') + '.x' }); await p.evaluate(() => cloudDownloadStart()); await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]); await p.waitForTimeout(700); await p.evaluate(() => switchToUser('1')); return p; };
      const altes = await geraet('/alt'), mac = await geraet('/alt'), iphone = await geraet('/alt'), vorher = cloud.geschrieben;
      // Beide Geräte aktualisieren: nichts wird hochgeladen, kein Konflikt
      for (const p of [mac, iphone]) { await p.goto(basis + '/neu'); await p.waitForTimeout(700); await p.evaluate(() => switchToUser('1')); await p.evaluate(() => cloudAutoUploadRun()); await p.waitForTimeout(300); assert.notEqual(await p.evaluate(() => cloudState), 'conflict'); }
      assert.deepEqual([cloud.geschrieben, cloud.data.dataFormat], [vorher, 3]);
      await mac.evaluate(async () => { setMonatsEinnahme(2027, 2, 11.8, 'zinsen'); saveAllData(); flushPendingSave(); await cloudAutoUploadRun(); });
      assert.deepEqual([cloud.geschrieben, cloud.data.dataFormat, cloud.data.data.users[1].plan['2027-03'].einnahmen], [vorher + 1, 4, { zinsen: 11.8 }]);
      await iphone.reload(); await iphone.waitForTimeout(900); assert.equal(await iphone.evaluate(() => (allData.users[1].plan['2027-03'].einnahmen || {}).zinsen), 11.8); assert.notEqual(await iphone.evaluate(() => cloudState), 'conflict');
      // Ein Gerät mit 5.1.5 hält an, statt die Zinsen zu überschreiben, und holt sie nach dem Update
      await altes.reload(); await altes.waitForTimeout(700); await altes.evaluate(async () => { switchToUser('1'); await cloudAutoUploadRun(); }); assert.equal(await altes.evaluate(() => cloudState), 'outdated'); assert.equal(cloud.geschrieben, vorher + 1);
      await altes.goto(basis + '/neu'); await altes.waitForTimeout(900); assert.equal(await altes.evaluate(() => allData.users[1].plan['2027-03'].einnahmen.zinsen), 11.8);
      ok('Abgleich: Update allein lädt nichts hoch und erzeugt keinen Konflikt, 5.1.5 pausiert mit "Update nötig" und holt die Zinsen nach dem Update');
    },
    async datei() {
      const [a, b] = await Promise.all([oeffnen('/alt'), oeffnen('/neu')]); await b.evaluate(() => { setMonatsEinnahme(2027, 2, 5, 'zinsen'); saveAllData(); });
      const export_ = async p => { const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => exportDataJSON())]); return JSON.parse(fs.readFileSync(await d.path(), 'utf8')); };
      const importieren = async (p, o) => { await p.setInputFiles('#importDataFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) }); await p.waitForSelector('#cloudConfirmModal.active'); return p.textContent('#cloudConfirmModal'); };
      const von5 = await export_(b), von515 = await export_(a); assert.equal(von5.dataFormat, 4);
      assert.match(await importieren(a, von5), /Update nötig/); assert.match(await importieren(b, von515), /Daten importieren/); await b.click('#cloudConfirmOk'); await b.waitForTimeout(700);
      assert.deepEqual(await b.evaluate(() => { currentUser = '1'; return [monatsEinnahme(2027, 2, 'zinsen'), monatsEinnahmen(2027, 2), monatsEinnahmen(2027, 10)]; }), [0, 3350, 4100]);
      ok('Datei: 5.2.0 liest Exporte der 5.1.5, 5.1.5 lehnt Dateien der 5.2.0 ab');
    },
    // Neuer Benutzer ohne Standard, und die Form für eigene Kategorien (späterer Schritt) wird schon gelesen
    async sonst() {
      const p = await oeffnen('/neu'); await p.evaluate(() => { createNewUser('Neu'); currentYear = 2027; currentMonth = 0; switchToUser(currentUser); }); await p.waitForTimeout(150); assert.deepEqual([(await zeile(p)).ein, (await zeile(p)).hinweis], ['€0,00', 'Standard festlegen']);
      await p.click('.kpi-click'); assert.equal(await p.textContent('#gehaltHinweis'), 'Noch kein Standard festgelegt.'); await p.fill('#einnahme_dividenden', '40'); await p.click('#incomeModal .btn-primary'); assert.equal((await zeile(p)).ein, '€40,00');
      await p.evaluate(() => { allData.users[currentUser].einnahmen = [{ id: 'gehalt', name: 'Lohn', posten: [{ id: 'gehalt', name: 'Lohn' }] }, { id: 'x', name: '<b>Miete</b>', posten: [{ id: 'e1', name: 'Garage "1"' }] }]; openIncomeModal(); });
      assert.deepEqual(await p.$$eval('#einnahmenListe .ein-zeile .posten-name', l => l.map(e => e.textContent)), ['Lohn', 'Garage "1"', 'Dividenden']); assert.equal(await p.locator('#einnahmenListe b').count(), 0);   // seit 5.2.2: ein Betrag ohne Posten bleibt sichtbar
      ok('Neuer Benutzer ohne Standard, Namen werden sicher angezeigt');
    },
    async aussehen() {
      await Promise.all([[320, 'light'], [390, 'light'], [390, 'dark'], [1280, 'light']].map(async ([w, farbe]) => {
        const p = await oeffnen('/neu', { w, farbe }); await monat(p, 2027, 10); await p.evaluate(() => { setMonatsEinnahme(2027, 10, 1234.56, 'dividenden'); setMonatsEinnahme(2027, 10, 11.8, 'zinsen'); saveAllData(); updateSummary(); }); await p.waitForTimeout(200);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (bilder) await p.screenshot({ path: path.join(bilder, `${w}-${farbe}-seite.png`) });
        await p.click('.kpi-click'); await p.waitForTimeout(300); assert.ok(await p.evaluate(() => { const m = document.querySelector('#incomeModal .modal-content'); return m.scrollWidth <= m.clientWidth && [...m.querySelectorAll('input')].every(i => i.getBoundingClientRect().height >= 40); })); if (bilder) await p.screenshot({ path: path.join(bilder, `${w}-${farbe}.png`) });
      }));
      ok('Fenster passt bei 320, 390 und 1280 Pixel, hell und dunkel');
    }
  };
  const nur = process.env.NUR ? process.env.NUR.split(',') : Object.keys(teile);
  try {
    const erg = await Promise.allSettled(nur.map(k => teile[k]())); erg.forEach((e, i) => { if (e.status === 'rejected') console.error('FEHLER in ' + nur[i] + ':', String(e.reason.stack).slice(0, 900)); });
    assert.ok(erg.every(e => e.status === 'fulfilled')); assert.deepEqual(fehler, []); ok('Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
