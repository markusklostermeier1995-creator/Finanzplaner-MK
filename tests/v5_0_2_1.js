// Browser-Test für v5.0.2.1: Diagramme, Legenden und Großansicht passen nach jedem Löschen zur Liste. Start: node tests/v5_0_2_1.js [andere Fassung.html]
// Mit CHART=<chart.min.js 3.9.1> läuft die echte Bibliothek und es wird geprüft, dass geleerte Diagramme auch wirklich kein Bild mehr zeigen.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { stand } = require('./testseite');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8'), ok = t => console.log('ok  ' + t);
const chart = process.env.CHART ? fs.readFileSync(process.env.CHART, 'utf8') : 'window.Chart = class { constructor(c, o) { this.data = o.data; } destroy() {} };';
(async () => {
  const srv = http.createServer((q, r) => { const sw = q.url.includes('sw.js'); r.setHeader('content-type', sw ? 'text/javascript' : 'text/html; charset=utf-8'); r.end(sw ? '' : html); }).listen(0);
  const url = 'http://localhost:' + srv.address().port + '/', browser = await chromium.launch(require('./hilfen').ohneInternet), fehler = [];
  try {
    const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    p.on('pageerror', e => fehler.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) fehler.push(m.text()); });
    await p.route(u => !u.href.startsWith(url), r => r.request().url().includes('Chart.js') ? r.fulfill({ contentType: 'text/javascript', body: chart }) : r.abort());
    for (const [art, tab, loeschen, alle, gross] of [['fixkosten', 1, 'deleteFixkosten', 'executeDeleteAllFixkosten', 'toggleFixkostenChartSize'], ['sparkonten', 2, 'deleteSparkonten', 'executeDeleteAllSparkonten', 'toggleSparkontenChartSize']]) {
      const neu = async () => {
        await p.goto(url); await p.evaluate(d => { clearTimeout(saveTimeout); savePending = false; localStorage.clear(); localStorage.setItem('haushaltsbuch_multiuser', d); }, JSON.stringify(stand));
        await p.reload(); await p.waitForFunction(() => window.Chart);
        await p.evaluate(([art, tab]) => {
          switchToUser('1');
          allData.users[1][art][2024] = [['a', 'jahresausgabe', 120], ['b', 'monatsausgabe', 30], ['c', 'monatsausgabe', 40]].map(([n, type, betrag]) => ({ id: 'x' + n, katId: 'k1', name: 'Eintrag ' + n, type, betrag }));
          switchTab(tab);
        }, [art, tab]);
        await p.waitForTimeout(50);
      };
      // Was zu sehen sein muss, direkt aus der Liste gerechnet
      const pruefen = async (wo, grossOffen) => {
        await p.waitForTimeout(process.env.CHART ? 1300 : 50);
        const r = await p.evaluate(([art, grossOffen]) => {
          const liste = serienActive(art), soll = { Jahres: [], Monats: [], Gesamt: [] }, ist = {}, leer = {}, text = {};
          liste.forEach(i => { const j = i.type === 'jahresausgabe'; soll[j ? 'Jahres' : 'Monats'].push([i.name, i.betrag]); soll.Gesamt.push([i.name, j ? i.betrag / 12 : i.betrag]); });
          for (const g of grossOffen ? ['', 'Fullscreen'] : ['']) for (const t in soll) {
            const c = document.getElementById(art + 'Chart' + t + g), d = c.chart && c.chart.data;
            ist[t + g] = d ? d.labels.map((l, i) => [l, d.datasets[0].data[i]]) : [];
            leer[t + g] = !c.width || !c.height || !c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(x => x);
            text[t + g] = document.getElementById(art + 'ChartLegend' + t + g).innerText;
          }
          return { soll, ist, leer, text, namen: liste.map(i => i.name) };
        }, [art, !!grossOffen]);
        for (const k in r.ist) {
          assert.deepEqual(r.ist[k], r.soll[k.replace('Fullscreen', '')], `${art}, ${wo}: Diagramm ${k}`);
          if (process.env.CHART) assert.equal(r.leer[k], !r.ist[k].length, `${art}, ${wo}: Bild ${k}`);
          ['Eintrag a', 'Eintrag b', 'Eintrag c'].filter(n => !r.namen.includes(n)).forEach(n => assert.ok(!r.text[k].includes(n), `${art}, ${wo}: Legende ${k} zeigt ${n}`));
        }
      };
      await neu(); await pruefen('Anfang');
      await p.evaluate(f => window[f](1), loeschen); await pruefen('einen gelöscht');
      await p.evaluate(f => window[f](), gross); await pruefen('Großansicht nach dem Löschen', true); await p.evaluate(f => window[f](), gross);
      await p.evaluate(f => window[f](0), loeschen); await pruefen('letzte Jahresausgabe gelöscht');
      await p.evaluate(f => window[f](0), loeschen); await pruefen('letzten Eintrag gelöscht');
      await p.evaluate(f => window[f](), gross); await pruefen('Großansicht ohne Einträge', true); await p.evaluate(f => window[f](), gross);
      await neu(); await p.evaluate(f => window[f](), gross); await p.evaluate(f => window[f](), gross);
      await p.evaluate(f => window[f](2024, 'year'), alle); await pruefen('alle gelöscht', true);
      await p.evaluate(([art, t]) => { allData.users[1][art][2024] = [{ id: 'xa', katId: 'k1', name: 'Eintrag a', type: 'monatsausgabe', betrag: 9 }]; switchTab(0); switchTab(t); }, [art, tab]); await pruefen('danach neu angelegt');
      ok(art + ': Diagramme, Legenden und Großansicht stimmen nach jedem Löschen');
    }
    assert.deepEqual(fehler, []); ok('Keine Fehler');
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
