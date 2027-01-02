// Browser-Test für v5.0.0: Umstellung auf feste IDs, Abgleich zwischen alten und neuen Geräten, Import. Start: node tests/v5_0_0.js [Bilderordner]
// Nachgebauter Server und nachgebaute Cloud, die alte Version ist die echte 4.30.0 aus Git. Zahlenvergleich: v5_0_0_vergleich.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { testBetrag, testSetzen, inSeite } = require('./hilfen');
const root = path.join(__dirname, '..');
const neu = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const alt = execFileSync('git', ['show', 'c7e514d:index.html'], { cwd: root, maxBuffer: 1e8 }).toString();
const daten = JSON.parse(fs.readFileSync(path.join(__dirname, 'testdaten.json'), 'utf8')).data;
const V = /<title>Gehaltsplaner Pro v([0-9.]+) /.exec(neu)[1];
const ALT = 'haushaltsbuch_multiuser', NEU = 'gehaltsplaner_daten';
const shots = process.argv[2], ok = t => console.log('ok  ' + t), kopie = v => JSON.parse(JSON.stringify(v));
const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;
const token = 'x.' + Buffer.from('{"sub":"test-konto"}').toString('base64') + '.x';
// Zusätzlich: gelöschte Kategorie mit Restbetrag, Serie, Einnahme-Abweichung
const u1 = daten.users[1];
u1.data[2026].Mai.Weg = { Alt: 33, Null: 0 }; u1.data[2026].Mai.monthlyIncome = 3333;
u1.fixkosten[2026].push({ type: 'jahresausgabe', category: 'Leben', name: 'Verein', betrag: 120, sid: 'sabc', scope: 'from', von: 2026, bis: '' });

(async () => {
  const browser = await chromium.launch(require('./hilfen').ohneInternet), errs = [];
  let n = 0, schreiben = 0;
  const stempel = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++n)).toISOString();
  const cloud = { data: jsonb({ app: 'x', appVersion: '4.30.0', dataFormat: 1, data: kopie(daten) }), updated_at: stempel() };
  const fehlerErwartet = new Set();
  async function geraet(name, { html = alt, angemeldet = true, lokal } = {}) {
    const g = { html };
    const srv = http.createServer((q, r) => {
      if (q.url.includes('sw.js')) { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
      r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.endsWith('/leer') ? '<html></html>' : g.html);
    }).listen(0);
    const url = 'http://localhost:' + srv.address().port + '/app/';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await inSeite(ctx);
    await ctx.route(u => !u.href.startsWith(url), async r => {
      const q = r.request(), u = new URL(q.url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (!u.hostname.endsWith('supabase.co')) return r.abort();
      const json = b => r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(b) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
      if (!u.pathname.includes('app_data')) return json({});
      if (q.method() !== 'GET') {
        schreiben++;
        if (u.searchParams.get('updated_at') !== 'eq.' + cloud.updated_at) return json([]);
        cloud.data = jsonb(q.postDataJSON().data); cloud.updated_at = stempel(); return json([cloud]);
      }
      const z = { updated_at: cloud.updated_at };
      if (/select=data/.test(u.search)) z.data = cloud.data; else z.dataFormat = cloud.data.dataFormat ?? null;
      return json([z]);
    });
    const p = g.p = await ctx.newPage();
    p.on('pageerror', e => { if (!fehlerErwartet.has(name)) errs.push(name + ': ' + e.message); });
    p.on('dialog', d => { if (!/Import erfolgreich/.test(d.message())) errs.push(name + ' Dialog: ' + d.message()); d.accept(); });
    await p.goto(url + 'leer');
    if (lokal !== undefined) await p.evaluate(([k, t]) => localStorage.setItem(k, t), [ALT, lokal]);
    if (angemeldet) await p.evaluate(t => localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: 9999999999, email: 'test@example.com' })), token);
    await p.goto(url);
    if (angemeldet) { await p.evaluate(() => cloudDownloadStart()); await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]); await p.waitForTimeout(700); }
    g.betrag = () => p.evaluate(() => testBetrag(allData.users[1]));
    g.aendern = async v => { await p.evaluate(v => { testSetzen(allData.users[1], v); saveAllData(); }, v); await p.waitForTimeout(600); };
    g.sichern = () => p.evaluate(() => cloudAutoUploadRun());
    g.zurueck = () => p.evaluate(() => { cloudLastRemoteCheck = 0; window.dispatchEvent(new Event('focus')); });
    g.state = s => p.waitForFunction(s => cloudState === s && !cloudCheckRunning, s, { timeout: 8000 });
    g.lies = k => p.evaluate(k => localStorage.getItem(k), k);
    g.installieren = async () => {
      g.html = neu; await p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent));
      await p.evaluate(() => checkForAppUpdate(false)); await p.waitForFunction(() => !!appUpdateRemoteVersion);
      await p.click('#appUpdateBannerBtn'); await Promise.all([p.waitForNavigation(), p.click('#cloudConfirmOk')]);
      assert.match(await p.title(), new RegExp('v' + V.replace(/\./g, '\\.') + ' '));
    };
    g.ende = async () => { await ctx.close(); srv.closeAllConnections(); srv.close(); };
    return g;
  }
  try {
    const [mac, iphone, ipad] = await Promise.all(['Mac', 'iPhone', 'iPad'].map(x => geraet(x)));

    // 1. Update der echten 4.30.0 über "Installieren"
    const vorher = await mac.lies(ALT);
    await mac.installieren();
    assert.equal(await mac.p.evaluate(v => document.body.innerText.includes('v4.30.0'), V), false, 'alte Versionsnummer noch sichtbar');
    const d = JSON.parse(await mac.lies(NEU)), u = d.users[1];
    assert.equal(await mac.lies(ALT), vorher);
    assert.deepEqual([d.format, u.data, u.monthlyStandard, u.plan['2026-01'].posten], [2, undefined, undefined, { 'k1-0': 80, 'k2-0': 400, 'k2-1': 120, 'k3-0': 100 }]);
    assert.deepEqual([u.plan['2026-05'].einnahmen, u.einnahmenStandard[2026], u.altbestand], [{ gehalt: 3333 }, { gehalt: 3000 }, { '2026-05': { Weg: { Alt: 33 } } }]);
    assert.deepEqual(u.fixkosten[2026].map(f => [f.id, f.katId, f.name, f.category]), [['fix-2026-1', 'k1', 'Miete', undefined], ['sabc', 'k2', 'Verein', undefined]]);
    await mac.p.locator('text=Daten umgestellt: 24 Monate verglichen, alle Zahlen gleich').waitFor();
    if (shots) await mac.p.screenshot({ path: shots + '/umstellung.png' });
    await mac.p.evaluate(() => { switchToUser('1'); goSection('settings'); });
    assert.match(await mac.p.textContent('#umstellungStatus'), /^✓ Neuer Datenaufbau seit .*: 24 Monate verglichen, alle Zahlen gleich\.$/);
    if (shots) { await mac.p.locator('#umstellungStatus').scrollIntoViewIfNeeded(); await mac.p.waitForTimeout(2500); await mac.p.screenshot({ path: shots + '/einstellungen.png' }); }
    ok('Update von 4.30.0: umgestellt, geprüft, alter Stand unverändert');

    // 2. Die Umstellung allein ist keine Änderung: nichts wird hochgeladen, 4.30.0 arbeitet weiter, 5.0.0 versteht dessen Stand
    await mac.zurueck(); await mac.state('idle'); await mac.sichern();
    assert.deepEqual([schreiben, await mac.p.evaluate(() => cloudDirty)], [0, false]);
    await iphone.aendern(201); await iphone.sichern(); assert.equal(cloud.data.dataFormat, 1);
    await mac.zurueck(); await mac.p.waitForFunction(() => testBetrag(allData.users[1]) === 201 && allData.format === 2 && !cloudCheckRunning);
    await mac.p.waitForTimeout(700);
    ok('Ohne Änderung kein Hochladen; Stand von 4.30.0 wird geladen und umgestellt');

    // 3. 5.0.0 sichert: 4.30.0 wird gesperrt. iPad ohne eigene Änderung, iPhone mit
    await mac.aendern(202); await mac.sichern();
    assert.deepEqual([cloud.data.dataFormat, cloud.data.data.format, testBetrag(cloud.data.data.users[1])], [4, 2, 202]);
    await iphone.zurueck(); await iphone.state('outdated'); await ipad.zurueck(); await ipad.state('outdated');
    await iphone.aendern(203); const w = schreiben; await iphone.sichern(); assert.equal(schreiben, w);
    if (shots) await iphone.p.screenshot({ path: shots + '/alt-gesperrt.png' });
    await ipad.installieren(); await ipad.p.waitForFunction(() => testBetrag(allData.users[1]) === 202 && !cloudCheckRunning); await ipad.state('idle');
    await iphone.installieren(); await iphone.state('conflict');
    assert.deepEqual([await iphone.betrag(), testBetrag(cloud.data.data.users[1]), schreiben], [203, 202, w]);
    ok('Pflicht-Update: Gerät ohne Änderung lädt von selbst, Gerät mit Änderung wird gefragt');

    // 4. Beide Geräte haben denselben ungesicherten Stand und stellen getrennt um: gleiche IDs, kein falscher Konflikt
    const stand = kopie(daten); testSetzen(stand.users[1], 300);
    const a = await geraet('A', { html: neu, angemeldet: false, lokal: JSON.stringify(stand) }), b = await geraet('B', { html: neu, angemeldet: false, lokal: JSON.stringify(jsonb(stand)) });
    const kanon = g => g.p.evaluate(k => cloudCanonical(JSON.parse(localStorage.getItem(k))), NEU);
    assert.equal(await kanon(a), await kanon(b));
    ok('Umstellung ergibt auf jedem Gerät dieselben IDs');

    // 5. Umbenennen: Beträge, Fixkosten und Szenario bleiben dran; zwei gleichnamige Kategorien bleiben getrennt
    await a.p.evaluate(() => { switchToUser('1'); document.getElementById('yearSelect4a').value = 2026; switchYear(); });
    await a.p.waitForTimeout(50);
    const kpi = () => a.p.evaluate(() => { renderInputs(); buildInputCache(); updateSummary(); const s = szList()[0], t = szTotals(s.income, s.lines); return ['income', 'spent', 'remaining', 'saldo'].map(i => document.getElementById(i).textContent).concat(t.aus, t.spar, serieKatName(s.lines[0])); });
    const k0 = await kpi();
    await a.p.evaluate(() => ['k1', 'k2', 'k3'].forEach(id => { openKategorieModal(id); document.getElementById('kategorieModalName').value = 'Gleich'; saveKategorieFromModal(); }));
    const k1 = await kpi(); assert.deepEqual(k1.slice(0, 6), k0.slice(0, 6));
    await a.p.evaluate(() => { const i = document.getElementById('posten_k3-0'); i.value = 150; onBudgetInputChange(); flushPendingSave(); });
    await a.p.reload();
    assert.deepEqual(await a.p.evaluate(() => allData.users[1].plan['2026-01'].posten), { 'k1-0': 80, 'k2-0': 400, 'k2-1': 300, 'k3-0': 150 });
    ok('Umbenennen ändert nur den Namen, auch bei drei gleichnamigen Kategorien');

    // 6. Kategorie löschen: ihre Beträge und Einträge sind weg, die Szenario-Zeile bleibt mit Namen stehen
    await a.p.evaluate(() => { switchToUser('1'); openKategorieDeleteModal('k1'); confirmDeleteKategorie(); });
    assert.deepEqual(await a.p.evaluate(() => { const u = allData.users[1]; return [u.plan['2026-01'].posten['k1-0'], u.fixkosten[2026].length, u.szenarien[0].lines[0].kat, u.szenarien[0].lines[0].katId]; }), [undefined, 1, 'Gleich', undefined]);
    ok('Kategorie löschen räumt auf');

    // 7. Datei: alte und neue Exporte gehen, 4.30.0 lehnt neue ab
    const datei = (g, o) => g.p.evaluate(t => { const dt = new DataTransfer(); dt.items.add(new File([t], 'x.json')); const i = document.createElement('input'); i.type = 'file'; i.files = dt.files; importDataJSON(i); }, JSON.stringify(o));
    for (const o of [{ app: 'x', appVersion: '4.30.0', dataFormat: 1, data: daten }, daten]) {
      await datei(b, o); await Promise.all([b.p.waitForNavigation(), b.p.click('#cloudConfirmOk')]);
      assert.deepEqual([await b.betrag(), JSON.parse(await b.lies(NEU)).format], [120, 2]);
    }
    await b.p.evaluate(() => { testSetzen(allData.users[1], 121); saveAllData(); });
    const [dl] = await Promise.all([b.p.waitForEvent('download'), b.p.evaluate(() => exportDataJSON())]);
    const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.deepEqual([exp.dataFormat, exp.data.format], [4, 2]);
    await b.p.evaluate(() => { testSetzen(allData.users[1], 1); saveAllData(); });
    await datei(b, exp); await Promise.all([b.p.waitForNavigation(), b.p.click('#cloudConfirmOk')]); assert.equal(await b.betrag(), 121);
    await datei(b, { format: 5, users: { 1: {} } }); await b.p.locator('#cloudConfirmTitle:text("Update nötig")').waitFor(); await b.p.evaluate(() => closeCloudConfirm());
    const c = await geraet('C', { angemeldet: false, lokal: JSON.stringify(daten) });
    await datei(c, exp); await c.p.locator('#cloudConfirmTitle:text("Update nötig")').waitFor();
    ok('Export/Import: alte und neue Dateien gehen, 4.30.0 lehnt neue ab');

    // 8. Ein noch offenes Fenster mit der alten App speichert nach der Umstellung: Hinweis, neuer Stand bleibt
    await b.p.evaluate(([k, t]) => localStorage.setItem(k, t), [ALT, JSON.stringify(daten)]); await b.p.reload();
    await b.p.locator('text=Ein noch offenes Fenster mit der alten App-Version').waitFor(); assert.equal(await b.betrag(), 121);
    await b.p.reload(); await b.p.waitForTimeout(3000); assert.equal(await b.p.locator('text=Ein noch offenes Fenster').count(), 0);
    ok('Altes offenes Fenster: einmaliger Hinweis, nichts überschrieben');

    // 9. Erster Start ohne Daten; neuer Benutzer
    const leer = await geraet('Leer', { html: neu, angemeldet: false });
    await leer.p.evaluate(() => { openNewUserModal(); document.getElementById('newUserName').value = 'Neu'; createUser(); document.getElementById('standardGehaltInput').value = 2500; saveStandardGehaltInline(); document.getElementById('monthlyIncome').value = 2700; einnahmeGeaendert(document.getElementById('monthlyIncome')); });
    assert.equal(await leer.p.evaluate(() => document.getElementById('income').textContent), '€2.700,00');
    await leer.p.evaluate(() => resetToStandardIncome());
    assert.equal(await leer.p.evaluate(() => document.getElementById('income').textContent), '€2.500,00');
    ok('Start ohne Daten, neuer Benutzer mit Einkommen');

    // 10. Unlesbare Daten oder voller Speicher: nichts überschreiben, Ausweg anbieten
    for (const [name, lokal, sperre] of [['Kaputt', '{kaputt'], ['Voll', JSON.stringify(daten), true]]) {
      fehlerErwartet.add(name);
      const k = await geraet(name, { html: '<html></html>', angemeldet: false, lokal });
      if (sperre) await k.p.addInitScript(key => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (x, y) { if (x === key) throw new Error('Speicher voll'); return o.call(this, x, y); }; }, NEU);
      k.html = neu; await k.p.reload();
      assert.ok(await k.p.locator('text=Deine Daten konnten nicht geöffnet werden').isVisible());
      if (shots) await k.p.screenshot({ path: shots + '/fehler.png' });
      await k.p.waitForTimeout(700); assert.deepEqual([await k.lies(ALT), await k.lies(NEU)], [lokal, null]);
      await Promise.all([k.p.waitForNavigation(), k.p.click('#ladeNeu')]); await k.ende();
    }
    ok('Fehler beim Öffnen: Daten bleiben, Seite bietet Neuladen an');

    assert.deepEqual(errs, []); ok('Keine Fehler, keine Browser-Dialoge');
  } finally { await browser.close(); process.exitCode ||= 0; }
  process.exit(0);
})().catch(e => { console.error(String(e.stack || e).slice(0, 3000)); process.exit(1); });
