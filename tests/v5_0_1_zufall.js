// Zufallstest für v5.0.1: drei Geräte buchen, ändern, löschen und gleichen ab, mit Funklöchern und verlorenen Antworten.
// Läuft ohne Browser mit dem echten Code aus index.html. Start: node tests/v5_0_1_zufall.js [Durchläufe] [Startwert] [postgres]
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const clouds = require('./buchungen_cloud');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const teil = (von, bis) => { const a = html.indexOf(von), b = html.indexOf(bis, a); assert.ok(a > 0 && b > a, von); return html.slice(a, b); };
const code = teil('function cloudCanonical(', '// Kein echter Konflikt') + teil('// ===== v5.0.1: BUCHUNGEN', 'async function cloudCheckConnection')
  .replace('const BUCHUNGEN_PAKET = 500', 'const BUCHUNGEN_PAKET = 3');
const ANZAHL = Number(process.argv[2] || 300), START = Number(process.argv[3] || 1), ECHT = process.argv[4] === 'postgres';
const KONTO = '00000000-0000-4000-8000-000000000001';
function zufall(seed) { let a = seed * 7919; return n => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; }
const tick = async n => { for (let i = 0; i <= n; i++) await new Promise(setImmediate); };

async function lauf(seed, cloud, schiefeUhren) {
  const z = zufall(seed); let uhr = 1e12, stoerung = true;
  const geraet = (name, versatz) => {
    const mem = new Map([['gehaltsplaner_daten', '{"users":{"1":{}}}']]);
    const w = {
      console: { warn() {} }, URLSearchParams, crypto: { getRandomValues: a => a.map(() => z(256)) }, localStorage: { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)) },
      Date: class extends Date { static now() { return ++uhr + versatz; } }, setTimeout: () => 0, clearTimeout() {},
      STORAGE_KEY: 'gehaltsplaner_daten', CLOUD_STAMP_SELECT: '/rest/v1/app_data', allData: { users: { 1: {} } },
      flushPendingSave() {}, cloudRenderSyncStatus() {}, cloudAvailable: () => true, cloudAutoEnabled: () => true, cloudLoadSession: () => ({ access_token: 'x' }),
      cloudLoadMeta: () => ({ updated_at: 's' }), cloudUserId: () => KONTO, cloudRefreshIfNeeded: () => tick(z(3)), cloudBlockIfTooNew: () => false, cloudHasLocalChanges: () => false, cloudSyncErr: r => 'Fehler ' + r.status,
      cloudApi: async (pfad, methode, inhalt) => {
        const weg = stoerung ? z(10) : 9;
        await tick(z(4)); if (weg === 0) return { ok: false, status: 0, network: true };   // kommt nie an
        const body = inhalt && JSON.parse(JSON.stringify(inhalt));
        const r = pfad.includes('app_data') ? { status: 200, data: [{ updated_at: 's' }] } : cloud.anfrage(methode, new URLSearchParams(pfad.split('?')[1]), body, KONTO);
        await tick(z(4)); if (weg === 1) return { ok: false, status: 0, network: true };   // angekommen, Antwort verloren
        return { ok: r.status < 300, status: r.status, data: JSON.parse(JSON.stringify(r.data)) };
      }
    };
    vm.createContext(w); vm.runInContext(code, w); w.name = name; return w;
  };
  const geraete = ['Mac', 'iPhone', 'iPad'].map((n, i) => geraet(n, schiefeUhren ? [0, 7200000, -3600000][i] : 0));
  const buch = new Map(), laufend = []; let wert = 0;   // Mitschrift: wer hat wann was getan
  for (let i = 0; i < 40; i++) {
    const g = geraete[z(3)], da = g.buchungenVon('1'), b = da[z(da.length || 1)], was = z(10);
    if (was < 3 || !b) {
      const daten = { profil: '1', datum: '2027-01-0' + (1 + z(9)), betrag: ++wert, art: 'ausgabe', ziel: { art: 'posten', id: 'k1-0' } }, id = g.buchungAnlegen(daten);
      buch.set(id, { weg: false, felder: { betrag: [[g, wert]], ziel: [[g, daten.ziel]] } });
    } else if (was < 6) {
      const f = ['betrag', 'notiz', 'ziel'][z(3)], v = f === 'betrag' ? ++wert : f === 'notiz' ? 'n' + ++wert : { art: 'posten', id: 'p' + ++wert };
      g.buchungAendern(b.id, { [f]: v }); const m = buch.get(b.id); m.weg = false; (m.felder[f] = m.felder[f] || []).push([g, v]);
    } else if (was === 6) { g.buchungLoeschen(b.id); const m = buch.get(b.id); m.weg = true; m.geloescht = true; }
    else laufend.push(g.buchungenAbgleich());
    await tick(z(6));
  }
  await Promise.all(laufend); stoerung = false;
  for (let r = 0; r < 3; r++) for (const g of geraete) { await g.buchungenAbgleich(); assert.equal(vm.runInContext('buchungenProblem', g), ''); }
  const staende = geraete.map(g => JSON.stringify(g.buchungenAlle().map(b => JSON.parse(g.cloudCanonical(b)))));
  assert.ok(staende.every(s => s === staende[0]), 'Geräte verschieden');
  geraete.forEach(g => assert.equal(g.buchungenWarten(), false, 'noch offen'));
  const ende = new Map(JSON.parse(staende[0]).map(b => [b.id, b]));
  const inCloud = cloud.anfrage('GET', new URLSearchParams('select=id,daten,geloescht&rev=gt.0'), null, KONTO).data.filter(x => !x.geloescht);
  assert.deepEqual(inCloud.map(x => x.id).sort(), [...ende.keys()].sort(), 'Cloud verschieden');
  for (const [id, m] of buch) {
    if (!m.geloescht) assert.ok(ende.has(id), 'Buchung verloren');
    if (!schiefeUhren) assert.equal(ende.has(id), !m.weg, 'Löschen: die spätere Handlung gilt nicht');
    if (!m.geloescht) for (const f in m.felder) {
      const w = m.felder[f], gleich = v => geraete[0].cloudCanonical(v) === geraete[0].cloudCanonical(ende.get(id)[f]);
      assert.ok(w.some(x => gleich(x[1])), f + ': Wert stammt von niemandem');
      if (w.every(x => x[0] === w[0][0])) assert.ok(gleich(w[w.length - 1][1]), f + ': Änderung eines Geräts verloren');
      if (!schiefeUhren) assert.ok(gleich(w[w.length - 1][1]), f + ': die spätere Änderung gilt nicht');
    }
  }
  return buch.size;
}
(async () => {
  let n = 0; const cloud = ECHT && clouds.postgres();
  try {
    if (ECHT) cloud.konto(KONTO);
    for (let s = START; s < START + ANZAHL; s++) for (const schief of [false, true]) {
      if (ECHT) cloud.sql('truncate public.buchungen');
      try { n += await lauf(s, cloud || clouds.speicher(), schief); } catch (e) { e.message = 'Startwert ' + s + (schief ? ' (falsche Uhren)' : '') + ': ' + e.message; throw e; }
    }
    console.log(`ok  ${ANZAHL * 2} Durchläufe mit 3 Geräten (${ECHT ? 'echte Postgres-Datenbank' : 'Arbeitsspeicher'}), ${n} Buchungen: alle Geräte gleich, nichts verloren`);
  } finally { if (ECHT) cloud.ende(); }
})().catch(e => { console.error(e.message + '\n' + e.stack); process.exit(1); });
