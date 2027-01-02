// ============================================================
// v5.0.0: DATENAUFBAU 2 (feste IDs statt Namen, Beschreibung in DATENAUFBAU.md)
// ============================================================
// DATA_FORMAT nur erhöhen, wenn eine ältere App die Daten falsch lesen, überschreiben oder verlieren könnte (= Pflicht-Update).
// Steht als dataFormat neben den Daten im Cloud-Paket und im Export; fehlt die Angabe (bis v4.29.0), gilt 1.
const DATA_FORMAT = 5;   // 3 (v5.0.1): Buchungen neben den Daten. 4 (v5.2.0): mehrere Einnahmen je Monat, ältere Apps zählen nur das Gehalt. 5 (v5.2.4): Fixkosten und Sparkonten mit Beträgen je Monat, ältere Apps rechnen dort mit dem Betrag vom Januar. allData selbst bleibt Aufbau 2.
const STORAGE_KEY = 'gehaltsplaner_daten';
const STORAGE_KEY_V1 = 'haushaltsbuch_multiuser';   // Aufbau 1 (bis v4.30.0): wird nur noch gelesen und bleibt als alter Stand liegen
const MIGRATION_KEY = 'gp_umstellung';
const CLOUD_META_KEY = 'gp_cloud_meta';
const EINNAHME_GEHALT = 'gehalt';   // der einzige Einnahmen-Posten mit Standard fürs Jahr
// v5.2.0: Einnahmen mit Kategorien und Posten. Die IDs der Posten stehen in plan[Monat].einnahmen und ändern sich nie.
const EINNAHMEN_START = [
  { id: 'gehalt', name: 'Gehalt', posten: [{ id: EINNAHME_GEHALT, name: 'Gehalt' }] },
  { id: 'kapital', name: 'Kapitalerträge', posten: [{ id: 'zinsen', name: 'Zinsen' }, { id: 'dividenden', name: 'Dividenden' }] },
  { id: 'andere', name: 'Andere Erträge', posten: [{ id: 'andere', name: 'Andere Erträge' }] }
];

// Aufbau 1 -> 2 für einen Benutzer. Die vergebenen IDs hängen nur von den Daten ab: Zwei Geräte mit gleichem Stand
// kommen zum selben Ergebnis, sonst sähe der Abgleich einen Konflikt.
function umstellenBenutzer(alt) {
  const u = JSON.parse(JSON.stringify(alt));
  const vergeben = new Set();
  const festeId = (id, ersatz) => {
    const basis = id ? String(id) : ersatz;
    let neu = basis;
    for (let n = 2; vergeben.has(neu); n++) neu = basis + '-' + n;
    vergeben.add(neu);
    return neu;
  };
  u.kategorien.forEach((kat, i) => {
    kat.id = festeId(kat.id, 'kat-' + (i + 1));
    kat.posten.forEach((p, j) => { p.id = festeId(p.id, kat.id + '-' + (j + 1)); });
  });
  if (Array.isArray(u.budgetOrder)) u.budgetOrder = u.budgetOrder.map(key => {
    const m = /^idx(\d+)$/.exec(key);
    return m && u.kategorien[m[1]] ? u.kategorien[m[1]].id : key;
  });
  const katIdVon = name => (u.kategorien.find(k => k.name === name) || {}).id;

  // Fixkosten und Sparkonten: Kategorie über katId; id löst die bisherige Serien-ID (sid) ab und gibt es jetzt an jedem Eintrag
  [['fixkosten', 'fix'], ['sparkonten', 'spar']].forEach(([kind, kurz]) => {
    if (!u[kind] || typeof u[kind] !== 'object') u[kind] = {};
    Object.keys(u[kind]).filter(y => Array.isArray(u[kind][y])).forEach(y => {
      u[kind][y] = u[kind][y].filter(it => it && typeof it === 'object').map((it, i) => {
        const neu = Object.assign({}, it, { id: it.sid || festeId(null, kurz + '-' + y + '-' + (i + 1)) });
        delete neu.sid;
        const katId = katIdVon(it.category);
        if (katId) { neu.katId = katId; delete neu.category; }   // sonst bleibt der Name der gelöschten Kategorie als Text stehen
        return neu;
      });
    });
  });
  (Array.isArray(u.szenarien) ? u.szenarien : []).forEach(sz => (sz.lines || []).forEach(l => {
    const katId = katIdVon(l.kat);
    if (katId) { l.katId = katId; delete l.kat; }
  }));

  // Einnahmen haben eigene Kategorien; heute gibt es nur "Gehalt"
  u.einnahmen = [{ id: EINNAHME_GEHALT, name: 'Gehalt' }];
  u.einnahmenStandard = {};
  Object.keys(u.monthlyStandard || {}).forEach(y => {
    const v = parseFloat(u.monthlyStandard[y]);
    if (v > 0) u.einnahmenStandard[y] = { [EINNAHME_GEHALT]: v };
  });

  // Beträge: data[Jahr][Monatsname][Kategoriename][Postenname] -> plan['JJJJ-MM'].posten[Posten-ID]
  u.plan = {};
  const rest = {};
  Object.keys(u.data || {}).forEach(y => Object.keys(u.data[y] || {}).forEach(monat => {
    const md = u.data[y][monat], m = MONTHS.indexOf(monat);
    if (!md || typeof md !== 'object') return;
    const key = m < 0 ? y + '-' + monat : ymStr(parseInt(y), m);
    const neu = { posten: {} };
    const einkommen = parseFloat(md.monthlyIncome);
    if (einkommen) neu.einnahmen = { [EINNAHME_GEHALT]: einkommen };
    delete md.monthlyIncome;
    u.kategorien.forEach(kat => kat.posten.forEach(p => {
      const km = md[kat.name];
      if (m < 0 || !km || typeof km !== 'object' || !Object.prototype.hasOwnProperty.call(km, p.name) || !postenActive(p, parseInt(y), m)) return;
      const betrag = parseFloat(km[p.name]);
      if (betrag) neu.posten[p.id] = betrag;
      delete km[p.name];
    }));
    if (m >= 0 && (neu.einnahmen || Object.keys(neu.posten).length)) u.plan[key] = neu;
    // Beträge gelöschter Kategorien/Posten waren schon bisher unsichtbar und zählten nicht mit: aufheben, nicht wegwerfen
    Object.keys(md).forEach(k => Object.keys(md[k] && typeof md[k] === 'object' ? md[k] : {}).forEach(n => {
      if (parseFloat(md[k][n])) ((rest[key] = rest[key] || {})[k] = rest[key][k] || {})[n] = md[k][n];
    }));
  }));
  if (Object.keys(rest).length) u.altbestand = rest;
  delete u.data; delete u.monthlyStandard;
  return u;
}
// Einkommen, Ausgaben und Sparen eines Monats in Cent; einmal nach Aufbau 1 (Namen) und einmal nach Aufbau 2 (IDs) gerechnet
function monatsSummen(u, y, m, einkommen, postenBetrag, tagVon) {
  const s = { ausgaben: 0, sparen: 0 };
  u.kategorien.forEach(kat => kat.posten.filter(p => postenActive(p, y, m)).forEach(p => { s[tagVon(kat)] += postenBetrag(kat, p); }));
  ['fixkosten', 'sparkonten'].forEach(kind => ((u[kind] || {})[y] || []).filter(it => it && serieAktiv(it, y, m)).forEach(it => {
    const b = serieBetrag(it, m);
    s[tagVon(it)] += it.type === 'jahresausgabe' ? b / 12 : b;
  }));
  return [einkommen, s.ausgaben, s.sparen].map(v => Math.round((v || 0) * 100)).join('/');
}
function umstellungPruefen(alt, neu, pruefung) {
  const jahre = new Set();
  ['data', 'fixkosten', 'sparkonten', 'monthlyStandard'].forEach(f => Object.keys(alt[f] || {}).forEach(y => { if (parseInt(y)) jahre.add(parseInt(y)); }));
  const tag = k => k && k.tag === 'sparen' ? 'sparen' : 'ausgaben';
  jahre.forEach(y => MONTHS.forEach((name, m) => {
    const md = ((alt.data || {})[y] || {})[name] || {}, gezaehlt = new Set(), plan = neu.plan[ymStr(y, m)] || { posten: {} };
    const a = monatsSummen(alt, y, m, parseFloat(md.monthlyIncome || (alt.monthlyStandard || {})[y]),
      (kat, p) => {
        const schluessel = JSON.stringify([kat.name, p.name]);
        if (gezaehlt.has(schluessel)) return 0;   // gleicher Name = gleicher Betrag, zählte auch bisher nur einmal
        gezaehlt.add(schluessel);
        return parseFloat((md[kat.name] || {})[p.name]) || 0;
      },
      x => tag(alt.kategorien.find(k => k.name === (x.posten ? x.name : x.category))));
    const b = monatsSummen(neu, y, m, (plan.einnahmen || neu.einnahmenStandard[y] || {})[EINNAHME_GEHALT],
      (kat, p) => plan.posten[p.id] || 0,
      x => tag(x.posten ? x : neu.kategorien.find(k => k.id === x.katId)));
    pruefung.monate++;
    if (a !== b) pruefung.abweichungen.push((alt.name || '?') + ', ' + name + ' ' + y);
  }));
}
// Nimmt Daten in jedem Aufbau an (Gerät, Cloud, Import) und liefert Aufbau 2. Die übergebenen Daten bleiben unverändert.
function zuAktuellemFormat(daten, pruefung) {
  if (Number(daten.format) >= 2) return daten;
  const ergebnis = pruefung || { monate: 0, abweichungen: [] };
  const neu = Object.assign({}, daten, { format: 2, users: {} });
  Object.keys(daten.users || {}).forEach(id => {
    if (!daten.users[id] || typeof daten.users[id] !== 'object') return;
    const alt = JSON.parse(JSON.stringify(daten.users[id]));
    initKategorien(alt);   // sehr alte Stände ohne Kategorien
    alt.kategorien = (Array.isArray(alt.kategorien) ? alt.kategorien : []).filter(Boolean);
    alt.kategorien.forEach(k => { k.posten = (Array.isArray(k.posten) ? k.posten : []).filter(Boolean); });
    neu.users[id] = umstellenBenutzer(alt);
    umstellungPruefen(alt, neu.users[id], ergebnis);
  });
  if (ergebnis.abweichungen.length) console.warn('Umstellung, abweichende Monate:', ergebnis.abweichungen);
  return neu;
}
let umstellungMeldung = null;   // { text, fehler }, wird nach dem Start angezeigt
function ladeDaten() {
  const gespeichert = localStorage.getItem(STORAGE_KEY), altText = localStorage.getItem(STORAGE_KEY_V1);
  if (gespeichert) {
    // Ein noch offenes Fenster mit der alten App kann nach der Umstellung weiter in den alten Speicher schreiben
    const info = JSON.parse(localStorage.getItem(MIGRATION_KEY) || 'null');
    if (info && altText && info.quelle !== cloudHash(altText)) {
      info.quelle = cloudHash(altText);
      localStorage.setItem(MIGRATION_KEY, JSON.stringify(info));
      umstellungMeldung = { fehler: true, text: 'Ein noch offenes Fenster mit der alten App-Version hat nach der Umstellung gespeichert. Bitte prüfe deine letzte Änderung und schließe alte Fenster.' };
    }
    return zuAktuellemFormat(JSON.parse(gespeichert));
  }
  if (!altText) return { format: 2, users: {} };
  const pruefung = { monate: 0, abweichungen: [] };
  const neu = zuAktuellemFormat(JSON.parse(altText), pruefung), text = JSON.stringify(neu);
  localStorage.setItem(STORAGE_KEY, text);
  if (localStorage.getItem(STORAGE_KEY) !== text) throw new Error('Der Browser hat die Daten nicht übernommen.');
  localStorage.setItem(MIGRATION_KEY, JSON.stringify({ am: new Date().toISOString(), monate: pruefung.monate, abweichungen: pruefung.abweichungen, quelle: cloudHash(altText) }));
  // War vorher alles in der Cloud gesichert, gilt das auch für den umgestellten Stand (sonst falscher Konflikt)
  const meta = JSON.parse(localStorage.getItem(CLOUD_META_KEY) || 'null');
  if (meta && meta.localHash && meta.localHash === cloudHash(altText)) { meta.localHash = cloudHash(text); cloudWriteMeta(meta); }
  if (pruefung.monate) umstellungMeldung = pruefung.abweichungen.length
    ? { fehler: true, text: 'Daten umgestellt, aber ' + pruefung.abweichungen.length + ' Monat(e) weichen ab. Details in den Einstellungen.' }
    : { text: '✅ Daten umgestellt: ' + pruefung.monate + ' Monate verglichen, alle Zahlen gleich' };
  return neu;
}
function umstellungAnzeigen() {
  const info = JSON.parse(localStorage.getItem(MIGRATION_KEY) || 'null'), el = document.getElementById('umstellungStatus');
  if (info && el && info.monate) el.textContent = info.abweichungen.length
    ? '⚠️ Neuer Datenaufbau seit ' + cloudFmtDate(info.am) + ': Abweichung bei ' + info.abweichungen.join('; ') + '. Der alte Stand ist auf diesem Gerät noch gespeichert.'
    : '✓ Neuer Datenaufbau seit ' + cloudFmtDate(info.am) + ': ' + info.monate + ' Monate verglichen, alle Zahlen gleich.';
  const meldung = umstellungMeldung;
  if (meldung) setTimeout(() => meldung.fehler ? cloudToast(meldung.text, true) : showSuccessMessage(meldung.text), 2700);   // nach "App aktualisiert"
}
let allData;
try { allData = ladeDaten(); } catch (e) {
  // Nichts überschreiben und einen Weg zur nächsten Version offen lassen (die App startet sonst immer wieder aus dem Gerätespeicher)
  document.body.innerHTML = '<div style="max-width: 420px; margin: 20vh auto; padding: 1.5rem; font: 16px/1.5 sans-serif; text-align: center;"><p><strong>Deine Daten konnten nicht geöffnet werden.</strong></p><p>Sie sind unverändert auf diesem Gerät gespeichert. Bitte melde diesen Fehler:</p><p id="ladeFehler"></p><button id="ladeNeu" style="padding: 12px 20px; font-size: 16px;">App neu vom Server laden</button></div>';
  document.getElementById('ladeFehler').textContent = e.message;
  document.getElementById('ladeNeu').onclick = async () => { try { await caches.delete('gehaltsplaner-app'); } catch (e2) {} location.reload(); };
  throw e;
}

// Zugriff auf die geplanten Beträge. y = Jahr, m = Monat 0-11
function planMonat(y, m) { return (allData.users[currentUser].plan || {})[ymStr(y, m)] || { posten: {} }; }
function planMonatAnlegen(y, m) {
  const u = allData.users[currentUser], key = ymStr(y, m);
  if (!u.plan) u.plan = {};
  if (!u.plan[key]) u.plan[key] = { posten: {} };
  return u.plan[key];
}
function planBetrag(y, m, postenId) { return planMonat(y, m).posten[postenId] || 0; }
// Bis v5.1.5 steht in den Daten nur eine flache Liste mit "Gehalt". Sie wird nicht umgeschrieben (sonst sähe der Abgleich auf jedem Gerät
// eigene Änderungen), es gilt dann die Startaufteilung.
function einnahmenKategorien() {
  const u = allData.users[currentUser], liste = u.einnahmen, da = new Set();
  // v5.2.2: Jeder Posten nur einmal, auch wenn zwei Fenster ihn gleichzeitig verschoben und umbenannt haben
  const kats = (Array.isArray(liste) && liste.some(k => k && Array.isArray(k.posten)) ? liste.filter(k => k && Array.isArray(k.posten)) : EINNAHMEN_START)
    .map(k => Object.assign({}, k, { posten: k.posten.filter(p => p && !da.has(p.id) && da.add(p.id)) }));
  // Das Gehalt gibt es immer. Beträge ohne Posten (hier gelöscht, in einem anderen Fenster noch eingetragen) bleiben sichtbar.
  if (!da.has(EINNAHME_GEHALT)) kats.unshift(JSON.parse(JSON.stringify(EINNAHMEN_START[0])));
  const ohne = new Set();
  Object.values(u.plan || {}).forEach(md => Object.keys((md && md.einnahmen) || {}).forEach(id => { if (id !== EINNAHME_GEHALT && !da.has(id) && md.einnahmen[id]) ohne.add(id); }));
  if (ohne.size) {
    const start = EINNAHMEN_START.reduce((l, k) => l.concat(k.posten), []), rest = [...ohne].sort().map(id => ({ id, name: (start.find(p => p.id === id) || { name: 'Einnahme ohne Namen' }).name }));
    const kat = kats.find(k => k.id === 'ohne');
    if (kat) kat.posten = kat.posten.concat(rest); else kats.push({ id: 'ohne', name: 'Ohne Kategorie', posten: rest });
  }
  return kats;
}
// Steht im Monat ein eigenes Gehalt? Auch 0 zählt (Monat ohne Gehalt), ohne Eintrag gilt der Standard.
function gehaltAbweichend(y, m) { return (planMonat(y, m).einnahmen || {})[EINNAHME_GEHALT] !== undefined; }
// Eingetragener Betrag eines Einnahmen-Postens, 0 ohne Eintrag
function monatsEinnahme(y, m, id = EINNAHME_GEHALT) { return (planMonat(y, m).einnahmen || {})[id] || 0; }
// Alles außer Gehalt: Zinsen, Dividenden, andere Erträge. Dafür gibt es keinen Standard.
function weitereEinnahmen(y, m) {
  const e = planMonat(y, m).einnahmen || {};
  return Object.keys(e).reduce((s, id) => id === EINNAHME_GEHALT ? s : s + (e[id] || 0), 0);
}
function monatsEinnahmen(y, m) { return (gehaltAbweichend(y, m) ? monatsEinnahme(y, m) : getStandardInfo(y).value) + weitereEinnahmen(y, m); }
// betrag null = Eintrag entfernen. 0 wird nur beim Gehalt gespeichert, sonst ist es dasselbe wie kein Eintrag.
function setMonatsEinnahme(y, m, betrag, id = EINNAHME_GEHALT) {
  if (betrag > 0 || (betrag === 0 && id === EINNAHME_GEHALT)) { const md = planMonatAnlegen(y, m); md.einnahmen = Object.assign({}, md.einnahmen, { [id]: betrag }); return; }
  const md = planMonat(y, m);
  if (!md.einnahmen) return;
  delete md.einnahmen[id];
  if (!Object.keys(md.einnahmen).length) delete md.einnahmen;
}
// betrag null = eigenen Standard des Jahres entfernen (dann gilt der frühere). 0 = ab diesem Jahr kein Standard.
function setStandardEinnahme(y, betrag) {
  const u = allData.users[currentUser];
  if (!u.einnahmenStandard) u.einnahmenStandard = {};
  if (betrag === null) { delete u.einnahmenStandard[y]; return; }
  u.einnahmenStandard[y] = Object.assign({}, u.einnahmenStandard[y], { [EINNAHME_GEHALT]: betrag });
}
// Kategoriename eines Fixkosten-/Sparkonto-Eintrags; ohne gültige katId der Name der gelöschten Kategorie
// v5.2.1.1: Betrag eines Eintrags im Monat, je Eintrag auf Cent gerundet. Überall dieselbe Rechnung, damit Karten und Kennzahlen zusammenpassen
function serieMonatsbetrag(item, m = currentMonth) { const b = serieBetrag(item, m); return aufCent(item.type === 'jahresausgabe' ? b / 12 : b); }
// Nach Kategorie gruppiert, über die ID: gleiche Namen bleiben getrennt. Gelöschte Kategorien (geloescht) nach ihrem alten Namen
function serienGruppen(items, titel) {
  const gruppen = {};
  items.forEach(item => {
    const da = !!katById(item.katId), name = serieKatName(item), key = da ? 'kat:' + item.katId : 'alt:' + name;
    (gruppen[key] = gruppen[key] || { key, katId: da ? item.katId : null, name: titel ? titel(name, da) : name, geloescht: !da, items: [] }).items.push(item);
  });
  return Object.values(gruppen).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}
function serieKatName(item) { const kat = katById(item.katId); return kat ? kat.name : (item.category || ''); }

