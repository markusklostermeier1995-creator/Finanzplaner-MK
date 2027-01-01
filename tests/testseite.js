// Baut die Testseite: dieselbe App mit erfundenen Daten im alten Aufbau 1, ohne Cloud, ohne Update-Prüfung, ohne Gerätespeicher.
// Start: node tests/testseite.js <Zieldatei>. Gehört NICHT auf dieselbe Adresse wie die App (gleicher localStorage), siehe DATENAUFBAU.md.
const fs = require('fs'), path = require('path');
let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const ersetze = (a, b) => { if (html.split(a).length !== 2) throw new Error('Nicht genau einmal gefunden: ' + a.slice(0, 80)); html = html.replace(a, () => b); };
const M = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const kat = (id, name, tag, ...posten) => ({ id, name, tag, posten: posten.map((n, i) => ({ id: id + '-' + i, name: n })) });
const u = {
  id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true, monthlyStandard: { 2024: 3000, 2025: 3100, 2026: 3200, 2027: 3350 }, fixkosten: {}, sparkonten: {}, data: {},
  kategorien: [kat('k1', 'Wohnen', 'ausgaben', 'Strom', 'Möbel'), kat('k2', 'Leben', 'ausgaben', 'Lebensmittel', 'Freizeit', 'Kleidung'), kat('k3', 'Auto', 'ausgaben', 'Tanken', 'Werkstatt'), kat('k4', 'Abos', 'ausgaben'), kat('k5', 'Rücklagen', 'sparen', 'Urlaub'), kat('k6', 'Depot', 'sparen', 'Einzelaktien')],
  szenarien: [{ id: 's1', name: 'Größere Wohnung', basis: null, income: 3200, lines: [{ id: 'l1', kat: 'Wohnen', name: 'Miete', betrag: 1250, quelle: 'neu' }, { id: 'l2', kat: 'Rücklagen', name: 'Urlaub', betrag: 100, quelle: 'neu' }] }]
};
[2024, 2025, 2026, 2027].forEach(y => {
  const serie = (sid, category, name, type, betrag) => ({ type, category, name, betrag, sid, scope: 'from', von: 2024, bis: '' });
  u.fixkosten[y] = [serie('sf1', 'Wohnen', 'Miete', 'monatsausgabe', 890), serie('sf2', 'Auto', 'Kfz-Versicherung', 'jahresausgabe', 540), serie('sf3', 'Abos', 'Musik', 'monatsausgabe', 10.99), { type: 'monatsausgabe', category: 'Abos', name: 'Fitnessstudio', betrag: 29.9, bis: y + '-06' }];
  u.sparkonten[y] = [serie('ss1', 'Depot', 'ETF-Sparplan', 'monatsausgabe', y < 2027 ? 200 : 250)];
  u.data[y] = {};
  M.forEach((m, i) => {
    u.data[y][m] = { Wohnen: { Strom: 78, Möbel: i === 2 ? 349.9 : 0 }, Leben: { Lebensmittel: 380 + i * 5, Freizeit: 120, Kleidung: i % 3 ? 0 : 85.5 }, Auto: { Tanken: 110, Werkstatt: i === 8 ? 420 : 0 }, 'Rücklagen': { Urlaub: 150 }, Depot: { Einzelaktien: i % 4 ? 0 : 100 } };
    if (i === 10) u.data[y][m].monthlyIncome = 4100;
  });
});
const stand = { users: { 1: u } };
module.exports = { stand };
if (require.main !== module) return;

ersetze('function cloudAvailable() {', 'function cloudAvailable() { return false;');
ersetze(/const CLOUD_URL = '[^']*';/.exec(html)[0], "const CLOUD_URL = 'https://testseite.invalid';");
ersetze(/const CLOUD_KEY = '[^']*';/.exec(html)[0], "const CLOUD_KEY = '';");
ersetze('function appCanStore() {', 'function appCanStore() { return false;');
ersetze('async function checkForAppUpdate(manual) {', "async function checkForAppUpdate(manual) { if (manual) setAppUpdateStatus('Auf der Testseite gibt es keine Updates.'); return;");
ersetze('</title>', '</title>\n<meta name="claude:search" content="Testseite einer deutschen Budgetplaner-App mit erfundenen Haushaltsdaten. Hier lassen sich Monate, Kategorien, Fixkosten und Sparkonten ausprobieren, ohne echte Daten zu berühren.">');
ersetze('initial-scale=1.0, viewport-fit=cover,', 'initial-scale=1.0,');
ersetze('<body>', `<body>
<div style="background: #7c2d12; color: #ffffff; font: 600 13px/1.4 sans-serif; padding: 8px 12px; display: flex; gap: 10px; align-items: center; justify-content: space-between;"><span>TESTSEITE mit erfundenen Daten. Ohne Cloud, Export und Updates.</span><button id="testReset" style="flex: none; min-height: 36px; padding: 0 12px; border: 1px solid #ffffff; border-radius: 6px; background: transparent; color: #ffffff; font: inherit;">Zurücksetzen</button></div>
<script>
(() => {
  const start = ${JSON.stringify(JSON.stringify(stand)).replace(/</g, '\\u003c')};
  // Ohne dauerhaften Speicher (z. B. gesperrte Cookies) läuft die Seite nur bis zum Schließen
  try { localStorage.setItem('gp_probe', '1'); localStorage.removeItem('gp_probe'); } catch (e) {
    const m = new Map(); Object.defineProperty(window, 'localStorage', { value: { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } });
  }
  const laden = () => localStorage.setItem('haushaltsbuch_multiuser', start);
  if (!localStorage.getItem('gehaltsplaner_daten') && !localStorage.getItem('haushaltsbuch_multiuser')) laden();
  window.alert = text => cloudToast(text, true);   // Browser-Meldungen sind auf dieser Adresse gesperrt
  document.getElementById('testReset').onclick = () => { clearTimeout(saveTimeout); savePending = false; ['gehaltsplaner_daten', 'gp_umstellung', 'gehaltsplaner_buchungen'].forEach(k => localStorage.removeItem(k)); laden(); location.reload(); };
})();
</script>`);
fs.writeFileSync(process.argv[2], html);
