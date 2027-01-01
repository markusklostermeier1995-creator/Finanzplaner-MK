// Misst Start, Anmelden, Monatswechsel, Ändern und Speichern. Vergleicht beliebige Fassungen der App:
//   node tests/leistung.js <chart.min.js> <fassung1.html> [fassung2.html ...]     (Umgebung: LAEUFE=7 BREMSE=4 NUR_START=1)
// Chart.js 3.9.1 kommt aus einer Datei (npm pack chart.js@3.9.1), damit das Netz nicht mitmisst. Alle Daten sind erfunden.
// Die Zeiten sind Rechenzeit im Haupt-Thread von Chromium mit gebremstem Prozessor: brauchbar zum Vergleichen, nicht als Zeiten eines iPhones.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [chartDatei, ...fassungen] = process.argv.slice(2);
const LAEUFE = Number(process.env.LAEUFE || 7), BREMSE = Number(process.env.BREMSE || 4);
const chart = fs.readFileSync(chartDatei, 'utf8'), sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

// Erfundener Haushalt im Datenaufbau 2
function haushalt(kats, posten, fix, spar, jahre, benutzer) {
  const users = {};
  for (let b = 1; b <= benutzer; b++) {
    const u = { id: String(b), name: 'Test ' + b, avatar: 'T', kategorienInitialized: true, kategorien: [], plan: {}, einnahmen: [{ id: 'gehalt', name: 'Gehalt' }], einnahmenStandard: {}, fixkosten: {}, sparkonten: {}, szenarien: [] };
    for (let k = 0; k < kats; k++) u.kategorien.push({ id: 'k' + k, name: 'Kategorie ' + k, tag: k % 4 === 3 ? 'sparen' : 'ausgaben', posten: Array.from({ length: posten }, (_, i) => ({ id: `k${k}-${i}`, name: `Posten ${k}.${i}` })) });
    const eintrag = (art, n, y) => Array.from({ length: n }, (_, i) => ({ id: art + i, katId: 'k' + i % kats, name: art + ' ' + i, type: i % 3 ? 'monatsausgabe' : 'jahresausgabe', betrag: 10 + i * 3.5, scope: 'from', von: 2024 }));
    for (let y = 2024; y < 2024 + jahre; y++) {
      u.einnahmenStandard[y] = { gehalt: 3000 }; u.fixkosten[y] = eintrag('Fix', fix, y); u.sparkonten[y] = eintrag('Spar', spar, y);
      for (let m = 1; m <= 12; m++) { const p = {}; u.kategorien.forEach((k, a) => k.posten.forEach((x, i) => { p[x.id] = 20 + a + i * 1.5 + m; })); u.plan[y + '-' + String(m).padStart(2, '0')] = { posten: p }; }
    }
    users[b] = u;
  }
  return { format: 2, users };
}
const GROESSEN = { normal: haushalt(8, 4, 12, 5, 4, 1), gross: haushalt(20, 8, 60, 20, 10, 2) };
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

(async () => {
  let html = '';
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/app/sw.js')) { r.setHeader('content-type', 'text/javascript'); return r.end(sw); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html);
  }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/app/';
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] }), ergebnis = {};
  for (const [groesse, daten] of Object.entries(GROESSEN)) {
    console.log(`\n${groesse}: ${(JSON.stringify(daten).length / 1024).toFixed(0)} KB Daten, Prozessor ${BREMSE}x gebremst, Median aus ${LAEUFE} Läufen, Millisekunden Rechenzeit`);
    const werte = fassungen.map(() => ({}));
    for (let lauf = -1; lauf < LAEUFE; lauf++) for (let f = 0; f < fassungen.length; f++) {   // abwechselnd, Lauf -1 zum Aufwärmen
      html = fs.readFileSync(fassungen[f], 'utf8');
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
      await ctx.route(u => !u.href.startsWith(url), r => r.request().url().includes('Chart.js') ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: chart }) : r.abort());
      await ctx.addInitScript(d => { if (!localStorage.getItem('gehaltsplaner_daten')) {
        localStorage.setItem('gehaltsplaner_daten', d);
        // Angemeldetes, abgeglichenes Gerät: dann rechnet die App beim Speichern auch die Prüfsumme
        localStorage.setItem('gp_cloud_session', JSON.stringify({ access_token: 'x.' + btoa('{"sub":"t"}') + '.x', refresh_token: 'x', expires_at: 4e9, email: 't@example.com' }));
        localStorage.setItem('gp_cloud_meta', JSON.stringify({ user_id: 't', updated_at: 'x', localHash: 'x', rehash: false }));
      }
      // Zeitpunkt, zu dem die Anmelde-Knöpfe da sind (direkt nach dem Startcode der App)
      new MutationObserver((l, o) => { if (document.querySelector('#welcomeUserButtons button')) { performance.mark('bedienbar'); o.disconnect(); } }).observe(document, { childList: true, subtree: true });
      }, JSON.stringify(daten));
      const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
      p.on('pageerror', e => console.log('FEHLER', e.message));
      await p.goto(url);
      await p.waitForFunction(() => /^✓/.test(document.getElementById('appOfflineStatus').textContent) && window.Chart);
      await p.waitForTimeout(300);
      await cdp.send('Performance.enable'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: BREMSE });
      const zaehler = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      const w = {};
      const messen = async (name, tun, warten) => { const a = await zaehler(); await tun(); await p.waitForTimeout(warten); w[name] = ((await zaehler()).TaskDuration - a.TaskDuration) * 1000; };
      // Start aus dem Gerätespeicher
      await p.reload(); await p.waitForTimeout(1800);
      Object.assign(w, await p.evaluate(() => ({ 'Start bis Bild': performance.getEntriesByName('first-contentful-paint')[0].startTime, 'Start bis bedienbar': performance.getEntriesByName('bedienbar')[0].startTime })));
      w['Start gesamt'] = (await zaehler()).TaskDuration * 1000;
      if (process.env.NUR_START) { if (lauf >= 0) for (const k in w) (werte[f][k] = werte[f][k] || []).push(w[k]); await ctx.close(); continue; }
      const klick = f => p.evaluate(f => { const t = performance.now(); eval(f); document.body.offsetHeight; return performance.now() - t; }, f);   // Zeit, in der die App nach dem Tippen steht
      w['Anmelden: Klick'] = await klick(`switchToUser('1')`);
      await p.waitForTimeout(1500);
      await messen('Benutzer neu anmelden gesamt', () => p.evaluate(() => { goSection('users'); switchToUser('1'); }), 1500);
      await messen('Monat wechseln gesamt', () => p.evaluate(() => stepMonth(1)), 1300);
      w['Tab Fixkosten: Klick'] = await klick('switchTab(1)'); await p.waitForTimeout(1300);
      await p.evaluate(() => switchTab(0)); await p.waitForTimeout(200); w['Tab Fixkosten: erneut'] = await klick('switchTab(1)'); await p.waitForTimeout(1300);
      w['Tab Sparkonten: Klick'] = await klick('switchTab(2)'); await p.waitForTimeout(1300);
      await p.evaluate(() => switchTab(0)); await p.waitForTimeout(300);
      await messen('Betrag ändern gesamt', () => p.evaluate(() => { const e = document.getElementById('posten_k0-0'); e.value = 77; e.dispatchEvent(new Event('change', { bubbles: true })); }), 900);
      w['davon Schreiben'] = await p.evaluate(() => { const z = []; for (let i = 0; i < 9; i++) { allData.users[1].plan['2024-01'].posten['k0-1'] = i + 1; const t = performance.now(); writeAllDataNow(); z.push(performance.now() - t); } return z.sort((a, b) => a - b)[4]; });
      if (lauf >= 0) for (const k in w) (werte[f][k] = werte[f][k] || []).push(w[k]);
      await ctx.close();
    }
    ergebnis[groesse] = werte;
    console.log('Messpunkt'.padEnd(32) + fassungen.map(f => path.basename(f).slice(-20).padStart(22)).join(''));
    for (const k in werte[0]) console.log(k.padEnd(32) + werte.map(w => median(w[k]).toFixed(1).padStart(22)).join(''));
  }
  await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
