// Nachgebaute Cloud-Tabelle "buchungen" für die Tests, in zwei Fassungen mit gleichem Verhalten:
// speicher() im Arbeitsspeicher, postgres() mit der echten supabase/buchungen.sql in einer örtlichen Wegwerf-Datenbank.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const FELDER = ['user_id', 'id', 'daten', 'zeiten', 'geloescht', 'geaendert', 'basis'];

// konto = angemeldetes Konto (aus dem Token), suche = URLSearchParams, liefert { status, data } wie die Supabase-Schnittstelle
function speicher() {
  const zeilen = new Map(); let rev = 0;
  return {
    zeilen, fehlt: false,
    anfrage(methode, suche, inhalt, konto) {
      if (this.fehlt) return { status: 404, data: { code: 'PGRST205', message: 'Could not find the table' } };
      if (!konto) return { status: 401, data: { code: '42501' } };
      if (methode === 'GET') {
        const ab = Number((suche.get('rev') || 'gt.-1').slice(3)), max = Math.min(Number(suche.get('limit') || 1000), 1000);
        const treffer = [...zeilen.values()].filter(z => z.user_id === konto && z.rev > ab).sort((a, b) => a.rev - b.rev).slice(0, max);
        return { status: 200, data: treffer.map(z => JSON.parse(JSON.stringify(Object.fromEntries(suche.get('select').split(',').map(f => [f, z[f]]))))) };
      }
      if (inhalt.some(z => z.user_id !== konto)) return { status: 403, data: { code: '42501' } };
      const angenommen = [];
      inhalt.forEach(z => {
        const k = z.user_id + '/' + z.id, alt = zeilen.get(k); rev++;
        if (alt && alt.rev !== z.basis) return;
        zeilen.set(k, Object.assign(JSON.parse(JSON.stringify(z)), { rev: ++rev })); angenommen.push({ id: z.id, rev });
      });
      return { status: 201, data: angenommen };
    }
  };
}

const q = s => "'" + String(s).replace(/'/g, "''") + "'";
function postgres() {
  const bin = fs.readdirSync('/usr/lib/postgresql').map(v => '/usr/lib/postgresql/' + v + '/bin').pop();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-pg-')), root = process.getuid() === 0;
  if (root) execFileSync('chown', ['postgres', dir]);
  const als = (cmd, args) => execFileSync(root ? 'runuser' : cmd, root ? ['-u', 'postgres', '--', cmd, ...args] : args, { stdio: 'pipe', cwd: dir });
  als(bin + '/initdb', ['-D', dir + '/d', '-U', 'postgres', '-A', 'trust', '--no-sync']);
  als(bin + '/pg_ctl', ['-D', dir + '/d', '-w', '-l', dir + '/log', '-o', `-c listen_addresses= -c unix_socket_directories=${dir} -c fsync=off`, 'start']);
  const psql = sql => { const r = spawnSync('psql', ['-h', dir, '-U', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: sql, encoding: 'utf8', maxBuffer: 1e8 }); return { ok: r.status === 0, aus: r.stdout.trim(), fehler: r.stderr }; };
  const sql = s => { const r = psql(s); if (!r.ok) throw new Error(r.fehler); return r.aus; };
  // So sieht ein Supabase-Projekt für die Tabelle aus: Rollen, Konten, auth.uid() und die großzügigen Standardrechte
  sql(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on sequences to anon, authenticated;`);
  sql(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'buchungen.sql'), 'utf8'));
  const rolle = konto => konto ? `select set_config('request.jwt.claim.sub', ${q(konto)}, false) \\g /dev/null\nset role authenticated;\n` : 'set role anon;\n';
  return {
    sql, psql, rolle, dir,
    konto: id => sql(`insert into auth.users values (${q(id)})`),
    anfrage(methode, suche, inhalt, konto) {
      let s;
      if (methode === 'GET') s = `select ${suche.get('select')} from public.buchungen where rev > ${Number((suche.get('rev') || 'gt.-1').slice(3))} order by rev limit ${Math.min(Number(suche.get('limit') || 1000), 1000)}`;
      else s = `insert into public.buchungen (${FELDER}) select ${FELDER} from jsonb_to_recordset(${q(JSON.stringify(inhalt))}::jsonb) as x(user_id uuid, id text, daten jsonb, zeiten jsonb, geloescht boolean, geaendert bigint, basis bigint)
        on conflict (user_id, id) do update set ${FELDER.map(f => f + ' = excluded.' + f)} returning id, rev`;
      const r = psql(rolle(konto) + `with r as (${s}) select coalesce(json_agg(r), '[]') from r;`);
      if (!r.ok) return { status: /42501/.test(r.fehler) ? 403 : 400, data: { code: (/ERROR:\s+(\w{5})/.exec(r.fehler) || [])[1], message: r.fehler } };
      return { status: methode === 'GET' ? 200 : 201, data: JSON.parse(r.aus) };
    },
    ende() { als(bin + '/pg_ctl', ['-D', dir + '/d', '-m', 'immediate', 'stop']); fs.rmSync(dir, { recursive: true, force: true }); }
  };
}
module.exports = { speicher, postgres, q };
