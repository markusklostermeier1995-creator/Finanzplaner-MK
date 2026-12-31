// Browser-Test für v4.30.0: Schutz vor zu alten Versionen. Start: node tests/v4_30_0.js [Bilderordner]
// Nachgebauter Server und nachgebaute Cloud. "Neue App" = dieselbe Seite mit höherer Versionsnummer und DATA_FORMAT 2.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const daten = JSON.parse(fs.readFileSync(path.join(__dirname, 'testdaten.json'), 'utf8')).data;
const V = /<title>Gehaltsplaner Pro v([0-9.]+) /.exec(html)[1], NEU = V + '.9';
const neu = html.replace(`<title>Gehaltsplaner Pro v${V} `, `<title>Gehaltsplaner Pro v${NEU} `).replace('const DATA_FORMAT = 1;', 'const DATA_FORMAT = 2;');
assert.ok(neu.includes('const DATA_FORMAT = 2;'));
// Echte 4.29.0 aus Git (Veröffentlichung, PR #3)
const alt = execFileSync('git', ['show', 'ec80de7:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const shots = process.argv[2], ok = t => console.log('ok  ' + t);
const token = 'x.' + Buffer.from('{"sub":"test-konto"}').toString('base64') + '.x';
const kopie = v => JSON.parse(JSON.stringify(v));

(async () => {
  let served = alt, offline = false, n = 0, schreiben = 0, beimPruefen = null;
  const stempel = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++n)).toISOString();
  const cloud = { data: { app: 'x', appVersion: '4.29.0', data: kopie(daten) }, updated_at: stempel() };
  const srv = http.createServer((q, r) => {
    if (offline) return q.socket.destroy();
    if (q.url.includes('sw.js')) { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(served);
  }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/app/';
  const browser = await chromium.launch(), errs = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ctx.route(u => !u.href.startsWith(url), async r => {
      const q = r.request(), u = new URL(q.url());
      if (offline || !u.hostname.endsWith('supabase.co')) return r.abort();
      const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = b => r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(b) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
      if (!u.pathname.includes('app_data')) return json({});
      if (q.method() !== 'GET') {
        schreiben++;
        if (u.searchParams.get('updated_at') !== 'eq.' + cloud.updated_at) return json([]);
        cloud.data = q.postDataJSON().data; cloud.updated_at = stempel(); return json([cloud]);
      }
      // wie PostgREST: nur die angeforderten Felder
      const zeile = {};
      for (const f of u.searchParams.get('select').split(',')) {
        if (f === 'dataFormat:data->dataFormat') zeile.dataFormat = cloud.data.dataFormat ?? null;
        else { assert.ok(['data', 'updated_at', 'user_id'].includes(f), f); zeile[f] = kopie(cloud[f] ?? 'test-konto'); }
      }
      if (!zeile.data && beimPruefen) { beimPruefen(); beimPruefen = null; }
      return json([zeile]);
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { errs.push('Dialog: ' + d.message()); d.accept(); });
    const version = async () => /v([0-9.]+) /.exec(await p.title())[1];
    const betrag = () => p.evaluate(() => allData.users[1].data[2026].Januar.Leben.Freizeit);
    const gespeichert = () => p.evaluate(() => JSON.parse(localStorage.getItem('haushaltsbuch_multiuser')).users[1].data[2026].Januar.Leben.Freizeit);
    const aendern = async v => { await p.evaluate(v => { allData.users[1].data[2026].Januar.Leben.Freizeit = v; saveAllData(); }, v); await p.waitForTimeout(600); };
    const zurueck = () => p.evaluate(() => { cloudLastRemoteCheck = 0; window.dispatchEvent(new Event('focus')); });
    const state = s => p.waitForFunction(s => cloudState === s, s);
    const meta = () => p.evaluate(() => localStorage.getItem('gp_cloud_meta'));
    const cloudBetrag = () => cloud.data.data.users[1].data[2026].Januar.Leben.Freizeit;
    const fremd = (format, v) => { cloud.data = { app: 'x', appVersion: '5.0', dataFormat: format, data: kopie(daten) }; cloud.data.data.users[1].data[2026].Januar.Leben.Freizeit = v; cloud.updated_at = stempel(); };
    const installieren = async () => { await p.click('#appUpdateBannerBtn'); await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]); };

    // 1. Echtes Update 4.29.0 -> neue Version über "Installieren"
    await p.goto(url);
    await p.evaluate(t => localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: 9999999999, email: 'test@example.com' })), token);
    await p.evaluate(() => cloudDownloadStart());
    await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
    await p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent));
    await aendern(201); await p.evaluate(() => cloudAutoUploadRun()); assert.equal(cloudBetrag(), 201);
    await aendern(202);   // beim Update noch nicht gesichert
    served = html; await p.evaluate(() => checkForAppUpdate(false));
    await p.locator('text=Neue Version v' + V + ' verfügbar').waitFor();
    if (shots) await p.screenshot({ path: shots + '/normal.png' });
    await installieren(); assert.deepEqual([await version(), await betrag()], [V, 202]);
    await p.waitForTimeout(800); await p.evaluate(() => { cloudDirty = true; return cloudAutoUploadRun(); });
    assert.deepEqual([cloudBetrag(), cloud.data.dataFormat], [202, 1]);
    ok('4.29.0 -> ' + V + ' über "Installieren", ungesicherte Änderung kommt danach an, Datenversion steht in der Cloud');

    // 2. Cloud ohne Angabe (von 4.29.0 gesichert) lädt weiter automatisch
    fremd(undefined, 203); delete cloud.data.dataFormat; await zurueck();
    await p.waitForFunction(() => allData.users[1].data[2026].Januar.Leben.Freizeit === 203 && !cloudCheckRunning);
    await p.waitForTimeout(800);
    ok('Gemischter Betrieb mit 4.29.0 geht');

    // 3. Cloud zu neu, auch mitten in der Prüfung: nichts lesen, nichts schreiben
    served = html; await aendern(204);
    let w = schreiben, m = await meta();
    beimPruefen = null; fremd(2, 900);
    await p.evaluate(() => cloudAutoUploadRun()); await state('outdated');
    await aendern(205); await zurueck(); await p.waitForTimeout(500);
    await p.evaluate(() => cloudAutoUploadRun());
    for (const f of ['cloudUploadStart', 'cloudDownloadStart']) {
      await p.evaluate(f => { openCloudModal(); return window[f](); }, f);
      assert.equal(await p.locator('#cloudConfirmModal.active').count(), 0);
      assert.match(await p.textContent('#cloudSyncResult'), /^Es wurde nichts/);
      if (shots) await p.screenshot({ path: shots + '/konto.png' });
      await p.evaluate(() => closeCloudModal());
    }
    assert.deepEqual([schreiben, cloudBetrag(), await gespeichert(), await meta()], [w, 900, 205, m]);
    assert.ok(await p.locator('text=Update nötig: Die Daten').first().isVisible());
    assert.ok(!(await p.locator('#appUpdateBannerClose').isVisible()) && !(await p.locator('#cloudSyncBanner').isVisible()));
    if (shots) { await p.screenshot({ path: shots + '/pflicht.png' }); await p.emulateMedia({ colorScheme: 'dark' }); await p.screenshot({ path: shots + '/pflicht-dunkel.png' }); await p.emulateMedia({ colorScheme: 'light' }); }
    ok('Cloud zu neu: weder geladen noch gesichert, eigene Änderungen bleiben');

    // 4. Update noch nicht abrufbar: verständliche Meldung
    await p.click('#appUpdateBannerBtn'); await p.locator('text=Das Update ist noch nicht abrufbar').waitFor();
    ok('Update noch nicht da: Meldung statt stiller Knopf');

    // 5. Datei-Export trägt die Datenversion, zu neue Datei wird abgelehnt, alte geht
    const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => exportDataJSON())]);
    const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.deepEqual([exp.dataFormat, exp.data.users[1].data[2026].Januar.Leben.Freizeit], [1, 205]);
    const importieren = o => p.evaluate(t => { const d = new DataTransfer(); d.items.add(new File([t], 'x.json')); const i = document.createElement('input'); i.type = 'file'; i.files = d.files; importDataJSON(i); }, JSON.stringify(o));
    await importieren({ app: 'x', appVersion: '5.0', dataFormat: 2, data: { anders: 1 } });
    await p.locator('#cloudConfirmTitle:text("Update nötig")').waitFor();
    if (shots) await p.screenshot({ path: shots + '/import.png' });
    await p.evaluate(() => closeCloudConfirm()); assert.equal(await gespeichert(), 205);
    for (const o of [exp, { app: 'x', appVersion: '4.20', data: daten }, daten]) {
      await importieren(o); await p.locator('#cloudConfirmTitle:text("Daten importieren?")').waitFor(); await p.evaluate(() => closeCloudConfirm());
    }
    ok('Export/Import: Datenversion dabei, zu neue Datei abgelehnt, alte Dateien gehen');

    // 6. Ohne Internet weiterarbeiten, neu starten, wieder online: weiter gesperrt, dann Pflicht-Update installieren
    w = schreiben; offline = true; await p.reload(); await aendern(206); await p.evaluate(() => cloudAutoUploadRun());
    offline = false; await p.reload(); await state('outdated'); assert.equal(await betrag(), 206);
    served = neu; await p.evaluate(() => checkForAppUpdate(false)); await p.waitForFunction(v => appUpdateRemoteVersion === v, NEU);
    await installieren(); assert.equal(await version(), NEU);
    await state('conflict');   // eigene und fremde Änderung: die neue App fragt, nichts wird still überschrieben
    assert.deepEqual([schreiben, cloudBetrag(), await betrag(), await gespeichert()], [w, 900, 206, 206]);
    assert.ok(await p.locator('#appUpdateBannerClose').isHidden() && await p.locator('#appUpdateBanner').isHidden());
    ok('Offline geändert + Pflicht-Update: Änderung bleibt, neue Version erkennt sie');

    // 7. Während des Hochladens wird die Cloud zu neu: Schreiben greift ins Leere
    await p.evaluate(() => cloudUploadStart()); await p.click('#cloudConfirmOk'); await state('idle');
    await aendern(207); beimPruefen = () => fremd(3, 901);
    await p.evaluate(() => cloudAutoUploadRun()); assert.equal(cloudBetrag(), 901);
    await zurueck(); await state('outdated');
    // Abmelden räumt den Hinweis weg
    await p.evaluate(() => cloudSignOutClick()); assert.ok(await p.locator('#appUpdateBanner').isHidden());
    ok('Wechsel mitten im Sichern überschreibt nichts, Abmelden beendet die Sperre');

    assert.deepEqual(errs, []); ok('Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.closeAllConnections(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
