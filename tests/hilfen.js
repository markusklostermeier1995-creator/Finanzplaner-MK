// Gemeinsame Helfer: der Betrag "Leben / Freizeit, Januar 2026" der Testdaten in beiden Datenaufbauten (1 bis v4.30.0, 2 ab v5.0.0)
const testBetrag = u => u.plan ? u.plan['2026-01'].posten['k2-1'] : u.data[2026].Januar.Leben.Freizeit;
const testSetzen = (u, v) => { if (u.plan) u.plan['2026-01'].posten['k2-1'] = v; else u.data[2026].Januar.Leben.Freizeit = v; };
// Dieselben Helfer in jeder Seite des Browser-Kontexts
const inSeite = ctx => ctx.addInitScript(`window.testBetrag = ${testBetrag}; window.testSetzen = ${testSetzen};`);
module.exports = { testBetrag, testSetzen, inSeite };
