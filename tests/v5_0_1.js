// Browser-Test für v5.0.1: Buchungen einzeln speichern, zwischen Geräten zusammenführen, Export/Import. Start: node tests/v5_0_1.js [Bilderordner]
// Nachgebauter Server und nachgebaute Cloud, die alte Version ist die echte 5.0.0 aus Git. Siehe auch v5_0_1_zufall.js und v5_0_1_datenbank.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { testBetrag, testSetzen, inSeite } = require('./hilfen');
const { speicher } = require('./buchungen_cloud');
const root = path.join(__dirname, '..');
const neu = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const alt = execFileSync('git', ['show', '840ac1e:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const daten = JSON.parse(fs.readFileSync(path.join(__dirname, 'testdaten.json'), 'utf8')).data;
const shots = process.argv[2], ok = t => console.log('ok  ' + t), kopie = v => JSON.parse(JSON.stringify(v));
const token = k => 'x.' + Buffer.from(JSON.stringify({ sub: k })).toString('base64') + '.x';
const essen = { profil: '1', datum: '2027-01-02', betrag: 12.5, art: 'ausgabe', ziel: { art: 'posten', id: 'k2-0' } };

(async () => {
  const browser = await chromium.launch(require('./hilfen').ohneInternet), errs = [];
  let n = 0;
  const stempel = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++n)).toISOString();
  const tabelle = speicher(), paket = {}; tabelle.fehlt = true;
  const liegt = (k = 'konto-a') => [...tabelle.zeilen.values()].filter(z => z.user_id === k && !z.geloescht).map(z => z.daten.betrag).sort((a, b) => a - b);
  async function geraet(name, { html = neu, konto = 'konto-a' } = {}) {
    const g = { html, offline: false };
    const srv = http.createServer((q, r) => {
      if (q.url.includes('sw.js')) { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
      r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(g.html);
    }).listen(0);
    const url = 'http://localhost:' + srv.address().port + '/app/';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await inSeite(ctx);
    await ctx.route(u => !u.href.startsWith(url), async r => {
      const q = r.request(), u = new URL(q.url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (g.offline || !u.hostname.endsWith('supabase.co')) return r.abort();
      const json = (b, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: h, body: JSON.stringify(b) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
      const k = JSON.parse(Buffer.from((q.headers().authorization || '').split('.')[1] || 'e30=', 'base64')).sub;
      if (u.pathname.endsWith('/buchungen')) { const a = tabelle.anfrage(q.method(), u.searchParams, q.postDataJSON(), k); return json(a.data, a.status); }
      if (!u.pathname.includes('app_data')) return json({});
      const cloud = paket[k];
      if (q.method() === 'POST') { paket[k] = { data: q.postDataJSON().data, updated_at: stempel() }; return json([paket[k]]); }
      if (q.method() !== 'GET') {
        if (u.searchParams.get('updated_at') !== 'eq.' + cloud.updated_at) return json([]);
        cloud.data = q.postDataJSON().data; cloud.updated_at = stempel(); return json([cloud]);
      }
      if (!cloud) return json([]);
      const z = { updated_at: cloud.updated_at };
      if (/select=data/.test(u.search)) z.data = cloud.data; else z.dataFormat = cloud.data.dataFormat ?? null;
      return json([z]);
    });
    const p = g.p = await ctx.newPage();
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    p.on('dialog', d => { g.dialog = d.message(); if (!/Import (erfolgreich|abgebrochen: Die Datei enthält eine ungültige Buchung)/.test(g.dialog)) errs.push(name + ' Dialog: ' + g.dialog); d.accept(); });
    await p.goto(url);
    g.ja = async () => { await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]); await p.waitForTimeout(700); };
    g.anmelden = async k => { await p.evaluate(t => localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: 9999999999, email: 'test@example.com' })), token(k)); };
    g.laden = async () => { await p.evaluate(() => cloudDownloadStart()); await g.ja(); };
    g.hochladen = async () => { await p.evaluate(() => cloudUploadStart()); await p.click('#cloudConfirmOk'); await p.waitForFunction(() => /^✓ Gesichert/.test(document.getElementById('cloudSyncResult').textContent) && !buchungenLaeuft); };
    g.anlegen = b => p.evaluate(b => buchungAnlegen(b), Object.assign({}, essen, b));
    g.aendern = (id, f) => p.evaluate(([id, f]) => buchungAendern(id, f), [id, f]);
    g.loeschen = id => p.evaluate(id => buchungLoeschen(id), id);
    g.liste = () => p.evaluate(() => buchungenVon('1').map(b => b.betrag).sort((a, b) => a - b));
    g.abgleich = () => p.evaluate(async () => { await buchungenAbgleich(); return buchungenProblem; });
    g.zurueck = () => p.evaluate(() => { cloudLastRemoteCheck = 0; window.dispatchEvent(new Event('focus')); });
    g.plan = async v => { await p.evaluate(v => { testSetzen(allData.users[1], v); saveAllData(); }, v); await p.waitForTimeout(600); };
    g.datei = o => p.evaluate(t => { const d = new DataTransfer(); d.items.add(new File([t], 'x.json')); const i = document.createElement('input'); i.type = 'file'; i.files = d.files; importDataJSON(i); }, JSON.stringify(o));
    g.importieren = async o => { await g.datei(o); await p.locator('#cloudConfirmTitle:text("Daten importieren?")').waitFor(); g.frage = await p.textContent('#cloudConfirmBody'); if (shots) { await p.waitForTimeout(2500); await p.emulateMedia({ colorScheme: g.dunkel ? 'light' : 'dark' }); g.dunkel = !g.dunkel; await p.screenshot({ path: shots + '/import-' + (g.dunkel ? 'dunkel' : 'hell') + '.png' }); } await g.ja(); };
    g.export = async () => { const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => exportDataJSON())]); return JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); };
    g.verbindung = async () => { await p.evaluate(() => { openCloudModal(); return cloudCheckConnection(); }); if (shots) await p.waitForTimeout(500); if (shots) await p.screenshot({ path: shots + '/verbindung-' + !tabelle.fehlt + '.png' }); const t = await p.textContent('#cloudCheckResult'); await p.evaluate(() => closeCloudModal()); return t; };
    if (konto) await g.anmelden(konto);
    return g;
  }
  try {
    paket['konto-a'] = { data: { app: 'x', appVersion: '5.0.0', dataFormat: 1, data: kopie(daten) }, updated_at: stempel() };
    const [mac, iphone] = await Promise.all([geraet('Mac', { html: alt }), geraet('iPhone', { html: alt })]);
    await mac.laden(); await iphone.laden(); await mac.plan(130); await mac.p.evaluate(() => cloudAutoUploadRun()); assert.equal(paket['konto-a'].data.dataFormat, 2);
    await iphone.zurueck(); await iphone.p.waitForFunction(() => testBetrag(allData.users[1]) === 130 && !cloudCheckRunning); await iphone.p.waitForTimeout(700);

    // 1. Echtes Update 5.0.0 -> 5.0.1: Daten Zeichen für Zeichen gleich, Cloud unberührt; die Tabelle gibt es noch nicht
    const vorher = await mac.p.evaluate(() => localStorage.getItem('gehaltsplaner_daten')), stand = JSON.stringify(paket);
    mac.html = iphone.html = neu;
    const installieren = async g => { await g.p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent)); await g.p.evaluate(() => checkForAppUpdate(false)); await g.p.waitForFunction(() => !!appUpdateRemoteVersion); await g.p.click('#appUpdateBannerBtn'); await g.ja(); };
    await installieren(mac); const V = /<title>Gehaltsplaner Pro v([0-9.]+) /.exec(neu)[1]; assert.ok((await mac.p.title()).includes('v' + V + ' ')); assert.equal(await mac.p.evaluate(() => document.querySelector('.version').textContent), 'v' + V);
    assert.deepEqual([await mac.p.evaluate(() => localStorage.getItem('gehaltsplaner_daten')), JSON.stringify(paket)], [vorher, stand]);
    assert.equal(await mac.p.evaluate(() => cloudShortState()), '✓ Synchron.');
    assert.match(await mac.verbindung(), /^✓ Cloud erreichbar.* Die Tabelle für Buchungen fehlt noch\.$/);
    await mac.plan(131); await mac.p.evaluate(() => cloudAutoUploadRun());
    assert.deepEqual([testBetrag(paket['konto-a'].data.data.users[1]), paket['konto-a'].data.dataFormat, paket['konto-a'].data.data.format], [131, 5, 2]);
    await iphone.zurueck(); await iphone.p.waitForFunction(() => cloudState === 'outdated');
    await installieren(iphone); await iphone.p.waitForFunction(() => testBetrag(allData.users[1]) === 131 && !cloudCheckRunning && cloudState === 'idle');
    ok('Update von 5.0.0: Daten unverändert, Abgleich läuft auch ohne die neue Tabelle, 5.0.0 zeigt "Update nötig"');

    // 2. Ohne Tabelle bleibt eine Buchung auf dem Gerät, danach kommt sie von selbst an
    const b1 = await mac.anlegen({ betrag: 1 }); assert.match(await mac.abgleich(), /Tabelle "buchungen" fehlt/);
    assert.match(await mac.p.evaluate(() => cloudShortState()), /^⏳ 1 Buchungsänderung/);
    tabelle.fehlt = false; assert.match(await mac.verbindung(), /Die Tabelle für Buchungen ist bereit\.$/);
    await mac.zurueck(); await mac.p.waitForFunction(() => !buchungenWarten()); assert.deepEqual(liegt(), [1]);
    await iphone.zurueck(); await iphone.p.waitForFunction(() => buchungenVon('1').length === 1);
    ok('Tabelle fehlt: Buchung bleibt auf dem Gerät und wird nachgeholt');

    // 3. Offline auf beiden Geräten gebucht, auch nach Neustart; parallel ein Konflikt im Datenpaket
    mac.offline = iphone.offline = true;
    const b2 = await mac.anlegen({ betrag: 2 }), b3 = await iphone.anlegen({ betrag: 3 });
    await mac.aendern(b1, { betrag: 10 }); await iphone.aendern(b1, { notiz: 'Wocheneinkauf' });
    await mac.plan(140); await iphone.plan(150);
    await iphone.p.reload(); assert.deepEqual(await iphone.liste(), [1, 3]);
    mac.offline = iphone.offline = false;
    await mac.p.evaluate(() => cloudAutoUploadRun()); await mac.p.waitForFunction(() => !buchungenWarten() && cloudState === 'idle');
    await iphone.zurueck(); await iphone.p.waitForFunction(() => cloudState === 'conflict' && !buchungenWarten());
    await mac.abgleich();
    for (const g of [mac, iphone]) { assert.deepEqual(await g.liste(), [2, 3, 10]); assert.equal(await g.p.evaluate(id => buchungenAlle().find(b => b.id === id).notiz, b1), 'Wocheneinkauf'); }
    await iphone.laden(); await iphone.p.waitForFunction(() => cloudState === 'idle' && !buchungenLaeuft); assert.deepEqual(await iphone.liste(), [2, 3, 10]);
    ok('Offline auf zwei Geräten gebucht: alles bleibt erhalten, auch bei einem Konflikt der übrigen Daten');

    // 4. Löschen gegen Ändern: das Spätere gilt
    await mac.loeschen(b2); await iphone.p.waitForTimeout(5); await iphone.aendern(b2, { betrag: 20 });
    await iphone.loeschen(b3); await mac.p.waitForTimeout(5);
    for (const g of [mac, iphone, mac]) assert.equal(await g.abgleich(), '');
    assert.deepEqual([await mac.liste(), await iphone.liste(), liegt()], [[10, 20], [10, 20], [10, 20]]);
    ok('Löschen und Ändern gleichzeitig: die spätere Handlung gilt auf beiden Geräten');

    // 5. Automatisch: 3 Sekunden nach der Buchung in der Cloud; Automatik aus: nur auf Knopfdruck
    await mac.anlegen({ betrag: 5 }); await mac.p.waitForFunction(() => !buchungenWarten() && !buchungenLaeuft, null, { timeout: 8000 });   // ein laufender Abgleich nähme die nächste Buchung noch mit
    assert.deepEqual(liegt(), [5, 10, 20]);
    await mac.p.evaluate(() => cloudSetAuto(false)); await mac.anlegen({ betrag: 6 }); await mac.zurueck(); await mac.p.waitForTimeout(500); assert.deepEqual(liegt(), [5, 10, 20]);
    await mac.hochladen(); assert.deepEqual(liegt(), [5, 6, 10, 20]);
    await iphone.abgleich(); await iphone.anlegen({ betrag: 7 }); await iphone.abgleich();
    await mac.laden(); await mac.p.waitForFunction(() => buchungenVon('1').length === 5); await mac.p.evaluate(() => cloudSetAuto(true));
    ok('Automatik sichert von selbst, ohne Automatik nur beim bewussten Sichern und Laden');

    // 6. Export und Import: Datei ersetzt, auch eine inzwischen gelöschte Buchung kommt zurück; 5.0.0 lehnt die Datei ab
    const datei = await mac.export(); assert.deepEqual([datei.dataFormat, datei.data.format, datei.buchungen.length], [5, 2, 5]);
    await mac.loeschen(b1); await mac.abgleich(); await mac.anlegen({ betrag: 99 }); await mac.abgleich();
    await mac.importieren(datei); assert.match(mac.frage, /Buchungen: 5 auf diesem Gerät werden durch 5 aus der Datei ersetzt/);
    await mac.p.waitForFunction(() => !buchungenWarten()); await iphone.abgleich();
    for (const l of [await mac.liste(), await iphone.liste(), liegt()]) assert.deepEqual(l, [5, 6, 7, 10, 20]);
    const ohne = { app: 'x', appVersion: '5.0.0', dataFormat: 2, data: datei.data };
    await mac.importieren(ohne); assert.match(mac.frage, /Die Datei enthält keine Buchungen\. Deine 5 vorhandenen bleiben erhalten/); assert.equal((await mac.liste()).length, 5);
    await mac.datei({ ...datei, buchungen: [{ ...essen, id: 'b1', datum: '2027-02-31' }] }); await mac.p.waitForTimeout(300); assert.match(mac.dialog, /ungültige Buchung \(Datum\)/); assert.equal((await mac.liste()).length, 5);
    const fuenfNull = await geraet('5.0.0', { html: alt, konto: null }); await fuenfNull.datei(datei); await fuenfNull.p.locator('#cloudConfirmTitle:text("Update nötig")').waitFor();
    ok('Export/Import mit Buchungen, alte Dateien lassen Buchungen stehen, 5.0.0 lehnt neue Dateien ab');

    // 7. Gerät ohne Konto: Import, Benutzer löschen; danach keine Reste
    const solo = await geraet('Solo', { konto: null }); await solo.importieren(datei); assert.doesNotMatch(solo.frage, /^$/); assert.equal((await solo.liste()).length, 5);
    await solo.importieren(ohne); await solo.p.evaluate(async () => { switchToUser('1'); await new Promise(r => setTimeout(r, 300)); deleteCurrentUser(); }); assert.deepEqual(await solo.p.evaluate(() => buchungenLaden().liste), {});
    ok('Ohne Cloud-Konto: alles bleibt auf dem Gerät, Benutzer löschen räumt auf');

    // 8. Benutzer löschen mit Cloud: erst nach dem Sichern; nach "Aus Cloud laden" sind die Buchungen noch da
    await mac.p.waitForFunction(() => cloudState !== 'error'); await mac.hochladen(); await iphone.zurueck(); await iphone.p.waitForTimeout(1500);
    await iphone.p.evaluate(async () => { switchToUser('1'); await new Promise(r => setTimeout(r, 300)); deleteCurrentUser(); }); await iphone.abgleich(); assert.equal(liegt().length, 5); assert.equal((await iphone.p.evaluate(() => buchungenExport())).length, 0);
    await iphone.p.waitForTimeout(600); await iphone.laden(); await iphone.p.waitForFunction(() => !buchungenLaeuft && !buchungenWarten()); assert.equal((await iphone.liste()).length, 5); assert.equal(liegt().length, 5);
    await iphone.p.evaluate(async () => { allData.users[2] = JSON.parse(JSON.stringify(allData.users[1])); allData.users[2].id = '2'; saveAllData(); switchToUser('1'); await new Promise(r => setTimeout(r, 300)); deleteCurrentUser(); });
    await iphone.p.waitForTimeout(600); await iphone.p.evaluate(() => cloudAutoUploadRun()); await iphone.p.waitForFunction(() => !buchungenLaeuft && !buchungenWarten()); assert.equal(liegt().length, 0);
    ok('Benutzer löschen: Buchungen verschwinden erst, wenn der Benutzer auch in der Cloud weg ist');

    // 9. Anderes Konto auf demselben Gerät: Buchungen wandern nicht mit
    const fremd = kopie(daten); fremd.users = { 9: { ...fremd.users[1], id: '9' } };
    paket['konto-b'] = { data: { app: 'x', dataFormat: 1, data: fremd }, updated_at: stempel() };
    await mac.anlegen({ betrag: 77 }); await mac.p.evaluate(() => { cloudClearSession(); }); await mac.anmelden('konto-b'); await mac.p.reload(); await mac.p.waitForTimeout(500);
    assert.deepEqual(liegt('konto-b'), []); await mac.laden(); await mac.p.waitForFunction(() => buchungenLaden().konto === 'konto-b' && !buchungenLaeuft);
    assert.deepEqual([liegt('konto-b'), await mac.p.evaluate(() => buchungenAlle().length), await mac.p.evaluate(() => /"betrag":77/.test(localStorage.getItem('gehaltsplaner_buchungen_vorher')))], [[], 0, true]);
    ok('Kontowechsel: fremde Buchungen werden nicht hochgeladen, eine Kopie bleibt auf dem Gerät');

    // 10. Unlesbarer Buchungsspeicher, ungültige Eingaben, voller Speicher, zweites Fenster
    await mac.p.evaluate(() => localStorage.setItem('gehaltsplaner_buchungen', '{kaputt')); await mac.p.reload(); await mac.p.waitForTimeout(300);
    assert.equal(await mac.p.evaluate(() => localStorage.getItem('gehaltsplaner_buchungen_defekt')), '{kaputt');
    const wirft = (g, f) => g.p.evaluate(b => { try { buchungAnlegen(b); return ''; } catch (e) { return e.message; } }, Object.assign({}, essen, f));
    assert.deepEqual([await wirft(mac, { betrag: NaN }), await wirft(mac, { datum: '2027-13-01' }), await wirft(mac, { notiz: 'x'.repeat(3000) })], ['Buchung ungültig: Betrag', 'Buchung ungültig: Datum', 'Buchung ungültig: Text zu lang oder nicht lesbar']);
    await solo.anlegen({ betrag: 1 }); const zwei = await solo.p.context().newPage(); await zwei.goto(solo.p.url());
    await zwei.evaluate(b => buchungAnlegen(b), { ...essen, betrag: 2 }); await solo.anlegen({ betrag: 3 }); assert.deepEqual(await solo.liste(), [1, 2, 3]); await zwei.close();
    assert.match(await solo.p.evaluate(b => { const o = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('Speicher voll'); }; try { buchungAnlegen(b); } catch (e) { return e.message; } finally { Storage.prototype.setItem = o; } }, essen), /Speicher voll/);
    assert.deepEqual(await solo.liste(), [1, 2, 3]);
    ok('Kaputter oder voller Speicher, falsche Eingaben und zweites Fenster: nichts geht verloren');

    assert.deepEqual(errs, []); ok('Keine Fehler, keine unerwarteten Dialoge');
  } finally { await browser.close(); }
  process.exit(0);
})().catch(e => { console.error(String(e.stack || e).slice(0, 3000)); process.exit(1); });
