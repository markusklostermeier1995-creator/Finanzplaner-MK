// ============================================================
// v5.1.0: JAHRE BEWUSST ANLEGEN
// ============================================================
// Ein Jahr gibt es, wenn es angelegt wurde (user.jahre[Jahr] = true) oder wenn schon etwas Eigenes darin steht.
// Nichts davon wird beim Start geschrieben: Sonst hätte jedes Gerät nach dem Update "eigene Änderungen" und der Abgleich sähe einen Konflikt.
// user.jahre[Jahr] = false: bewusst entfernt. Zählt nur gegen schwache Hinweise (Posten, die dort beginnen), nie gegen Beträge.
let jahreGesehen = {};   // je Benutzer: Jahre, die seit dem Start zu sehen waren
const jahrHeute = () => new Date().getFullYear();

// Steht im Jahr etwas, das nicht von selbst entsteht? Nur übernommene Fixkosten-Reihen zählen nicht, die legt schon das Ansehen eines Jahres an.
function jahrHatInhalt(y) {
  const u = allData.users[currentUser];
  return MONTHS.some((_, m) => {
    const md = (u.plan || {})[ymStr(y, m)];
    return !!md && (Object.values(md.posten || {}).some(Boolean) || Object.values(md.einnahmen || {}).some(Boolean) || !!md.notiz);
  }) || Object.values((u.einnahmenStandard || {})[y] || {}).some(Boolean)
    || serieJahrEigen('fixkosten', y) || serieJahrEigen('sparkonten', y) || jahrBuchungen(y) > 0;
}
function serieJahrEigen(kind, y) {
  const liste = (allData.users[currentUser][kind] || {})[y];
  if (!Array.isArray(liste)) return false;
  const kern = l => l.filter(it => it.scope !== 'from' || it.ov || serieNichtBeendet(it, y, 0)).map(it => cloudCanonical(Object.assign({}, it, { ov: !!it.ov }))).sort().join();
  // v5.2.0.1: Ein Jahr, das nur angesehen wurde, solange der Reihenwert fehlte, soll nicht plötzlich als angelegt gelten
  return kern(liste) !== kern(serienVorlage(kind, y)) && kern(liste) !== kern(serienVorlage(kind, y, true));
}
function jahrBuchungen(y) { return buchungenVon(currentUser).filter(b => b.datum.startsWith(y + '-')).length; }

// Alle Jahre des angemeldeten Benutzers, aufsteigend. Ohne jeden Inhalt (neuer Benutzer) das laufende Jahr.
function jahreListe() {
  const u = allData.users[currentUser];
  if (!u) return [];
  const merk = u.jahre || {}, gesehen = jahreGesehen[currentUser] || (jahreGesehen[currentUser] = new Set()), kandidaten = new Set();
  Object.keys(merk).forEach(y => { if (merk[y]) gesehen.add(Number(y)); });
  Object.keys(u.plan || {}).forEach(key => kandidaten.add(key.slice(0, 4)));
  ['einnahmenStandard', 'fixkosten', 'sparkonten'].forEach(f => Object.keys(u[f] || {}).forEach(y => kandidaten.add(y)));
  buchungenVon(currentUser).forEach(b => kandidaten.add(b.datum.slice(0, 4)));
  kandidaten.forEach(y => { if (/^\d{4}$/.test(y) && !gesehen.has(Number(y)) && jahrHatInhalt(Number(y))) gesehen.add(Number(y)); });
  getKategorien().forEach(k => k.posten.forEach(p => { const y = p.von && p.von.slice(0, 4); if (y && merk[y] !== false) gesehen.add(Number(y)); }));
  if (!gesehen.size) gesehen.add(jahrHeute());
  return [...gesehen].sort((a, b) => a - b);
}
// Vor dem Speichern: Wird der letzte Betrag eines Jahres gelöscht, soll das Jahr nicht verschwinden. Dann wird es als angelegt vermerkt.
function jahreFesthalten() {
  const u = currentUser && allData.users[currentUser];
  if (!u) return;
  jahreListe().filter(y => !(u.jahre || {})[y] && !jahrHatInhalt(y)).forEach(y => { u.jahre = Object.assign({}, u.jahre, { [y]: true }); });
}

// Die drei Knöpfe mit der Jahreszahl, sie öffnen "Deine Jahre" (v5.1.3, vorher Auswahllisten)
const JAHR_FELDER = ['yearSelect4a', 'yearFixkostenSelect', 'yearSparkontenSelect'];
function jahrFelderZeigen() {
  JAHR_FELDER.forEach(id => {
    const knopf = document.getElementById(id);
    knopf.value = knopf.textContent = currentYear;
    knopf.setAttribute('aria-label', 'Jahr ' + currentYear + ', Deine Jahre öffnen');
  });
}
function fuelleJahre(select) {
  if (!select) return;
  select.innerHTML = '';
  jahreListe().forEach(y => select.add(new Option(y, y)));
  select.value = currentYear;
}
// Nach Anmelden, Laden, Anlegen und Entfernen: gibt es das angezeigte Jahr nicht, zum letzten davor wechseln (sonst zum ersten)
function jahrAnzeigePruefen() {
  const jahre = jahreListe();
  if (!jahre.length) return;
  if (!jahre.includes(currentYear)) currentYear = jahre.filter(y => y < currentYear).pop() || jahre[0];
  jahrFelderZeigen();
  document.getElementById('monthSelect4a').value = currentMonth;
  inputsDirty = true;
}
// Der Wechsel gilt für alle drei Ansichten
function jahrOeffnen(y) {
  currentYear = y;
  jahrFelderZeigen();
  inputsDirty = true;   // sonst stünden in der Budgetplanung noch die Beträge des vorigen Jahres und würden im neuen gespeichert
  updateYearDisplay();
  const sichtbar = id => document.getElementById(id).classList.contains('active');
  if (sichtbar('tab1')) renderFixkosten(); else if (sichtbar('tab2')) renderSparkonten(); else renderInputs();
}
// Im neuen Kalenderjahr daran erinnern, solange es noch nicht angelegt ist
function jahrHinweisZeigen() {
  const box = document.getElementById('jahrHinweis'), heute = jahrHeute(), fehlt = !jahreListe().includes(heute);
  box.style.display = fehlt ? 'block' : 'none';
  box.innerHTML = fehlt ? '<div class="empty-hint-title">' + heute + ' ist noch nicht angelegt</div><div class="empty-hint-actions"><button type="button" class="btn-primary" onclick="openJahrModal(' + heute + ', new Date().getMonth())">📅 ' + heute + ' anlegen …</button></div>' : '';
}

// ---- ANLEGEN ----
let jahrZielMonat = 0;
// Beträge eines Monats für einen anderen: nur Posten, die dort gelten (v4.25.0). Galt im Quellmonat ein anderer Posten mit demselben Namen
// (z. B. je Monat neu angelegt), kommt der Betrag von dort.
function postenUebernahme(quelleJ, quelleM, zielJ, zielM) {
  const posten = {};
  getKategorien().forEach(kat => activePosten(kat, zielJ, zielM).forEach(pp => {
    const quelle = activePosten(kat, quelleJ, quelleM).find(q => q.name === pp.name);
    const betrag = quelle ? planBetrag(quelleJ, quelleM, quelle.id) : 0;
    if (betrag) posten[pp.id] = betrag;
  }));
  return posten;
}
// Fixkosten und Sparkonten des Quelljahres, die im neuen Jahr nicht von selbst gelten ("Nur 2027")
function einzelEintraege(kind, quelle, ziel) {
  const liste = (allData.users[currentUser][kind] || {})[quelle] || serienVorlage(kind, quelle), dabei = new Set(serienVorlage(kind, ziel).map(it => it.id));
  return liste.filter(it => !dabei.has(it.id) && (it.scope !== 'from' || ziel < quelle) && !(it.start && ziel < quelle) && serieAktiv(it, ziel, 0));
}
function jahrVorschau(quelle, ziel) {
  const v = { betraege: 0, fehlen: new Set(), einkommen: [], einzeln: [] };
  MONTHS.forEach((name, m) => {
    v.betraege += Object.keys(postenUebernahme(quelle, m, ziel, m)).length;
    getKategorien().forEach(kat => {
      const dort = activePosten(kat, ziel, m).map(p => p.name);
      activePosten(kat, quelle, m).forEach(p => { if (planBetrag(quelle, m, p.id) && !dort.includes(p.name)) v.fehlen.add(p.name); });
    });
    if (gehaltAbweichend(quelle, m)) v.einkommen.push(name);
  });
  ['fixkosten', 'sparkonten'].forEach(k => einzelEintraege(k, quelle, ziel).forEach(it => v.einzeln.push(it.name)));
  return v;
}
function openJahrModal(jahr, monat) {
  const jahre = jahreListe(), heute = jahrHeute(), wahl = document.getElementById('jahrNeu');
  const letztes = jahre[jahre.length - 1];
  if (!jahr) jahr = jahre.includes(heute) ? letztes + 1 : heute;
  jahrZielMonat = monat || 0;
  wahl.innerHTML = '';
  for (let y = Math.min(jahr, jahre[0] - 5, heute); y <= Math.max(jahr, letztes + 10, heute); y++) if (!jahre.includes(y)) wahl.add(new Option(y, y));
  wahl.value = jahr;
  document.getElementById('jahrMitEinkommen').checked = document.getElementById('jahrMitEinzelnen').checked = false;
  jahrNeuGewaehlt();
  document.getElementById('jahrModal').classList.add('active');
}
function closeJahrModal() { document.getElementById('jahrModal').classList.remove('active'); }
// Anderes Zieljahr: Alle Jahre stehen als Vorlage zur Wahl (v5.1.4). Vorgeschlagen wird das nächste frühere, in dem es etwas zu übernehmen gibt,
// sonst das nächste spätere. Gibt es nirgends etwas, das nächste Jahr davor, damit der Grund dabeisteht.
function jahrNeuGewaehlt() {
  const ziel = parseInt(document.getElementById('jahrNeu').value), feld = document.getElementById('jahrQuelle');
  const jahre = jahreListe(), mitWerten = jahre.filter(y => { const v = jahrVorschau(y, ziel); return v.betraege || v.einkommen.length || v.einzeln.length; });
  const naechstes = liste => liste.filter(y => y < ziel).pop() || liste[0];
  feld.innerHTML = '';
  jahre.forEach(y => feld.add(new Option(mitWerten.includes(y) ? 'Werte aus ' + y + ' übernehmen' : y + ' (nichts zu übernehmen)', y)));
  feld.add(new Option('Leer beginnen', ''));
  feld.value = naechstes(mitWerten) || naechstes(jahre);
  jahrVorschauZeigen();
}
function jahrVorschauZeigen() {
  const ziel = parseInt(document.getElementById('jahrNeu').value), quelle = parseInt(document.getElementById('jahrQuelle').value);
  const text = (id, t) => { document.getElementById(id).textContent = t; }, zeige = (id, an) => { document.getElementById(id).style.display = an ? 'flex' : 'none'; };
  const v = quelle ? jahrVorschau(quelle, ziel) : null, liste = [...new Set(v ? v.einzeln : [])];
  const reihen = ['fixkosten', 'sparkonten'].reduce((n, k) => n + serienVorlage(k, ziel).length, 0), standard = getStandardInfo(ziel).value;
  const ohneBetraege = v && !v.betraege && !v.fehlen.size;
  text('jahrInfoWerte', ohneBetraege
    ? 'In der Budgetplanung ' + quelle + ' stehen keine Beträge' + (v.einkommen.length || liste.length ? '. Übernehmen kannst du, was unten zum Ankreuzen steht.' : ', deshalb gibt es nichts zu übernehmen.')
    : v ? (v.betraege ? v.betraege + (v.betraege === 1 ? ' Betrag wird' : ' Beträge werden') + ' übernommen, jeder in denselben Monat.' : 'Keine Beträge zu übernehmen.') + (v.fehlen.size ? ' Nicht dabei, weil sie ' + ziel + ' nicht gelten: ' + [...v.fehlen].join(', ') + '.' : '')
    : 'Alle zwölf Monate beginnen ohne Beträge.');
  text('jahrInfoReihen', 'Von selbst gelten: ' + (reihen ? reihen + (reihen === 1 ? ' Eintrag' : ' Einträge') + ' aus Fixkosten und Sparkonten' : 'keine Fixkosten oder Sparkonten') + ', ' + (standard ? 'Gehalt ' + formatNum(standard) + ' € im Monat.' : 'noch kein Standard-Gehalt.'));
  zeige('jahrEinkommenZeile', v && v.einkommen.length);
  zeige('jahrEinzelnZeile', liste.length);
  if (v) {
    text('jahrEinkommenText', 'Auch abweichendes Gehalt: ' + v.einkommen.join(', '));
    text('jahrEinzelnText', 'Auch Fixkosten und Sparkonten, die nur für ' + quelle + ' eingetragen sind: ' + liste.join(', '));
  }
  text('jahrAnlegenKnopf', ziel + ' anlegen');
}
// Ohne Zeitstempel und Zufall: Legen zwei Geräte dasselbe Jahr gleich an, ist der Stand gleich und der Abgleich sieht keinen Konflikt
function jahrAnlegen(ziel, quelle, mitEinkommen, mitEinzelnen) {
  const u = allData.users[currentUser];
  let betraege = 0;
  ['fixkosten', 'sparkonten'].forEach(kind => {
    const einzeln = quelle && mitEinzelnen ? einzelEintraege(kind, quelle, ziel) : [];
    if (!u[kind]) u[kind] = {};
    ensureSerienForYear(kind, ziel);
    if (!einzeln.length) return;
    u[kind][ziel] = (u[kind][ziel] || []).concat(einzeln.map(it => {
      // v5.2.4: Nach vorn gilt der letzte Betrag des Jahres, zurück der erste
      const neu = Object.assign(serieUebertrag(it), { id: it.id + '-' + ziel }, ziel < quelle ? { betrag: it.betrag } : {});
      delete neu.scope; delete neu.von; delete neu.ov;
      return neu;
    }));
  });
  if (quelle) MONTHS.forEach((_, m) => {
    const posten = postenUebernahme(quelle, m, ziel, m), gehalt = mitEinkommen && gehaltAbweichend(quelle, m);   // v5.2.0: Zinsen, Dividenden und andere Erträge sind nicht planbar und bleiben im alten Jahr
    betraege += Object.keys(posten).length;
    if (Object.keys(posten).length) planMonatAnlegen(ziel, m).posten = posten;
    if (gehalt) setMonatsEinnahme(ziel, m, monatsEinnahme(quelle, m));
  });
  u.jahre = Object.assign({}, u.jahre, { [ziel]: true });
  return betraege;
}
function jahrAnlegenBestaetigt() {
  const ziel = parseInt(document.getElementById('jahrNeu').value), quelle = parseInt(document.getElementById('jahrQuelle').value) || null;
  closeJahrModal();
  if (jahreListe().includes(ziel)) return;
  const n = jahrAnlegen(ziel, quelle, document.getElementById('jahrMitEinkommen').checked, document.getElementById('jahrMitEinzelnen').checked);
  currentYear = ziel; currentMonth = jahrZielMonat;
  jahrNeuZeichnen();
  showSuccessMessage('✅ ' + ziel + ' angelegt' + (n ? ', ' + n + (n === 1 ? ' Betrag' : ' Beträge') + ' übernommen' : ''));
}
function jahrNeuZeichnen() {
  saveAllData();
  jahrAnzeigePruefen();
  updateYearDisplay();
  renderInputs(); renderFixkosten(); renderSparkonten(); updateSummary();
}

// ---- DEINE JAHRE: öffnen, entfernen (v5.1.3, das Entfernen war bis 5.1.1 in den Einstellungen) ----
function openJahrePop() { jahreListeZeigen(); document.getElementById('jahrePop').classList.add('active'); }
function closeJahrePop() { document.getElementById('jahrePop').classList.remove('active'); }
function jahrInhaltText(y) {
  const u = allData.users[currentUser], teile = [];
  const betraege = MONTHS.reduce((n, _, m) => n + Object.keys(planMonat(y, m).posten).length, 0);
  const eintraege = ['fixkosten', 'sparkonten'].reduce((n, k) => n + ((u[k] || {})[y] || serienVorlage(k, y)).length, 0);
  const einnahmen = MONTHS.reduce((n, _, m) => n + Object.keys(planMonat(y, m).einnahmen || {}).length, 0);   // v5.2.0
  if (betraege) teile.push(betraege + (betraege === 1 ? ' Betrag' : ' Beträge'));
  if (einnahmen) teile.push(einnahmen + (einnahmen === 1 ? ' Einnahme' : ' Einnahmen'));
  const notizen = MONTHS.filter((_, m) => planMonat(y, m).notiz).length;   // v5.2.2
  if (notizen) teile.push(notizen + (notizen === 1 ? ' Notiz' : ' Notizen'));
  if (eintraege) teile.push(eintraege + ' Fixkosten/Sparkonten');
  return teile.join(', ') || 'noch leer';
}
function jahreListeZeigen() {
  const jahre = jahreListe();
  document.getElementById('jahreListe').innerHTML = jahre.reverse().map(y => '<div class="jahr-zeile' + (y === currentYear ? ' offen' : '') + '"><button type="button" class="jahr-auf" onclick="closeJahrePop(); jahrOeffnen(' + y + ')"><strong>' + y + '</strong>' + jahrInhaltText(y) + (y === currentYear ? ' · geöffnet' : '') + '</button>'
    + (jahre.length > 1 || y !== jahrHeute() || jahrHatInhalt(y) ? '<button type="button" class="jahr-weg" onclick="jahrEntfernenFragen(' + y + ')" aria-label="' + y + ' entfernen" title="' + y + ' entfernen">🗑️</button>' : '') + '</div>').join('');
}
// v5.2.3: Auch das letzte Jahr lässt sich entfernen. Ganz ohne Jahr geht es nicht, deshalb beginnt danach das laufende Kalenderjahr leer, wie bei einem neuen Benutzer.
function jahrEntfernenFragen(y) {
  const n = jahrBuchungen(y);
  if (n) { cloudToast(y + ' hat ' + n + ' Buchung(en) und kann nicht entfernt werden.', true); return; }
  const heute = jahrHeute(), letztes = jahreListe().length < 2;
  const weg = () => { if (!jahreListe().includes(y)) return; jahrEntfernen(y); jahrNeuZeichnen(); jahreListeZeigen(); showSuccessMessage(letztes ? '✅ Neu begonnen, ' + currentYear + ' ist leer' : '✅ ' + y + ' entfernt'); };
  if (letztes) {
    const inhalt = jahrInhaltText(y);
    openCloudConfirm('Letztes Jahr entfernen und neu anfangen?', y + ' ist dein letztes Jahr' + (jahrHatInhalt(y) && inhalt !== 'noch leer' ? ' (' + inhalt + ')' : '') + '. Gelöscht werden alle Beträge, Einnahmen und Notizen, das Standard-Gehalt und alle Fixkosten und Sparkonten. Das lässt sich nicht zurücknehmen.\n\nDanach beginnst du mit einem leeren Jahr ' + heute + '. Kategorien, Posten, eigene Einnahmen-Namen und der Schnellrechner bleiben.\n\nTipp: Exportiere vorher, wenn du die Zahlen noch brauchst.',
      'Alles löschen', true, weg);
    return;
  }
  openCloudConfirm(y + ' entfernen?', 'Gelöscht werden alle zwölf Monate von ' + y + ' (' + jahrInhaltText(y) + ') und die Einnahmen dieses Jahres.\n\nAndere Jahre, Kategorien und Posten bleiben unverändert. Du kannst ' + y + ' später neu anlegen, die gelöschten Beträge kommen dabei nicht zurück.\n\nTipp: Exportiere vorher, wenn du sie noch brauchst.',
    y + ' entfernen', true, weg);
}
// Die Zahlen aller anderen Jahre bleiben gleich: Was sie von diesem Jahr erben (Fixkosten-Reihen, Standard-Einkommen), wird vorher bei ihnen eingetragen
function jahrEntfernen(y) {
  const u = allData.users[currentUser], jahre = jahreListe(), spaeter = jahre.filter(j => j > y);
  ['fixkosten', 'sparkonten'].forEach(kind => {
    spaeter.forEach(j => { ensureSerienForYear(kind, j); if (!u[kind][j]) u[kind][j] = []; });
    serienYears(kind).filter(j => !jahre.includes(j)).forEach(j => { delete u[kind][j]; });   // nur angesehene Jahre: entstehen bei Bedarf neu
  });
  // v5.2.0.1: Was spätere, noch nicht angelegte Jahre über dieses Jahr geerbt hätten, im letzten Jahr danach festhalten
  const letztes = spaeter[spaeter.length - 1], reihen = {};
  ['fixkosten', 'sparkonten'].forEach(kind => { reihen[kind] = letztes ? serienVorlage(kind, letztes + 1) : []; });
  const erbe = spaeter.find(j => getStandardInfo(j).from === y);
  if (erbe) setStandardEinnahme(erbe, getStandardInfo(erbe).value);
  MONTHS.forEach((_, m) => { delete (u.plan || {})[ymStr(y, m)]; });
  ['einnahmenStandard', 'fixkosten', 'sparkonten'].forEach(f => { if (u[f]) delete u[f][y]; });
  ['fixkosten', 'sparkonten'].forEach(kind => {
    Object.keys(reihenMerk(kind, y)).forEach(id => reihenMerkLoeschen(kind, y, id));
    const danach = letztes ? reihenStand(kind, letztes + 1) : {};
    reihen[kind].filter(it => cloudCanonical(danach[it.id]) !== cloudCanonical(it)).forEach(it => reiheMerken(kind, letztes, it));
  });
  // v5.2.3: War es das letzte Jahr, bleibt nichts, was ein neues Jahr erben könnte (auch nicht das Gehalt aus alten Ständen)
  if (jahre.length < 2) { u.fixkosten = {}; u.sparkonten = {}; u.einnahmenStandard = {}; delete u.reihen; delete u.income; }
  u.jahre = Object.assign({}, u.jahre, { [y]: false });
  jahreGesehen[currentUser].delete(y);
}
// Ist die Rückfrage zum Entfernen offen, schließt Escape nur diese (capture: vor deren eigenem Schließen)
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.getElementById('cloudConfirmModal').classList.contains('active')) { closeJahrModal(); closeJahrePop(); } }, true);

