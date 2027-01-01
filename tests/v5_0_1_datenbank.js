// Prüft supabase/buchungen.sql in einer örtlichen Wegwerf-Datenbank (Postgres nötig): Zugriffsrechte, veraltete Änderungen, gleichzeitiges Schreiben.
// Start: node tests/v5_0_1_datenbank.js
const assert = require('assert'), { spawn } = require('child_process');
const { postgres, speicher, q } = require('./buchungen_cloud');
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const ok = t => console.log('ok  ' + t), suche = s => new URLSearchParams(s);
const zeile = (konto, id, betrag, basis = 0, mehr) => ({ user_id: konto, id, daten: { betrag }, zeiten: {}, geloescht: false, geaendert: 1, basis, ...mehr });
const alles = suche('select=id,daten,geloescht,geaendert,rev&rev=gt.0&order=rev.asc&limit=1000');
(async () => {
  const pg = postgres();
  try {
    pg.konto(A); pg.konto(B);
    const sichern = (c, ...z) => c.anfrage('POST', suche(''), z, A), holen = (c, konto = A) => c.anfrage('GET', alles, null, konto).data.map(z => [z.id, z.daten.betrag, z.geloescht]);
    // Beide Fassungen der Test-Cloud verhalten sich gleich
    for (const c of [pg, speicher()]) {
      const r = sichern(c, zeile(A, 'b1', 1), zeile(A, 'b2', 2)); assert.deepEqual([r.status, r.data.map(x => x.id)], [201, ['b1', 'b2']]);
      assert.ok(r.data[0].rev > 0 && r.data[1].rev > r.data[0].rev);
      const r2 = sichern(c, zeile(A, 'b1', 9), zeile(A, 'b2', 22, r.data[1].rev), zeile(A, 'b3', 3));   // b1 veraltet
      assert.deepEqual(r2.data.map(x => x.id), ['b2', 'b3']);
      assert.deepEqual(holen(c), [['b1', 1, false], ['b2', 22, false], ['b3', 3, false]]);
      assert.deepEqual(sichern(c, zeile(A, 'b2', 0, r.data[1].rev, { geloescht: true })).data, []);
      assert.deepEqual(c.anfrage('GET', alles, null, B).data, []);
      assert.equal(c.anfrage('POST', suche(''), [zeile(A, 'b9', 1)], B).status, 403);
    }
    ok('Veraltete Änderungen werden ausgelassen, die übrigen im Paket kommen an');

    const darf = (konto, sql) => pg.psql(pg.rolle(konto) + sql), nein = (konto, sql) => { const r = darf(konto, sql); assert.ok(!r.ok && /42501/.test(r.fehler), sql + '\n' + r.fehler); };
    const b1 = pg.sql("select rev from public.buchungen where id = 'b1'");
    nein(null, 'select * from public.buchungen'); nein(null, `insert into public.buchungen (user_id, id, geaendert) values (${q(A)}, 'bx', 1)`); nein(null, 'update public.buchungen set geaendert = 1');
    nein(A, 'delete from public.buchungen'); nein(A, 'truncate public.buchungen');
    nein(B, `insert into public.buchungen (user_id, id, geaendert) values (${q(A)}, 'bx', 1)`);
    assert.equal(darf(B, `update public.buchungen set daten = '{}', basis = ${b1} where id = 'b1' returning id`).aus, '');
    assert.equal(darf(B, 'select count(*) from public.buchungen').aus, '0'); assert.equal(darf(A, 'select count(*) from public.buchungen').aus, '3');
    nein(A, `update public.buchungen set user_id = ${q(B)}, basis = ${b1} where id = 'b1'`);
    assert.equal(pg.sql("select relrowsecurity from pg_class where relname = 'buchungen'"), 't');
    ok('Zugriff: ohne Anmeldung nichts, sonst nur die eigenen Zeilen, endgültig löschen darf niemand');

    for (const z of [zeile(A, 'x1', 1), zeile(A, 'b 1', 1), zeile(A, 'b4', 'x'.repeat(21000)), zeile(A, 'b4', 1, 0, { daten: [] })]) assert.equal(sichern(pg, z).data.code, '23514');
    ok('Ungültige Kennungen und übergroße Einträge werden abgelehnt');

    // Zwei Geräte gleichzeitig: Solange das erste noch schreibt, wartet das zweite. Sonst würde beim Abholen nach rev etwas übersehen.
    pg.sql('truncate public.buchungen');
    const offen = sql => { const p = spawn('psql', ['-h', pg.dir, '-U', 'postgres', '-qAtX'], { stdio: ['pipe', 'pipe', 'inherit'] }); let aus = ''; p.stdout.on('data', d => aus += d); p.stdin.end(pg.rolle(A) + sql); return new Promise(r => p.on('close', () => r(aus.trim()))); };
    const neu = id => `insert into public.buchungen (user_id, id, geaendert) values (${q(A)}, '${id}', 1) returning rev;`;
    const erste = offen(`begin; ${neu('b1')} select pg_sleep(1.5); commit;`); await new Promise(r => setTimeout(r, 500));
    const start = Date.now(), zweite = offen(neu('b2')); await new Promise(r => setTimeout(r, 300));
    assert.equal(darf(A, 'select count(*) from public.buchungen').aus, '0');
    assert.ok(Number(await erste) < Number(await zweite) && Date.now() - start > 600);
    ok('Gleichzeitiges Schreiben läuft der Reihe nach');

    pg.sql(`delete from auth.users where id = ${q(A)}`); assert.equal(pg.sql('select count(*) from public.buchungen'), '0');
    ok('Wird das Konto gelöscht, verschwinden auch die Buchungen');
  } finally { pg.ende(); }
})().catch(e => { console.error(e); process.exit(1); });
