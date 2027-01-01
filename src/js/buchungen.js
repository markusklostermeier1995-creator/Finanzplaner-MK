// ===== v5.0.1: BUCHUNGEN (Beschreibung in DATENAUFBAU.md, Tabelle in supabase/buchungen.sql) =====
// Jede Buchung ist ein eigener Eintrag, auf dem Gerät und in der Cloud. Sie gehören nicht zu allData, deshalb lösen sie nie einen Konflikt
// des ganzen Datenpakets aus. Noch ohne Oberfläche: 5.3 benutzt buchungAnlegen, buchungAendern, buchungLoeschen und buchungenVon.
// Auf dem Gerät: { konto, stand, liste: { <id>: { daten, zeiten, geaendert, rev, offen?, geloescht? } }, profileWeg }
// zeiten: wann welches Feld zuletzt geändert wurde, '*' gilt für alle nicht genannten. geaendert: letzte Handlung, auch Löschen.
const BUCHUNGEN_KEY = 'gehaltsplaner_buchungen';
let buchungenText = null, buchungenSpeicher = null;

// Liest neu, sobald ein anderes Fenster gespeichert hat. Den Rückgabewert nie über ein await hinweg festhalten.
function buchungenLaden() {
  const text = localStorage.getItem(BUCHUNGEN_KEY);
  if (buchungenSpeicher && text === buchungenText) return buchungenSpeicher;
  let s = null;
  try { s = JSON.parse(text || 'null'); } catch (e) { localStorage.setItem(BUCHUNGEN_KEY + '_defekt', text); }
  buchungenText = text;
  return buchungenSpeicher = Object.assign({ konto: null, stand: 0, liste: {}, profileWeg: [] }, s);
}
// Einziger Weg zum Speichern: lesen, ändern, schreiben ohne Unterbrechung. Klappt das Schreiben nicht, gilt der alte Stand weiter.
function buchungenAktualisieren(aendern) {
  const s = buchungenLaden();
  try {
    const ergebnis = aendern(s), text = JSON.stringify(s);
    if (text !== buchungenText) {
      localStorage.setItem(BUCHUNGEN_KEY, text);
      if (localStorage.getItem(BUCHUNGEN_KEY) !== text) throw new Error('Der Browser hat die Buchung nicht gespeichert.');
      buchungenText = text;
    }
    return ergebnis;
  } catch (e) { buchungenSpeicher = null; throw e; }
}

// Liefert null oder den Grund, warum die Buchung ungültig ist
function buchungFehler(b) {
  if (!b || typeof b !== 'object') return 'kein Eintrag';
  if (!/^b[A-Za-z0-9_-]{1,63}$/.test(b.id)) return 'Kennung';
  if (!b.profil || typeof b.profil !== 'string') return 'Benutzer';
  const tag = new Date(b.datum + 'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(b.datum) || isNaN(tag) || tag.toISOString().slice(0, 10) !== b.datum) return 'Datum';
  if (typeof b.betrag !== 'number' || !isFinite(b.betrag)) return 'Betrag';
  if (!b.art || typeof b.art !== 'string') return 'Art';
  if (!b.ziel || typeof b.ziel.art !== 'string' || typeof b.ziel.id !== 'string') return 'Zuordnung';
  const text = JSON.stringify(b);   // Was die Datenbank ablehnt, würde alle anderen Buchungen mit aufhalten
  if (text.length > 2500 || /\\u0000|\\ud[89a-f]/.test(text)) return 'Text zu lang oder nicht lesbar';
  return null;
}
// daten = null löscht. Muss innerhalb von buchungenAktualisieren laufen.
function buchungSetzen(s, id, daten) {
  const e = s.liste[id];
  if (!daten && !e) return;
  if (!daten && !s.konto) { delete s.liste[id]; return; }   // nie abgeglichen: kein anderes Gerät muss davon erfahren
  const jetzt = Math.max(Date.now(), e ? e.geaendert + 1 : 0), neu = { daten: daten || {}, zeiten: { '*': jetzt }, geaendert: jetzt, rev: e ? e.rev : 0, offen: true };
  if (!daten) neu.geloescht = true;
  else if (e && !e.geloescht) {
    neu.zeiten = Object.assign({}, e.zeiten);
    Object.keys(Object.assign({}, e.daten, daten)).forEach(f => { if (cloudCanonical(e.daten[f]) !== cloudCanonical(daten[f])) neu.zeiten[f] = jetzt; });
  }
  s.liste[id] = neu;
}
function buchungOhneId(b) {
  const daten = Object.assign({}, b, { betrag: Math.round(b.betrag * 100) / 100 });
  delete daten.id;
  return daten;
}
// b = { profil, datum: 'JJJJ-MM-TT', betrag, art: 'ausgabe' | 'einnahme' | 'sparen', ziel: { art: 'posten' | 'fixkosten' | 'sparkonto' | 'einnahme', id }, notiz? }
function buchungAnlegen(b) {
  const id = b.id || 'b' + Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
  const fehler = buchungFehler(Object.assign({}, b, { id: id }));
  if (fehler) throw new Error('Buchung ungültig: ' + fehler);
  buchungenAktualisieren(s => {
    if (s.liste[id] && !s.liste[id].geloescht) throw new Error('Diese Buchung gibt es schon.');
    buchungSetzen(s, id, buchungOhneId(b));
  });
  buchungenPlanen();
  return id;
}
function buchungAendern(id, felder) {
  buchungenAktualisieren(s => {
    const e = s.liste[id];
    if (!e || e.geloescht) throw new Error('Diese Buchung gibt es nicht mehr.');
    const b = Object.assign({}, e.daten, felder, { id: id }), fehler = buchungFehler(b);
    if (fehler) throw new Error('Buchung ungültig: ' + fehler);
    buchungSetzen(s, id, buchungOhneId(b));
  });
  buchungenPlanen();
}
function buchungLoeschen(id) {
  buchungenAktualisieren(s => { if (s.liste[id] && !s.liste[id].geloescht) buchungSetzen(s, id, null); });
  buchungenPlanen();
}
function buchungenAlle() {
  const s = buchungenLaden();
  return Object.keys(s.liste).filter(id => !s.liste[id].geloescht).map(id => Object.assign({}, s.liste[id].daten, { id: id }))
    .sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.id < b.id ? -1 : 1);
}
function buchungenVon(profil) { return buchungenAlle().filter(b => b.profil === profil); }
function buchungenExport() { const weg = buchungenLaden().profileWeg; return buchungenAlle().filter(b => !weg.includes(b.profil)); }
// Import: danach gelten genau die Buchungen der Datei
function buchungenErsetzen(neue) {
  buchungenSichern();
  buchungenAktualisieren(s => {
    const ids = new Set(neue.map(b => b.id));
    Object.keys(s.liste).forEach(id => { if (!ids.has(id) && !s.liste[id].geloescht) buchungSetzen(s, id, null); });
    neue.forEach(b => {
      const e = s.liste[b.id], daten = buchungOhneId(b);
      if (!e || e.geloescht || cloudCanonical(e.daten) !== cloudCanonical(daten)) buchungSetzen(s, b.id, daten);
    });
    s.profileWeg = [];
  });
}
// Kopie auf dem Gerät, bevor Buchungen als Ganzes ersetzt werden
function buchungenSichern() {
  const text = localStorage.getItem(BUCHUNGEN_KEY);
  if (text) try { localStorage.setItem(BUCHUNGEN_KEY + '_vorher', text); } catch (e) { console.warn('Kopie der Buchungen nicht möglich:', e); }
}
// Gelöscht wird erst, wenn auch die Cloud den Benutzer nicht mehr hat: Nach einem Konflikt kann er durch "Aus Cloud laden" zurückkommen.
function buchungenProfilGeloescht(profil) {
  if (!buchungenVon(profil).length) return;
  buchungenAktualisieren(s => {
    if (s.konto) s.profileWeg = s.profileWeg.filter(p => p !== profil).concat(profil);
    else buchungenProfilLeeren(s, profil);
  });
}
function buchungenProfilLeeren(s, profil) {
  Object.keys(s.liste).forEach(id => { if (!s.liste[id].geloescht && s.liste[id].daten.profil === profil) buchungSetzen(s, id, null); });
}

// Ein Stand aus der Cloud trifft auf den Stand dieses Geräts. z = { id, daten, zeiten, geloescht, geaendert, rev }
// Ohne eigene Änderung gilt die Cloud. Sonst gilt je Feld die spätere Änderung, ebenso zwischen Ändern und Löschen.
function buchungZusammenfuehren(s, z) {
  const e = s.liste[z.id];
  if (e && e.rev >= z.rev) return;
  const ausCloud = () => { if (z.geloescht) delete s.liste[z.id]; else s.liste[z.id] = { daten: z.daten, zeiten: z.zeiten, geaendert: z.geaendert, rev: z.rev }; };
  if (!e || !e.offen) { ausCloud(); return; }
  if (z.geloescht || e.geloescht) {
    if (e.geaendert > z.geaendert) e.rev = z.rev; else ausCloud();
    return;
  }
  const neu = { daten: {}, zeiten: {}, geaendert: Math.max(e.geaendert, z.geaendert), rev: z.rev, offen: true };
  const zeit = (x, f) => x.zeiten[f] || x.zeiten['*'] || 0;
  new Set([e, z].flatMap(x => Object.keys(x.daten).concat(Object.keys(x.zeiten)))).forEach(f => {
    const gilt = zeit(e, f) > zeit(z, f) ? e : z;
    neu.zeiten[f] = zeit(gilt, f);
    if (gilt.daten[f] !== undefined) neu.daten[f] = gilt.daten[f];
  });
  if (cloudCanonical(neu.daten) === cloudCanonical(z.daten) && !Object.keys(neu.zeiten).some(f => neu.zeiten[f] > zeit(z, f))) ausCloud();
  else s.liste[z.id] = neu;
}
// Antwort auf das Sichern: Inzwischen kann dieselbe Buchung schon wieder geändert sein
function buchungGesichert(s, gesendet, rev) {
  const e = s.liste[gesendet.id];
  if (!e || e.rev >= rev) return;
  e.rev = rev;
  if (e.geaendert !== gesendet.geaendert) return;
  delete e.offen;
  if (e.geloescht) delete s.liste[gesendet.id];
}
// Erster Abgleich mit diesem Konto: Buchungen vorhandener Benutzer gehören dazu, alles andere (fremdes Konto) bleibt nur als Kopie
function buchungenKontoSetzen(konto) {
  flushPendingSave();
  const benutzer = (JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}').users) || {};
  if (Object.keys(buchungenLaden().liste).length) buchungenSichern();
  buchungenAktualisieren(s => {
    Object.keys(s.liste).forEach(id => {
      const e = s.liste[id];
      if (e.geloescht || !benutzer[e.daten.profil]) delete s.liste[id];
      else s.liste[id] = { daten: e.daten, zeiten: e.zeiten, geaendert: e.geaendert, rev: 0, offen: true };
    });
    s.konto = konto; s.stand = 0; s.profileWeg = [];
  });
}

const BUCHUNGEN_PAKET = 500;
let buchungenLaeuft = false, buchungenTimer = null, buchungenProblem = '', buchungenHolen = false;
function buchungenOffene() { const l = buchungenLaden().liste; return Object.keys(l).filter(id => l[id].offen); }
function buchungenWarten() { return buchungenOffene().length > 0 || buchungenLaden().profileWeg.length > 0; }
function buchungenOffenText() { return buchungenOffene().length + ' Buchungsänderung(en) noch nicht in der Cloud.' + (buchungenProblem ? ' ' + buchungenProblem : ''); }
function buchungenTabelleFehlt(res) { return res.status === 404 || ['PGRST205', '42P01'].includes(String((res.data || {}).code || '')); }
function buchungenPlanen() {
  clearTimeout(buchungenTimer);
  if (cloudAvailable() && cloudAutoEnabled() && cloudLoadSession() && cloudLoadMeta()) buchungenTimer = setTimeout(buchungenAbgleich, 3000);
  cloudRenderSyncStatus();
}
// bewusst = true: vom Benutzer ausgelöst, gilt auch bei ausgeschalteter Automatik. Nur auf Geräten, die schon mit diesem Konto abgeglichen sind.
async function buchungenAbgleich(bewusst) {
  if (!cloudAvailable() || !cloudLoadSession() || !cloudLoadMeta()) return;
  if (bewusst !== true && !buchungenHolen && !cloudAutoEnabled()) return;
  if (buchungenLaeuft) { buchungenPlanen(); return; }
  buchungenLaeuft = true; clearTimeout(buchungenTimer);
  try { buchungenProblem = await buchungenAbgleichLauf(); if (!buchungenProblem) buchungenHolen = false; }
  catch (e) { console.warn('Buchungen abgleichen:', e); buchungenProblem = e.message; }
  finally { buchungenLaeuft = false; cloudRenderSyncStatus(); }
}
// Erst holen und zusammenführen, dann eigene Änderungen sichern. Rückgabe: '' oder Fehlertext; was nicht ankommt, bleibt offen.
async function buchungenAbgleichLauf() {
  await cloudRefreshIfNeeded();
  const sitzung = cloudLoadSession(), konto = cloudUserId();
  if (!sitzung || !konto) return '';
  const nochGleich = () => cloudUserId() === konto && buchungenLaden().konto === konto;   // während des Wartens abgemeldet oder gewechselt?
  const api = async (pfad, methode, inhalt) => {
    const res = await cloudApi('/rest/v1/' + pfad, methode || 'GET', inhalt, (cloudLoadSession() || sitzung).access_token, { 'Prefer': 'resolution=merge-duplicates,return=representation' });
    if (res.ok && Array.isArray(res.data)) return res.data;
    throw new Error(buchungenTabelleFehlt(res) ? 'Die Tabelle "buchungen" fehlt in Supabase.' : cloudSyncErr(res));
  };
  const g = await cloudApi(CLOUD_STAMP_SELECT, 'GET', null, sitzung.access_token);
  if (!g.ok || !Array.isArray(g.data)) return cloudSyncErr(g);
  const paket = g.data[0] || null, meta = cloudLoadMeta();
  if (cloudBlockIfTooNew(paket) || !meta || cloudUserId() !== konto) return '';
  if (buchungenLaden().konto !== konto) buchungenKontoSetzen(konto);
  if (buchungenLaden().profileWeg.length) buchungenAktualisieren(s => {
    s.profileWeg = s.profileWeg.filter(p => !allData.users[p]);
    if (!paket || paket.updated_at !== meta.updated_at || cloudHasLocalChanges()) return;   // Löschen des Benutzers ist noch nicht in der Cloud
    s.profileWeg.forEach(p => buchungenProfilLeeren(s, p));
    s.profileWeg = [];
  });

  for (let vergeblich = 0; vergeblich < 4;) {
    for (;;) {
      const neue = await api('buchungen?select=id,daten,zeiten,geloescht,geaendert,rev&user_id=eq.' + encodeURIComponent(konto) + '&rev=gt.' + buchungenLaden().stand + '&order=rev.asc&limit=1000');
      if (!nochGleich()) return '';
      if (!neue.length) break;
      buchungenAktualisieren(s => neue.forEach(z => { buchungZusammenfuehren(s, z); s.stand = Math.max(s.stand, z.rev); }));
    }
    const liste = buchungenLaden().liste;
    const senden = buchungenOffene().slice(0, BUCHUNGEN_PAKET).map(id => ({ user_id: konto, id: id, daten: liste[id].daten, zeiten: liste[id].zeiten, geloescht: !!liste[id].geloescht, geaendert: liste[id].geaendert, basis: liste[id].rev }));
    if (!senden.length) return '';
    const angenommen = await api('buchungen?on_conflict=user_id,id&select=id,rev', 'POST', senden);
    if (!nochGleich()) return '';
    buchungenAktualisieren(s => {
      angenommen.forEach(a => buchungGesichert(s, senden.find(b => b.id === a.id), a.rev));
      // Nicht angenommen: Ein anderes Gerät war schneller. Alles neu holen, weil dieses Gerät gelöschte Buchungen nicht mehr kennt.
      if (angenommen.length < senden.length) s.stand = 0;
    });
    vergeblich = angenommen.length ? 0 : vergeblich + 1;
  }
  return 'Die Cloud wird gerade von einem anderen Gerät geändert.';
}

