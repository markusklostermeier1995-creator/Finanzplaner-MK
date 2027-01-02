// Gemeinsame Helfer: der Betrag "Leben / Freizeit, Januar 2026" der Testdaten in beiden Datenaufbauten (1 bis v4.30.0, 2 ab v5.0.0)
const testBetrag = u => u.plan ? u.plan['2026-01'].posten['k2-1'] : u.data[2026].Januar.Leben.Freizeit;
const testSetzen = (u, v) => { if (u.plan) u.plan['2026-01'].posten['k2-1'] = v; else u.data[2026].Januar.Leben.Freizeit = v; };
// Dieselben Helfer in jeder Seite des Browser-Kontexts
const inSeite = ctx => ctx.addInitScript(`window.testBetrag = ${testBetrag}; window.testSetzen = ${testSetzen};`);
// v5.2.1.1: Startet den Browser ohne jedes Internet. ctx.route() allein reicht nicht, der Service Worker läuft daran vorbei. So erreicht kein Test die echte Cloud.
const ohneInternet = { args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] };
// Seit 5.2.1.1 zeigen Kennzahlen genaue Cent, und Jahresausgaben werden je Eintrag geteilt. Für den Vergleich mit älteren Versionen:
// Unterscheiden sich zwei Texte nur in Beträgen um höchstens tol, gilt der alte, sonst bleibt der neue (und der Vergleich schlägt an).
const BETRAG = /-?€?-?\d[\d.]*(?:,\d+)?/g;
const wert = t => { const z = t.replace('€', ''); return Number(/,|\.\d{3}(?!\d)/.test(z) ? z.replace(/\./g, '').replace(',', '.') : z); };
function fastGleich(neu, alt, tol) {
  if (neu === alt || typeof neu !== 'string' || typeof alt !== 'string' || neu.replace(BETRAG, '#') !== alt.replace(BETRAG, '#')) return neu;
  const n = neu.match(BETRAG), a = alt.match(BETRAG);
  return n.every((x, i) => x === a[i] || (/€/.test(x) && Math.abs(wert(x) - wert(a[i])) <= tol + 1e-6)) ? alt : neu;
}
module.exports = { testBetrag, testSetzen, inSeite, ohneInternet, fastGleich };
