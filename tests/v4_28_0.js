// Browser-Test für v4.28.0: Cloud-Daten automatisch laden. Start: node tests/v4_28_0.js
// Zwei Geräte (Mac, iPhone) teilen sich eine nachgebaute Cloud. Die echte Cloud wird nie angesprochen.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const daten = JSON.parse(fs.readFileSync(path.join(__dirname, 'testdaten.json'), 'utf8')).data;
const KEY = 'haushaltsbuch_multiuser', AUTO = 'haushaltsbuch_multiuser_before_auto_load', MANUELL = 'haushaltsbuch_multiuser_before_cloud_load';
const shots = process.argv[2];
// Wie die Datenbank (jsonb): Feldreihenfolge geht verloren
const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;
const token = 'x.' + Buffer.from('{"sub":"test-konto"}').toString('base64') + '.x';
const ok = t => console.log('ok  ' + t);
const warte = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/';
  const browser = await chromium.launch();
  let n = 0, antwortVerlieren = false, offline = false, beimLaden = null;
  const stempel = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++n)).toISOString();
  const cloud = { data: jsonb({ data: daten }), updated_at: stempel() };
  const errs = [];
  async function geraet(name) {
    const ctx = await browser.newContext({ viewport: name === 'iPhone' ? { width: 390, height: 844 } : { width: 1200, height: 800 } });
    await ctx.route('**/*', async r => {
      const q = r.request(), u = q.url();
      if (u.startsWith(url)) return r.continue();
      if (!u.includes('supabase.co') || offline) return r.abort();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (!u.includes('/rest/v1/app_data')) return json(200, {});
      if (q.method() === 'PATCH') {
        if (new URL(u).searchParams.get('updated_at') !== 'eq.' + cloud.updated_at) return json(200, []);
        cloud.data = jsonb(q.postDataJSON().data); cloud.updated_at = stempel();
        return antwortVerlieren ? r.abort() : json(200, [cloud]);
      }
      if (u.includes('select=data') && beimLaden) { const f = beimLaden; beimLaden = null; await f(); }
      return json(200, [cloud]);
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    p.on('dialog', d => { errs.push(name + ' Dialog: ' + d.message()); d.accept(); });
    await p.goto(url);
    await p.evaluate(t => localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: 9999999999, email: 'test@example.com' })), token);
    // Erster Abgleich bleibt bewusst von Hand
    await p.evaluate(() => cloudDownloadStart());
    await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
    await p.waitForTimeout(900);
    await p.evaluate(() => switchToUser('1'));
    return p;
  }
  const betrag = p => p.evaluate(() => allData.users[1].data[2026].Januar.Leben.Freizeit);
  const aendern = (p, v) => p.evaluate(v => { allData.users[1].data[2026].Januar.Leben.Freizeit = v; saveAllData(); }, v);
  const sichern = async p => { await p.waitForTimeout(600); await p.evaluate(() => cloudAutoUploadRun()); };
  const zurueck = p => p.evaluate(() => { cloudLastRemoteCheck = 0; window.dispatchEvent(new Event('focus')); });
  const state = p => p.evaluate(() => cloudState);
  const kommt = (p, v) => p.waitForFunction(v => typeof allData !== 'undefined' && allData.users[1].data[2026].Januar.Leben.Freizeit === v && !!currentUser, v, { timeout: 8000 });
  try {
    const mac = await geraet('Mac'), iphone = await geraet('iPhone');

    // 1. Zurückkehren: lädt ohne Rückfrage, gleiche Stelle, Sicherheitskopie
    await mac.evaluate(() => { document.getElementById('yearSelect4a').value = 2027; switchYear(); document.getElementById('monthSelect4a').value = 4; switchMonth(); switchTab(1); });
    await aendern(iphone, 111); await sichern(iphone);
    await zurueck(mac); await kommt(mac, 111);
    assert.deepEqual(await mac.evaluate(() => [currentUser, currentYear, currentMonth, lastActiveTab, document.getElementById('monthSelect4a').value]), ['1', 2027, 4, 1, '4']);
    assert.equal(await mac.evaluate(k => JSON.parse(localStorage.getItem(k)).users[1].data[2026].Januar.Leben.Freizeit, AUTO), 120);
    await mac.waitForTimeout(400);
    if (shots) await mac.screenshot({ path: shots + '/geladen.png' });
    ok('Zurückkehren lädt automatisch, Stelle bleibt, Sicherheitskopie da');

    // 2. Danach Ruhe: kein erneutes Hochladen, keine Schleife; Gegenrichtung beim Öffnen
    let vorher = cloud.updated_at, navs = 0;
    mac.on('framenavigated', () => navs++);
    await mac.waitForTimeout(1000);
    await mac.evaluate(() => cloudAutoUploadRun()); await zurueck(mac); await mac.waitForTimeout(500);
    assert.deepEqual([cloud.updated_at, navs, await state(mac), await mac.evaluate(() => cloudDirty)], [vorher, 0, 'idle', false]);
    await aendern(mac, 222); await sichern(mac);
    await iphone.reload();
    await iphone.waitForFunction(() => allData.users[1].data[2026].Januar.Leben.Freizeit === 222 && !cloudCheckRunning);
    ok('Öffnen lädt automatisch, keine Schleife');
    await iphone.waitForTimeout(700); await iphone.evaluate(() => switchToUser('1'));

    // 3. Fremdes Jahr nur angesehen: kein Konflikt
    await aendern(iphone, 223); await iphone.waitForTimeout(600);
    await iphone.evaluate(() => { document.getElementById('yearSelect4a').value = 2030; switchYear(); });
    await iphone.evaluate(() => cloudAutoUploadRun());
    await zurueck(mac); await kommt(mac, 223);
    await aendern(mac, 224); await sichern(mac);
    await zurueck(iphone); await kommt(iphone, 224);
    ok('Nur angesehene Jahre lösen keinen Konflikt aus');

    // 4. Eingabe oder Fenster offen: wartet, lädt danach
    await mac.waitForTimeout(600);
    await mac.evaluate(() => openIncomeModal());
    await aendern(iphone, 333); await sichern(iphone);
    await zurueck(mac); await mac.waitForTimeout(3000);
    assert.deepEqual([await betrag(mac), await state(mac)], [224, 'remote']);
    await mac.evaluate(() => closeIncomeModal()); await kommt(mac, 333);
    ok('Offenes Fenster: App wartet und lädt danach');

    // 5. Echter Konflikt: nichts wird überschrieben
    await mac.waitForTimeout(600);
    await aendern(iphone, 444); await sichern(iphone);
    await aendern(mac, 555); await zurueck(mac);
    await mac.waitForFunction(() => cloudState === 'conflict');
    assert.deepEqual([await betrag(mac), cloud.data.data.users[1].data[2026].Januar.Leben.Freizeit], [555, 444]);
    assert.ok(await mac.locator('#cloudSyncBanner').isVisible());
    if (shots) await mac.screenshot({ path: shots + '/konflikt.png' });
    // auch nach einem Neustart
    await mac.reload(); await mac.waitForFunction(() => cloudState === 'conflict');
    assert.equal(await betrag(mac), 555);
    ok('Konflikt: Rückfrage, beide Stände bleiben, auch nach Neustart');
    // von Hand aus der Cloud laden löst ihn; die Kopie bleibt auch nach späterem Automatik-Laden erhalten
    await mac.evaluate(() => cloudDownloadStart());
    await Promise.all([mac.waitForNavigation(), mac.click('#cloudConfirmOk')]);
    await mac.waitForTimeout(800); await mac.evaluate(() => switchToUser('1'));
    await aendern(iphone, 445); await sichern(iphone); await zurueck(mac); await kommt(mac, 445);
    assert.equal(await mac.evaluate(k => JSON.parse(localStorage.getItem(k)).users[1].data[2026].Januar.Leben.Freizeit, MANUELL), 555);
    ok('Kopie vom bewussten Laden wird nicht überschrieben');

    // 6. Änderung genau während des Ladens
    await mac.waitForTimeout(600);
    await aendern(iphone, 446); await sichern(iphone);
    beimLaden = () => aendern(mac, 556);
    await zurueck(mac); await mac.waitForFunction(() => cloudState === 'conflict');
    assert.equal(await betrag(mac), 556);
    ok('Änderung während des Ladens geht nicht verloren');
    await mac.evaluate(() => cloudUploadStart()); await mac.click('#cloudConfirmOk');
    await mac.waitForFunction(() => cloudState === 'idle' && !cloudDirty);
    await zurueck(iphone); await kommt(iphone, 556);

    // 7. Upload angekommen, Antwort verloren: kein falscher Konflikt
    await iphone.waitForTimeout(600);
    antwortVerlieren = true; await aendern(iphone, 666); await sichern(iphone); antwortVerlieren = false;
    assert.equal(await state(iphone), 'error');
    await zurueck(iphone); await iphone.waitForFunction(() => cloudState === 'idle' && !cloudDirty);
    ok('Verlorene Antwort: kein falscher Konflikt');

    // 8. Offline geändert: wird nach dem Zurückkehren von selbst gesichert
    await iphone.waitForTimeout(100);
    offline = true; await aendern(iphone, 777); await sichern(iphone); offline = false;
    await zurueck(iphone);
    for (let i = 0; i < 26 && cloud.data.data.users[1].data[2026].Januar.Leben.Freizeit !== 777; i++) await warte(500);
    assert.equal(cloud.data.data.users[1].data[2026].Januar.Leben.Freizeit, 777);
    ok('Abgebrochenes Sichern wird nachgeholt');

    // 9. Leere Cloud, Schalter aus, keine Sicherheitskopie möglich: nur Hinweis
    await zurueck(mac); await kommt(mac, 777); await mac.waitForTimeout(600);
    const gut = cloud.data;
    cloud.data = { data: { users: {} } }; cloud.updated_at = stempel();
    await zurueck(mac); await mac.waitForFunction(() => cloudState === 'remote');
    cloud.data = gut; cloud.updated_at = stempel();
    await mac.evaluate(() => cloudSetAuto(false)); await zurueck(mac); await mac.waitForTimeout(500);
    assert.equal(await state(mac), 'remote');
    await mac.evaluate(k => { cloudSetAuto(true); const o = Storage.prototype.setItem; Storage.prototype.setItem = function (a, b) { if (a === k) throw new Error('voll'); return o.call(this, a, b); }; }, AUTO);
    const l = await mac.evaluate(k => localStorage.getItem(k), KEY);
    await zurueck(mac); await mac.waitForTimeout(500);
    assert.deepEqual([await state(mac), await mac.evaluate(k => localStorage.getItem(k), KEY)], ['remote', l]);
    ok('Leere Cloud, Schalter aus, Kopie unmöglich: nichts wird ersetzt');

    assert.deepEqual(errs, []);
    ok('keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
