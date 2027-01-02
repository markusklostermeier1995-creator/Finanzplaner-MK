// ===== v5.2.2: EINNAHMEN SELBST ANPASSEN =====
// Alles im Fenster "Einnahmen": Antippen ändert Name, Kategorie und Reihenfolge, dazu anlegen, ausblenden, löschen und die Notiz am Monat.
// Geschrieben wird user.einnahmen erst bei einer echten Änderung, nie beim Ansehen (sonst sähe der Abgleich auf jedem Gerät eigene Änderungen).
let einFenster = null;   // offenes Fenster: { art: 'neu' | 'posten' | 'kategorie' | 'weg', id, um, start }

const einHeute = () => currentYear * 12 + currentMonth;
const einMonat = k => MONTHS[k % 12] + ' ' + Math.floor(k / 12);
const einAllein = kat => kat.posten.length === 1 && kat.posten[0].name === kat.name;   // "Gehalt > Gehalt" nicht doppelt zeigen
// Ein Betrag verschwindet nie: Steht im Monat einer, ist der Posten auch nach dem Ausblenden zu sehen
const einSichtbar = p => p.id === EINNAHME_GEHALT || postenActiveIdx(p, einHeute()) || !!monatsEinnahme(currentYear, currentMonth, p.id);
function einFinde(liste, id) {
  for (const kat of liste) { const posten = kat.posten.find(p => p.id === id); if (posten) return { kat, posten }; }
  return {};
}
// Monate mit einem Betrag für diesen Posten, in allen Jahren
const einMonateMitBetrag = id => Object.keys(allData.users[currentUser].plan || {}).filter(key => ((allData.users[currentUser].plan[key] || {}).einnahmen || {})[id]).sort();
// Einziger Weg, die Liste zu ändern: fn bekommt eine eigene Kopie, leere Kategorien fallen weg
function einnahmenAendern(fn) {
  const liste = JSON.parse(JSON.stringify(einnahmenKategorien()));
  fn(liste);
  allData.users[currentUser].einnahmen = liste.filter(k => k.posten.length);
  einSpeichern();
}
function einSpeichern() {
  saveAllData();
  renderEinnahmen();
  updateSummary();
}

// ---- Teile des Fensters "Einnahmen" ----
function einZusatzHtml(versteckt) {
  return '<button type="button" class="ein-plus" data-ein-neu="1">+ Einnahme hinzufügen</button>'
    + (versteckt.length ? '<details class="ein-aus"><summary>▸ Ausgeblendet (' + versteckt.length + ')</summary>' + versteckt.map(p => '<div><span>' + esc(p.name) + '</span><button type="button" class="posten-link" data-ein-zeigen="' + esc(p.id) + '">Wieder zeigen</button></div>').join('') + '</details>' : '');
}
function einNotizZeigen() {
  document.getElementById('einNotizMonat').textContent = einMonat(einHeute());
  document.getElementById('einNotiz').value = planMonat(currentYear, currentMonth).notiz || '';
}
function setMonatsNotiz(y, m, text) {
  const t = text.trim();
  if (t) planMonatAnlegen(y, m).notiz = t; else delete planMonat(y, m).notiz;
}
function einNotizGeaendert(feld) {
  setMonatsNotiz(currentYear, currentMonth, feld.value);
  saveAllData();
  updateSummary();
}
document.getElementById('incomeModal').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (!d.einPosten && !d.einKategorie && !d.einNeu && !d.einZeigen) return;
  if (document.activeElement && document.activeElement !== b) document.activeElement.blur();   // Safari: offene Eingabe erst übernehmen
  if (d.einPosten) openEinnahmeModal('posten', d.einPosten);
  else if (d.einKategorie) openEinnahmeModal('kategorie', d.einKategorie);
  else if (d.einNeu) openEinnahmeModal('neu');
  else {
    const { posten } = einFinde(einnahmenKategorien(), d.einZeigen);
    if (!posten) return;
    einnahmenAendern(l => { delete einFinde(l, posten.id).posten.bis; });
    showSuccessMessage('„' + posten.name + '“ ist wieder da');
  }
});

// ---- Fenster für neue Einnahme, Posten und Kategorie ----
const einFeld = (id, text, innen) => '<div class="posten-feld" id="' + id + 'Box"><label for="' + id + '">' + esc(text) + '</label>' + innen + '<p class="posten-fehler" id="' + id + 'Fehler" role="alert"></p></div>';
const einText = (id, wert, platzhalter) => '<input type="text" id="' + id + '" maxlength="60" autocomplete="off" value="' + esc(wert) + '" placeholder="' + platzhalter + '" aria-describedby="' + id + 'Fehler">';
function einFehler(id, text) {
  const feld = document.getElementById(id);
  document.getElementById(id + 'Fehler').textContent = text;
  feld.setAttribute('aria-invalid', 'true');
  feld.focus();
}
function einInhalt(titel, unter, rumpf, knopf, rot) {
  const box = document.querySelector('#einnahmeModal .modal-content');
  box.innerHTML = '<div class="posten-oben"><div><h2 id="einnahmeModalTitel">' + esc(titel) + '</h2><p>' + esc(unter) + '</p></div><button type="button" class="posten-zu" onclick="closeEinnahmeModal()" aria-label="Schließen">✕</button></div>' + rumpf
    + '<div class="posten-fuss"><button type="button" onclick="closeEinnahmeModal()">Abbrechen</button><button type="button" class="' + (rot ? 'ein-loeschen' : 'btn-primary') + '" id="einOk" onclick="saveEinnahmeModal()">' + knopf + '</button></div>';
  document.getElementById('einnahmeModal').classList.add('active');
  box.scrollTop = 0;
  box.focus({ preventScroll: true });
}
const einWerte = () => [...document.querySelectorAll('#einnahmeModal input, #einnahmeModal select')].map(f => f.value).join('\n');
const einGeaendert = () => !!einFenster && (einFenster.um !== 0 || einWerte() !== einFenster.start);

// Reihenfolge: gezählt werden nur die Nachbarn, die im Monat zu sehen sind. Gespeichert wird mit "Speichern".
function einNachbarn() {
  const liste = einnahmenKategorien(), { kat } = einFenster.art === 'posten' ? einFinde(liste, einFenster.id) : { kat: liste.find(k => k.id === einFenster.id) };
  if (!kat) return [];
  return einFenster.art === 'posten' && !einAllein(kat) ? kat.posten.filter(p => einSichtbar(p) || p.id === einFenster.id).map(p => p.id) : liste.filter(k => k === kat || k.posten.some(einSichtbar)).map(k => k.id);
}
function einPlatz() {
  const ids = einNachbarn(), { kat } = einFenster.art === 'posten' ? einFinde(einnahmenKategorien(), einFenster.id) : {}, eigen = kat && einAllein(kat) ? kat.id : einFenster.id;
  return { ids, eigen, platz: ids.indexOf(eigen) };
}
function einReiheHtml() {
  return einNachbarn().length < 2 ? '' : '<div class="posten-feld" id="einReihe"><label>Reihenfolge: <span id="einPlatz"></span></label><div class="ein-reihe"><button type="button" onclick="einRuecken(-1)">↑ Nach oben</button><button type="button" onclick="einRuecken(1)">↓ Nach unten</button></div></div>';
}
function einRuecken(d) {
  einFenster.um += d;
  const host = document.getElementById('einReihe');
  if (!host) return;
  const { ids, platz } = einPlatz(), neu = platz + einFenster.um, knoepfe = host.querySelectorAll('button');
  document.getElementById('einPlatz').textContent = 'Platz ' + (neu + 1) + ' von ' + ids.length;
  knoepfe[0].disabled = neu <= 0;
  knoepfe[1].disabled = neu >= ids.length - 1;
}
// Setzt den Eintrag in der vollen Liste direkt vor oder hinter den sichtbaren Nachbarn, dessen Platz er einnimmt
function einVersetzen(liste, eigen, zielId, um) {
  const x = liste.splice(liste.findIndex(e => e.id === eigen), 1)[0], i = liste.findIndex(e => e.id === zielId);
  liste.splice(um > 0 ? i + 1 : i, 0, x);
}

function openEinnahmeModal(art, id = null) {
  const liste = einnahmenKategorien(), monat = einMonat(einHeute());
  einFenster = { art, id, um: 0, start: '' };
  if (art === 'kategorie') {
    const kat = liste.find(k => k.id === id);
    if (!kat) return;
    einInhalt(kat.name, 'Kategorie', einFeld('einName', 'Name', einText('einName', kat.name, '')) + einReiheHtml() + '<p class="ein-grund">Eine Kategorie verschwindet von selbst, wenn keine Einnahme mehr darin ist.</p>', 'Speichern');
  } else {
    const { kat, posten } = id ? einFinde(liste, id) : {}, neu = art === 'neu', gehalt = id === EINNAHME_GEHALT;
    if (!neu && !posten) return;
    const gewaehlt = neu ? liste.find(k => k.id === 'andere') || liste[0] : kat, ab = neu ? 0 : einAb(posten);
    einInhalt(neu ? '🆕 Neue Einnahme' : posten.name, neu ? monat : einAllein(kat) ? 'Einnahmen' : kat.name,
      einFeld('einName', 'Name', einText('einName', neu ? '' : posten.name, 'z. B. Nebenjob'))
      + (neu ? einFeld('einBetrag', 'Betrag im ' + monat, '<input type="text" id="einBetrag" class="posten-betrag" inputmode="decimal" autocomplete="off" placeholder="0,00" aria-describedby="einBetragFehler">') : '')
      + (gehalt ? '' : einFeld('einKat', 'Kategorie', '<select id="einKat" onchange="einKatGewaehlt()">' + liste.map(k => '<option value="' + esc(k.id) + '"' + (k === gewaehlt ? ' selected' : '') + '>' + esc(k.name) + '</option>').join('') + '<option value="+">+ Neue Kategorie …</option></select>')
        + einFeld('einKatNeu', 'Name der neuen Kategorie', einText('einKatNeu', '', 'z. B. Vermietung')))
      + (neu ? '<p class="posten-folge">Die Einnahme gibt es danach in jedem Monat. Der Betrag gilt nur im ' + monat + '.</p>'
        : einReiheHtml() + (gehalt ? '<p class="ein-grund">Das Gehalt hat einen Standard fürs Jahr. Es lässt sich umbenennen, aber nicht ausblenden oder löschen.</p>'
          : (postenActiveIdx(posten, ab) ? '<button type="button" class="posten-link" id="einAus" onclick="einAusblenden()">Ab ' + einMonat(ab) + ' ausblenden</button><p class="ein-grund">Frühere Monate und alle Beträge bleiben.</p>' : '')
            + '<button type="button" class="posten-link posten-rot" id="einWeg" onclick="einLoeschenFragen()">🗑️ Löschen</button>')), 'Speichern');
    if (!gehalt) document.getElementById('einKatNeuBox').hidden = true;
    if (neu) document.getElementById('einName').focus();
  }
  einRuecken(0);
  einFenster.start = einWerte();
}
function closeEinnahmeModal() {
  document.getElementById('einnahmeModal').classList.remove('active');
  einFenster = null;
}
function einKatGewaehlt() {
  const wert = document.getElementById('einKat').value, reihe = document.getElementById('einReihe');
  document.getElementById('einKatNeuBox').hidden = wert !== '+';
  if (wert === '+') document.getElementById('einKatNeu').focus();
  if (reihe) { einFenster.um = 0; einRuecken(0); reihe.hidden = wert !== einFinde(einnahmenKategorien(), einFenster.id).kat.id; }   // in der neuen Kategorie steht sie am Ende
}
// Erster Monat zum Ausblenden: der geöffnete, oder der nächste, wenn hier schon ein Betrag steht
const einAb = posten => einHeute() + (monatsEinnahme(currentYear, currentMonth, posten.id) ? 1 : 0);
function einAusblenden() {
  const id = einFenster.id, { posten } = einFinde(einnahmenKategorien(), id);
  if (!posten) return closeEinnahmeModal();
  const ab = einAb(posten);
  closeEinnahmeModal();
  einnahmenAendern(l => { einFinde(l, id).posten.bis = ymStr(Math.floor((ab - 1) / 12), (ab - 1) % 12); });
  showSuccessMessage('„' + posten.name + '“ ist ab ' + einMonat(ab) + ' ausgeblendet');
}
// Mit Beträgen erst nach einer Warnung, die Anzahl, Jahre und Summe nennt. Ohne Beträge geht nichts verloren.
function einLoeschenFragen() {
  const id = einFenster.id, { posten } = einFinde(einnahmenKategorien(), id), monate = einMonateMitBetrag(id);
  if (!posten) return closeEinnahmeModal();
  if (!monate.length) return einLoeschen(id);
  const jahre = [...new Set(monate.map(k => k.slice(0, 4)))], n = monate.length, plan = allData.users[currentUser].plan;
  const summe = aufCent(monate.reduce((s, k) => s + plan[k].einnahmen[id], 0));
  einFenster = { art: 'weg', id, um: 0, start: '' };
  einInhalt('„' + posten.name + '“ löschen?', 'In allen Monaten und Jahren',
    '<p class="ein-warnung" role="alert"><b>' + n + (n === 1 ? ' Betrag geht' : ' Beträge gehen') + ' verloren</b>, zusammen ' + esc(euro(summe)) + ', aus ' + (jahre.length > 1 ? jahre.slice(0, -1).join(', ') + ' und ' + jahre[jahre.length - 1] : jahre[0]) + '. Einnahmen und Saldo dieser Monate werden kleiner. Das lässt sich nicht zurücknehmen.</p>'
    + '<p class="ein-grund">Brauchst du die Einnahme nur künftig nicht mehr? Dann brich ab und nutze Ausblenden, so bleiben alle Beträge.</p>', 'Endgültig löschen', true);
  einFenster.start = einWerte();
}
function einLoeschen(id) {
  const { posten } = einFinde(einnahmenKategorien(), id), plan = allData.users[currentUser].plan || {};
  closeEinnahmeModal();
  if (!posten || id === EINNAHME_GEHALT) return;
  einnahmenAendern(l => {
    const { kat } = einFinde(l, id);
    kat.posten = kat.posten.filter(p => p.id !== id);
    Object.keys(plan).forEach(key => { const k = ymIdx(key); if (plan[key] && plan[key].einnahmen) setMonatsEinnahme(Math.floor(k / 12), k % 12, null, id); });
  });
  showSuccessMessage('„' + posten.name + '“ gelöscht');
}

function saveEinnahmeModal() {
  if (!einFenster) return;
  const { art, id, um } = einFenster, liste = einnahmenKategorien(), g = x => document.getElementById(x), gleich = (a, b) => postenKey(a) === postenKey(b);
  if (art === 'weg') return einLoeschen(id);
  document.querySelectorAll('#einnahmeModal .posten-fehler').forEach(f => { f.textContent = ''; });
  const name = g('einName').value.trim(), gibtEs = (x, wo) => '„' + x.name + '“ gibt es ' + wo + 'schon' + (x.posten || einSichtbar(x) ? '.' : ', gerade ausgeblendet.');
  if (!name) return einFehler('einName', 'Bitte einen Namen eingeben.');
  const katDoppelt = (text, ausser) => liste.find(k => k.id !== ausser && gleich(k.name, text));
  const { ids, eigen, platz } = art === 'neu' ? {} : einPlatz(), zielId = um ? ids[platz + um] : null;

  if (art === 'kategorie') {
    if (!liste.some(k => k.id === id)) return closeEinnahmeModal();
    const d = katDoppelt(name, id);
    if (d) return einFehler('einName', gibtEs(d, ''));
    einnahmenAendern(l => { l.find(k => k.id === id).name = name; if (zielId) einVersetzen(l, eigen, zielId, um); });
  } else {
    const { kat, posten } = art === 'posten' ? einFinde(liste, id) : {};
    if (art === 'posten' && !posten) return closeEinnahmeModal();
    const text = art === 'neu' ? g('einBetrag').value.trim() : '', betrag = betragLesen(text);
    if (art === 'neu' && (!text || betrag === null || betrag < 0)) return einFehler('einBetrag', 'Bitte einen Betrag eingeben, z. B. 47,80. 0 ist auch erlaubt.');
    const wahl = g('einKat') ? g('einKat').value : kat.id, katNeu = wahl === '+' ? g('einKatNeu').value.trim() : '', ziel = liste.find(k => k.id === wahl), bleibt = !!posten && ziel === kat;
    if (wahl === '+') {
      if (!katNeu) return einFehler('einKatNeu', 'Bitte einen Namen eingeben.');
      const d = katDoppelt(katNeu);
      if (d) return einFehler('einKatNeu', gibtEs(d, ''));
    } else if (!ziel) return closeEinnahmeModal();
    const doppelt = ziel && ziel.posten.find(p => p.id !== id && gleich(p.name, name));
    if (doppelt) return einFehler('einName', gibtEs(doppelt, 'in ' + ziel.name + ' '));
    const mitKat = bleibt && einAllein(kat), katGleich = mitKat && katDoppelt(name, kat.id);   // Kategorie und Posten heißen gleich und stehen als eine Zeile da
    if (katGleich) return einFehler('einName', gibtEs(katGleich, 'als Kategorie '));
    const neueId = posten ? id : generateId();
    einnahmenAendern(l => {
      const alt = posten ? einFinde(l, id) : {}, eintrag = posten ? alt.posten : { id: neueId, name };
      let neuKat = l.find(k => k.id === wahl);
      if (!neuKat) { neuKat = { id: generateId(), name: katNeu, posten: [] }; l.push(neuKat); }
      eintrag.name = name;
      if (mitKat) neuKat.name = name;
      if (!bleibt) {
        if (alt.kat) alt.kat.posten = alt.kat.posten.filter(p => p !== eintrag);
        neuKat.posten.push(eintrag);
      } else if (zielId) einVersetzen(mitKat ? l : neuKat.posten, eigen, zielId, um);
      if (!posten) setMonatsEinnahme(currentYear, currentMonth, betrag, neueId);
    });
  }
  closeEinnahmeModal();
  showSuccessMessage('✅ Gespeichert');
}
document.getElementById('einnahmeModal').addEventListener('input', e => {
  const f = document.getElementById(e.target.id + 'Fehler');
  if (f) { f.textContent = ''; e.target.removeAttribute('aria-invalid'); }
});
// Escape schließt nur dieses Fenster, Enter speichert. Gelöscht wird nie mit Enter aus einem Feld heraus.
document.addEventListener('keydown', e => {
  if (!document.getElementById('einnahmeModal').classList.contains('active')) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); closeEinnahmeModal(); }
  else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); saveEinnahmeModal(); }
}, true);
