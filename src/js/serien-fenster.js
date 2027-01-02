// ===== v5.2.4: FENSTER FÜR FIXKOSTEN UND SPARKONTEN =====
// Ein Ablauf für beide Fenster, aus den Tabs und aus der Budgetplanung. Der Betrag gilt "nur im Juni 2027" oder "dauerhaft ab Juni 2027",
// bei Jahresausgaben "nur 2027" oder "dauerhaft ab 2027". Name, Kategorie und Enddatum gelten immer in allen Jahren.
const SERIE_FENSTER = {
  fixkosten: { modal: 'fixkostenModal', pre: 'modal', bis: 'modalBis', idx: 'currentFixkostenIdx', tag: 'ausgaben', gruppe: 'fix', neu: '🆕 Neue Fixkosten', zu: () => closeFixkostenModal() },
  sparkonten: { modal: 'sparkontenModal', pre: 'sparkontenModal', bis: 'sparkontenBis', idx: 'currentSparkontenIdx', tag: 'sparen', gruppe: 'spar', neu: '🆕 Neues Sparkonto', zu: () => closeSparkontenModal() },
};
let serieOffen = null;   // { kind, id (null = neu), nur, gewaehlt, getippt, zurueck (Kategorie der Budgetplanung oder null) }

const serieFeld = name => document.getElementById(SERIE_FENSTER[serieOffen.kind].pre + name);
const serieTeil = wahl => serieFeld('Zeit').querySelector(wahl);
const serieMonat = k => MONTHS[k % 12] + ' ' + Math.floor(k / 12);
const serieEuro = b => '€' + formatNum(b);

// ---- LESEN (schreibt nie) ----
function serieLesen(kind, y, id) { return ((allData.users[currentUser][kind] || {})[y] || serienVorlage(kind, y)).find(i => i.id === id); }
// Die Einträge in den angelegten Jahren ab dem geöffneten
function serieVerlauf(kind, id) { return jahreListe().concat(currentYear).filter((y, i, l) => y >= currentYear && l.indexOf(y) === i).sort((a, b) => a - b).map(y => ({ y, it: serieLesen(kind, y, id) })).filter(x => x.it); }
// Änderungen ab Januar des geöffneten Jahres: { k, betrag, art: 'beginn' | 'ab' | 'nur' }
function serieAenderungen(verlauf) {
  const l = [];
  let vorher = null;
  verlauf.forEach(({ y, it }) => {
    for (let m = 0; m < 12; m++) {
      if (it.type === 'jahresausgabe' || !serieAktiv(it, y, m)) continue;
      const k = y * 12 + m, b = serieCent(serieStufe(it, m));
      if (vorher === null) l.push({ k, betrag: b, art: 'beginn', start: it.start === ymStr(y, m) }); else if (b !== vorher) l.push({ k, betrag: b, art: 'ab', vorher });
      if ((it.nurMonat || {})[m + 1] !== undefined) l.push({ k, betrag: serieCent(it.nurMonat[m + 1]), art: 'nur' });
      vorher = b;
    }
  });
  return l;
}
// Zeile im Tab: was sich ab dem geöffneten Monat noch ändert
function serieVorschauHtml(kind, item) {
  if (item.type === 'jahresausgabe') return '';
  const heute = currentYear * 12 + currentMonth, l = serieAenderungen(item.scope === 'from' ? serieVerlauf(kind, item.id) : [{ y: currentYear, it: item }]);
  const t = l.filter(a => a.art === 'nur' ? a.k >= heute : a.k > heute).map(a => a.art === 'beginn' ? 'beginnt ' + serieMonat(a.k) : a.art + ' ' + serieMonat(a.k) + ': ' + serieEuro(a.betrag));
  return t.length ? '<div class="serie-zeile">' + t.slice(0, 2).join(' · ') + (t.length > 2 ? ' · …' : '') + '</div>' : '';
}

// ---- ÖFFNEN UND SCHLIESSEN ----
function addFixkosten() { openFixkostenModal(-1, true); }
function addSparkonten() { openSparkontenModal(-1, true); }
function openFixkostenModal(idx, isNew = false) { serieFensterOeffnen('fixkosten', idx, isNew); }
function openSparkontenModal(idx, isNew = false) { serieFensterOeffnen('sparkonten', idx, isNew); }
function closeFixkostenModal() { serieFensterSchliessen('fixkosten'); }
function closeSparkontenModal() { serieFensterSchliessen('sparkonten'); }
function saveFixkostenFromModal() { serieFensterSpeichern('fixkosten'); }
function saveSparkontenFromModal() { serieFensterSpeichern('sparkonten'); }
// Aus dem Kategorie-Fenster der Budgetplanung, danach geht es dorthin zurück
function katEditSerie(kind, id) {
  if (activeKatIdx === null) return;
  const zurueck = activeKatIdx;
  closeKatModal();   // Eingaben sichern, Felder zurück in die Card
  serieFensterOeffnen(kind, serienList(kind).findIndex(i => i.id === id), false, zurueck);
}

function serieFensterOeffnen(kind, idx, isNew, zurueck = null) {
  const art = SERIE_FENSTER[kind], it = isNew ? null : serienList(kind)[idx];
  if (!isNew && !it) return;
  window[art.idx] = idx;
  serieOffen = { kind, id: it ? it.id : null, nur: zurueck !== null, gewaehlt: false, getippt: false, zurueck };
  const kategorie = serieFeld('Category');
  kategorie.innerHTML = '<option value="">-- Kategorie wählen --</option>';
  getKategorien().filter(kat => kat.tag === art.tag).forEach(kat => kategorie.add(new Option(kat.name, kat.id)));
  if (it && katById(it.katId) && kategorie.value !== it.katId && ![...kategorie.options].some(o => o.value === it.katId)) kategorie.add(new Option(katById(it.katId).name, it.katId));
  serieFeld('Title').textContent = it ? it.name : art.neu;
  serieFeld('Type').value = it && it.type || 'monatsausgabe';
  kategorie.value = it && it.katId || '';
  serieFeld('Name').value = it ? it.name || '' : '';
  fillBisFields(art.bis + 'Monat', art.bis + 'Jahr', it);

  const host = serieFeld('Zeit');
  host.innerHTML = '<p class="serie-frage" data-teil="wann"></p><div class="serie-wann"><select data-teil="monat" aria-label="Monat"></select><select data-teil="jahr" aria-label="Jahr"></select></div>'
    + '<p class="serie-frage">Wie lange gilt der Betrag?</p><div class="serie-wahl" role="radiogroup" aria-label="Wie lange gilt der Betrag?"><button type="button" role="radio" data-teil="nur"><strong></strong><span></span></button><button type="button" role="radio" data-teil="ab"><strong></strong><span></span></button></div>'
    + '<p class="posten-folge" aria-live="polite"></p><div class="serie-verlauf"></div><button type="button" class="posten-link serie-mehr">Name, Kategorie, Typ oder Enddatum ändern ›</button>';
  const monat = serieTeil('[data-teil=monat]'), jahr = serieTeil('[data-teil=jahr]');
  MONTHS.forEach((n, i) => monat.add(new Option(n, i)));
  (it && it.scope === 'from' ? serieVerlauf(kind, it.id).map(x => x.y) : [currentYear]).forEach(y => jahr.add(new Option(y, y)));
  // Vorgewählt ist der geöffnete Monat; gibt es den Eintrag dort nicht, der nächste, in dem er zählt
  let m = currentMonth;
  if (it && !serieAktiv(it, currentYear, m)) { const aktiv = MONTHS.map((_, i) => i).filter(i => serieAktiv(it, currentYear, i)); if (aktiv.length) m = aktiv.find(i => i > m) ?? aktiv[aktiv.length - 1]; }
  monat.value = m; jahr.value = currentYear;
  monat.onchange = jahr.onchange = serieFeld('Type').onchange = serieVorgabe;
  serieFeld('Betrag').oninput = () => { serieOffen.getippt = true; serieFensterZeigen(); };
  ['nur', 'ab'].forEach(w => { serieTeil('[data-teil=' + w + ']').onclick = () => { serieOffen.nur = w === 'nur'; serieOffen.gewaehlt = true; serieFensterZeigen(); }; });
  serieTeil('.serie-mehr').onclick = () => { serieMehrZeigen(true); serieFeld('Name').focus(); };
  serieFeld('Betrag').value = '';
  serieMehrZeigen(!it);
  serieVorgabe();

  const modal = document.getElementById(art.modal);
  modal.classList.add('active');
  modal.firstElementChild.scrollTop = 0;
  if (!it) serieFeld('Name').focus();   // beim Bearbeiten springt am iPhone nicht gleich die Tastatur auf
}
function serieMehrZeigen(an) {
  const bis = document.getElementById(SERIE_FENSTER[serieOffen.kind].bis + 'Monat').parentElement.parentElement;
  ['Type', 'Category', 'Name'].forEach(n => { serieFeld(n).parentElement.hidden = !an; });
  bis.hidden = !an;
  serieTeil('.serie-mehr').hidden = an;
}
// Ein Jahr ohne Monat wäre kein Enddatum: Dann gilt der Dezember, so wie es danach auch im Feld steht
function serieFensterBis(feld) {
  const art = SERIE_FENSTER[serieOffen.kind], monat = document.getElementById(art.bis + 'Monat');
  if (feld.id === art.bis + 'Jahr' && !monat.value) monat.value = '12';
  serieFensterZeigen();
}
function serieFensterSchliessen(kind) {
  const art = SERIE_FENSTER[kind];
  document.getElementById(art.modal).classList.remove('active');
  window[art.idx] = null;
  if (!serieOffen || serieOffen.kind !== kind) return;
  const zurueck = serieOffen.zurueck;
  serieOffen = null;
  if (zurueck !== null && getKategorien()[zurueck]) openKatModal(zurueck);
}
// Escape schließt nur dieses Fenster, nicht gleich die Kategorie, zu der es zurückgeht
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !serieOffen) return;
  e.stopImmediatePropagation();
  serieFensterSchliessen(serieOffen.kind);
}, true);

// ---- WAS GERADE EINGESTELLT IST ----
function serieEingabe() {
  const { kind, id, nur, gewaehlt, getippt } = serieOffen, art = SERIE_FENSTER[kind];
  const y = parseInt(serieTeil('[data-teil=jahr]').value), typ = serieFeld('Type').value, it = id && serieLesen(kind, y, id), typNeu = !!it && it.type !== typ && !(typ === 'monatsausgabe' && !it.type);
  const jahrlich = typ === 'jahresausgabe' || typNeu, m = jahrlich ? 0 : parseInt(serieTeil('[data-teil=monat]').value), text = serieFeld('Betrag').value;
  const betrag = text === '' || isNaN(parseFloat(text)) ? null : serieCent(text), bis = !id && nur && !jahrlich ? ymStr(y, m) : bisFromModal(art.bis + 'Monat', art.bis + 'Jahr');
  const alt = it ? serieBetrag(it, m) : null, frueher = !!it && !jahrlich && !!it.start && ymStr(y, m) < it.start;
  // Wer "Dauerhaft" antippt, will einen Eintrag fortsetzen, der nur in einem Jahr steht
  const fortsetzen = !!it && it.scope !== 'from' && !nur, anders = !!it && (typNeu || frueher || (getippt && betrag !== null && betrag !== serieCent(alt)) || (!nur && gewaehlt && (it.ov || (!jahrlich && (it.nurMonat || {})[m + 1] !== undefined))));
  return { kind, id, it, y, m, typ, typNeu, jahrlich, betrag, bis, alt, nur, frueher, anders, fortsetzen: fortsetzen && (anders || gewaehlt) };
}
const serieZeit = e => e.jahrlich ? String(e.y) : serieMonat(e.y * 12 + e.m);
const serieImZeit = e => (e.jahrlich ? '' : 'im ') + serieZeit(e);
// Anderer Monat, anderes Jahr oder anderer Typ: der Betrag von dort, solange nichts eingetippt ist
function serieVorgabe() {
  if (serieOffen.id && !serieOffen.getippt) { const e = serieEingabe(); serieFeld('Betrag').value = serieCent(e.alt); }
  serieFensterZeigen();
}
// Trägt den Betrag ein. Name, Kategorie und Enddatum stehen dann schon.
function serieBetragEintragen(e) {
  if (e.jahrlich) {
    const jetzt = currentYear;
    currentYear = e.y;   // serienSaveItem() arbeitet im geöffneten Jahr
    try { const liste = serienList(e.kind), i = liste.findIndex(x => x.id === e.id); serienSaveItem(e.kind, i, Object.assign({}, serieOhneMonate(liste[i]), { type: e.typ, betrag: e.betrag }), e.nur ? 'year' : 'from'); } finally { currentYear = jetzt; }
    return;
  }
  if (e.fortsetzen) serieFortsetzen(e.kind, e.y, e.id);
  if (!e.anders) return;
  if (e.nur) { serieNurSetzen(e.kind, e.y, e.m, e.id, e.betrag); return; }
  serieNurSetzen(e.kind, e.y, e.m, e.id, null);
  serieStufeSetzen(e.kind, e.y, e.m, e.id, e.betrag);
}
function serieOhneMonate(item) { const neu = Object.assign({}, item); delete neu.stufen; delete neu.nurMonat; return neu; }
// Führt eine Änderung zur Probe aus und nimmt sie zurück
function serieProbe(aendern, lesen) {
  const u = allData.users[currentUser], felder = ['fixkosten', 'sparkonten', 'reihen', 'serienEnde'], vorher = felder.map(f => [f, u[f], u[f] === undefined]);
  felder.forEach(f => { if (u[f] !== undefined) u[f] = JSON.parse(JSON.stringify(u[f])); });
  try { aendern(); return lesen(); } finally { vorher.forEach(([f, wert, fehlte]) => { if (fehlte) delete u[f]; else u[f] = wert; }); }
}

// ---- ANZEIGEN ----
function serieFolge(e) {
  const s = [], zeit = serieZeit(e), imZeit = serieImZeit(e);
  if (e.betrag === null) return e.id ? 'Bitte einen Betrag eingeben. 0 heißt: In dieser Zeit wird nichts gezahlt.' : 'Gib den Betrag ein und wähle, wann er beginnt.';
  const b = serieEuro(e.betrag);
  if (!e.id) return b + (e.nur ? ' gilt nur ' + imZeit + '.' : ' gilt ab ' + zeit + '.' + (e.m ? ' Davor zählt der Eintrag nicht.' : ''));
  const nurDiesesJahr = e.it.scope !== 'from';
  if (!e.anders) {
    s.push('Der Betrag bleibt: ' + b + ' ' + imZeit + '.');
    if (nurDiesesJahr) s.push(e.fortsetzen ? 'Der Eintrag läuft dann auch nach ' + e.y + ' weiter.' : 'Der Eintrag steht nur in ' + e.y + '. Soll er danach weiterlaufen, tippe auf „Dauerhaft“.');
    return s.join(' ');
  }
  if (e.frueher && e.nur) return 'Der Eintrag beginnt erst im ' + serieMonat(ymIdx(e.it.start)) + '. Wähle „Dauerhaft“, wenn er früher beginnen soll.';
  if (serieVorbei(e)) return 'Der Eintrag endet vorher. Ändere zuerst das Enddatum.';
  if (e.nur) {
    s.push(b + ' gilt nur ' + imZeit + '.');
    const y = e.jahrlich || e.m === 11 ? e.y + 1 : e.y, m = e.jahrlich ? 0 : (e.m + 1) % 12, danach = y > e.y && nurDiesesJahr ? null : serieLesen(e.kind, y, e.id);
    if (danach && serieAktiv(danach, y, m)) s.push('Danach gilt wieder ' + serieEuro(serieBetrag(danach, m)) + (e.typNeu ? (danach.type === 'jahresausgabe' ? ' im Jahr' : ' im Monat') : '') + '.');
    return s.join(' ');
  }
  // Erst ausprobieren, dann sagen, bis wann der Betrag wirklich reicht
  const k0 = e.y * 12 + e.m, verlauf = serieProbe(() => serieBetragEintragen(e), () => serieVerlauf(e.kind, e.id).filter(x => x.y >= e.y));
  let ende = null; const einzeln = [];
  verlauf.forEach(({ y, it }) => { for (let m = 0; m < 12; m++) {
    const k = y * 12 + m;
    if (ende || k <= k0 || !serieAktiv(it, y, m)) continue;
    if (serieCent(serieStufe(it, m)) !== e.betrag || (it.type || 'monatsausgabe') !== e.typ) ende = { k, it, m }; else if (e.typ !== 'jahresausgabe' && (it.nurMonat || {})[m + 1] !== undefined) einzeln.push(k);
  } });
  const zeitK = k => e.jahrlich ? String(Math.floor(k / 12)) : serieMonat(k);
  s.push(b + ' gilt ab ' + zeit + (ende ? ' bis ' + zeitK(ende.k - 1) + '. Danach bleibt es bei ' + serieEuro(serieStufe(ende.it, ende.m)) : '') + '.');
  if (!e.frueher && (e.m || serieLesen(e.kind, e.y - 1, e.id))) s.push('Bis ' + zeitK(k0 - 1) + ' bleibt alles, wie es ist.');
  if (einzeln.length) s.push(einzeln.slice(0, 2).map(serieMonat).join(' und ') + (einzeln.length > 2 ? ' und weitere' : '') + (einzeln.length === 1 ? ' behält seinen' : ' behalten ihren') + ' eigenen Betrag.');
  if (e.fortsetzen) s.push('Der Eintrag läuft dann auch nach ' + e.y + ' weiter.');
  return s.join(' ');
}
function serieVorbei(e) { return !!e.bis && !serieNichtBeendet({ bis: e.bis }, e.y, e.m); }
function serieFensterZeigen() {
  const e = serieEingabe(), zeit = serieZeit(e), art = SERIE_FENSTER[e.kind];
  serieTeil('[data-teil=monat]').hidden = e.jahrlich;
  serieTeil('[data-teil=wann]').textContent = !e.id ? 'Ab wann?' : e.jahrlich ? 'Welches Jahr?' : 'Welcher Monat?';
  const knopf = (w, titel, text, an) => { const k = serieTeil('[data-teil=' + w + ']'); k.children[0].textContent = titel; k.children[1].textContent = text; k.setAttribute('aria-checked', String(an)); };
  knopf('nur', 'Nur ' + serieImZeit(e), e.id ? 'Einmalig anders, danach wieder wie vorher' : 'Einmalig', e.nur);
  knopf('ab', 'Dauerhaft ab ' + zeit, e.id ? 'Zum Beispiel nach einer Erhöhung' : (e.jahrlich ? 'Jedes Jahr' : 'Jeden Monat') + ', bis du etwas änderst', !e.nur);
  serieTeil('.posten-folge').textContent = serieFolge(e);
  // Ein neuer Eintrag für einen einzigen Monat braucht kein Enddatum
  if (!e.id) document.getElementById(art.bis + 'Monat').parentElement.parentElement.hidden = e.nur && !e.jahrlich;
  const host = serieTeil('.serie-verlauf'), l = e.id && !e.jahrlich ? serieAenderungen(serieVerlauf(e.kind, e.id)) : [];
  host.innerHTML = l.length < 2 ? '' : '<b>Schon eingetragen</b>' + l.map((a, i) => {
    const text = (a.art === 'beginn' ? (a.start ? 'ab ' + serieMonat(a.k) : 'bisher') : a.art + ' ' + serieMonat(a.k)) + ': ' + serieEuro(a.betrag);
    return '<div><span>' + text + '</span>' + (a.art === 'beginn' ? '' : '<button type="button" data-weg="' + i + '" aria-label="' + text + ' entfernen">✕</button>') + '</div>';
  }).join('');
  host.querySelectorAll('[data-weg]').forEach(k => { k.onclick = () => {
    const a = l[k.dataset.weg], y = Math.floor(a.k / 12), m = a.k % 12;
    if (a.art === 'nur') serieNurSetzen(e.kind, y, m, e.id, null); else serieStufeSetzen(e.kind, y, m, e.id, a.vorher);
    saveAllData();
    serieNeuZeichnen();
    serieVorgabe();
  }; });
}
function serieNeuZeichnen() {
  renderFixkosten(); renderSparkonten();
  inputsDirty = true;
  renderInputs();
  buildInputCache();
  updateSummary();
}

// ---- SPEICHERN ----
function serieFensterSpeichern(kind) {
  if (!serieOffen || serieOffen.kind !== kind) return;
  const e = serieEingabe(), name = serieFeld('Name').value.trim(), katId = serieFeld('Category').value;
  const fehler = (feld, text) => {
    if (feld.closest('[hidden]')) serieMehrZeigen(true);
    feld.style.border = '2px solid #dc2626';
    feld.focus();
    cloudToast(text, true);
    setTimeout(() => { feld.style.border = ''; }, 3000);
  };
  if (!name) return fehler(serieFeld('Name'), 'Bitte einen Namen eingeben');
  if (!katById(katId)) return fehler(serieFeld('Category'), 'Bitte eine Kategorie wählen');
  if (e.betrag === null || e.betrag < 0 || (!e.id && !e.betrag)) return fehler(serieFeld('Betrag'), e.betrag < 0 ? 'Der Betrag darf nicht negativ sein' : 'Bitte einen Betrag eingeben');
  const monatBis = document.getElementById(SERIE_FENSTER[kind].bis + 'Monat'), beginn = e.id ? e.it.start || '' : e.jahrlich ? '' : ymStr(e.y, e.m);
  if (e.bis && beginn && !e.frueher && e.bis < beginn) return fehler(monatBis, 'Das Enddatum liegt vor dem Beginn');
  if (e.id && e.anders && !e.jahrlich && serieVorbei(e)) return fehler(monatBis, 'Der Eintrag endet vorher. Bitte zuerst das Enddatum ändern');
  if (e.frueher && e.nur) return fehler(serieTeil('[data-teil=monat]'), 'Der Eintrag beginnt erst später');

  if (!e.id) {
    const neu = { type: e.typ, katId, name, betrag: e.betrag, bis: e.bis };
    if (!e.jahrlich && (e.m || e.nur)) neu.start = ymStr(e.y, e.m);
    serienSaveItem(kind, -1, neu, e.nur ? 'year' : 'from');
    e.id = serienList(kind).slice(-1)[0].id;
  } else {
    const liste = serienList(kind), i = liste.findIndex(x => x.id === e.id), alt = liste[i], neu = Object.assign({}, alt, { name, katId, bis: e.bis });
    if (neu.katId !== alt.katId) neu.category = undefined;
    if (serieTeileGeaendert(alt, neu).length) serienSaveItem(kind, i, neu, alt.scope === 'from' ? 'all' : 'year');
    if (e.anders || e.fortsetzen) serieBetragEintragen(e);
  }
  const zurueck = serieOffen.zurueck, gruppe = gruppenId(SERIE_FENSTER[kind].gruppe, { katId }), feldId = (kind === 'fixkosten' ? 'fix_' : 'spar_') + e.id;
  saveAllData();
  serieOffen.zurueck = null;   // erst neu zeichnen, dann zurück in die Kategorie
  SERIE_FENSTER[kind].zu();
  serieNeuZeichnen();
  if (zurueck === null) {
    (kind === 'fixkosten' ? showFixkostenSuccessMessage : showSparkontenSuccessMessage)(`✓ "${name}" erfolgreich gespeichert!`);
    // Gruppe des gespeicherten Eintrags wieder aufklappen
    setTimeout(() => { const inhalt = document.getElementById(gruppe); if (inhalt) { inhalt.classList.add('active'); inhalt.previousElementSibling.classList.add('active'); } }, 100);
    return;
  }
  openKatModal(zurueck);
  const feld = document.getElementById(feldId), box = feld && feld.closest('#katModal .subcategory-box');
  if (box) { box.classList.add('posten-neu'); box.scrollIntoView({ block: 'nearest' }); }
  showSuccessMessage('✅ Gespeichert');
}
