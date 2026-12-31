// Erzeugt tests/testdaten.json: frei erfundene Daten im Export-Format der App.
const fs = require('fs'), path = require('path');
const M = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const kat = (id, name, tag, posten) => ({ id, name, tag, posten: posten.map((n, i) => ({ id: id + '-' + i, name: n })) });
const user = {
  id: '1', name: 'Test Tina', avatar: 'T', kategorienInitialized: true,
  kategorien: [kat('k1', 'Wohnen', 'ausgaben', ['Strom']), kat('k2', 'Leben', 'ausgaben', ['Lebensmittel', 'Freizeit']), kat('k3', 'Rücklagen', 'sparen', ['Urlaub'])],
  monthlyStandard: {}, fixkosten: {}, sparkonten: {}, data: {},
  szenarien: [{ id: 's1', name: 'Test-Szenario', basis: null, income: 3000, lines: [{ id: 'l1', kat: 'Wohnen', name: 'Miete', betrag: 1000, quelle: 'posten' }] }]
};
[2026, 2027].forEach(y => {
  user.monthlyStandard[y] = 3000;
  user.fixkosten[y] = [{ type: 'monatlich', category: 'Wohnen', name: 'Miete', betrag: 900 }];
  user.sparkonten[y] = [{ type: 'monatlich', category: 'Rücklagen', name: 'ETF', betrag: 200 }];
  user.data[y] = {};
  M.forEach(m => { user.data[y][m] = { Wohnen: { Strom: 80 }, Leben: { Lebensmittel: 400, Freizeit: 120 }, 'Rücklagen': { Urlaub: 100 } }; });
});
fs.writeFileSync(path.join(__dirname, 'testdaten.json'), JSON.stringify({ app: 'Gehaltsplaner Pro', appVersion: '4.27.0', data: { users: { 1: user } } }, null, 2) + '\n');
