// ---- POSTEN VERWALTUNG ----
let currentPostenKatId = null;
let currentPostenId = null;
let postenReturnKatIdx = null;   // v4.24.0: Kategorie der Budgetplanung, die danach wieder geoeffnet wird
let postenDeleteCtx = null;      // v4.25.0: Monat/Jahr, in dem geloescht wurde

// v4.25.0: Geltungsbereich von Posten. von/bis als 'YYYY-MM' (fehlt = unbegrenzt), aus = einzelne ausgenommene Monate.
// Posten ohne diese Felder (aeltere Daten) gelten wie bisher in allen Monaten.
const POSTEN_MIN_IDX = 2000 * 12, POSTEN_MAX_IDX = 2100 * 12 + 11;
function ymIdx(str) {
  if (!str) return null;
  const a = String(str).split('-'); const y = parseInt(a[0]), m = parseInt(a[1]) - 1;
  return (isNaN(y) || isNaN(m)) ? null : y * 12 + m;
}
function ymStr(y, m) { return y + '-' + String(m + 1).padStart(2, '0'); }
function postenActiveIdx(p, k) {
  const v = ymIdx(p.von), b = ymIdx(p.bis);
  if (v !== null && k < v) return false;
  if (b !== null && k > b) return false;
  if (p.aus && p.aus.length && p.aus.some(x => ymIdx(x) === k)) return false;
  return true;
}
function postenActive(p, y, m) { return postenActiveIdx(p, y * 12 + m); }
function activePosten(kat, y, m) {
  if (y === undefined) { y = currentYear; m = currentMonth; }
  return kat.posten.filter(p => postenActive(p, y, m));
}
function postenOverlap(a, b) {
  const lo = Math.max(POSTEN_MIN_IDX, ymIdx(a.von) === null ? -1e9 : ymIdx(a.von), ymIdx(b.von) === null ? -1e9 : ymIdx(b.von));
  const hi = Math.min(POSTEN_MAX_IDX, ymIdx(a.bis) === null ? 1e9 : ymIdx(a.bis), ymIdx(b.bis) === null ? 1e9 : ymIdx(b.bis));
  for (let k = lo; k <= hi; k++) if (postenActiveIdx(a, k) && postenActiveIdx(b, k)) return true;
  return false;
}
function postenRangeText(p) {
  const f = x => { const i = ymIdx(x); return MONTHS[i % 12] + ' ' + Math.floor(i / 12); };
  let t;
  if (p.von && p.bis) t = (p.von === p.bis) ? f(p.von) : f(p.von) + ' bis ' + f(p.bis);
  else if (p.von) t = 'ab ' + f(p.von);
  else if (p.bis) t = 'bis ' + f(p.bis);
  else t = 'alle Monate';
  if (p.aus && p.aus.length) t += ', mit Lücken';
  return t;
}
function postenHasRange(p) { return !!(p.von || p.bis || (p.aus && p.aus.length)); }
function normalizePosten(p) {
  if (!p.aus) return;
  const lo = ymIdx(p.von), hi = ymIdx(p.bis), seen = {};
  p.aus = p.aus.filter(x => { const i = ymIdx(x); if (i === null || seen[x]) return false; seen[x] = 1; return (lo === null || i >= lo) && (hi === null || i <= hi); });
  if (!p.aus.length) delete p.aus;
}
function postenIsEmpty(p) {
  const lo = ymIdx(p.von), hi = ymIdx(p.bis);
  if (lo === null || hi === null) return false;
  if (lo > hi) return true;
  for (let k = lo; k <= hi && k - lo < 2400; k++) if (postenActiveIdx(p, k)) return false;
  return true;
}
// Betraege eines Postens in den Monaten loeschen, in denen er (vor der Aenderung) galt und pred(k) zutrifft
function deletePostenAmounts(user, p, pred) {
  Object.keys(user.plan || {}).forEach(key => {
    const k = ymIdx(key);
    if (pred(k) && postenActiveIdx(p, k)) delete user.plan[key].posten[p.id];
  });
}

function fillPostenScopeSelects() {
  const vm = document.getElementById('postenVonMonth'), bm = document.getElementById('postenBisMonth');
  const vy = document.getElementById('postenVonYear'), by = document.getElementById('postenBisYear');
  if (!vm) return;
  if (!vm.options.length) {
    MONTHS.forEach((m, i) => { vm.add(new Option(m, i)); bm.add(new Option(m, i)); });
    bm.insertBefore(new Option('unbegrenzt', ''), bm.firstChild);
  }
  // Zeitraum darf über die angelegten Jahre hinausgehen (v5.1.0: jedes Mal neu, weil Jahre dazukommen können)
  const years = []; for (let y = Math.min(2024, currentYear); y <= Math.max(2050, currentYear); y++) years.push(y);
  vy.innerHTML = by.innerHTML = '';
  years.forEach(y => { vy.add(new Option(y, y)); by.add(new Option(y, y)); });
}
function initPostenScope() {
  fillPostenScopeSelects();
  document.getElementById('postenPresetYear').textContent = 'Nur ' + currentYear;
  postenScopePreset('month');
}
function postenScopePreset(kind) {
  const set = (id, v) => { document.getElementById(id).value = String(v); };
  if (kind === 'year') { set('postenVonMonth', 0); set('postenVonYear', currentYear); set('postenBisMonth', 11); set('postenBisYear', currentYear); }
  else if (kind === 'from') { set('postenVonMonth', currentMonth); set('postenVonYear', currentYear); set('postenBisMonth', ''); set('postenBisYear', currentYear); }
  else { set('postenVonMonth', currentMonth); set('postenVonYear', currentYear); set('postenBisMonth', currentMonth); set('postenBisYear', currentYear); }
  updatePostenScopeHint();
}
function readPostenScope() {
  const g = id => document.getElementById(id).value;
  const von = ymStr(parseInt(g('postenVonYear')), parseInt(g('postenVonMonth')));
  const bis = g('postenBisMonth') === '' ? null : ymStr(parseInt(g('postenBisYear')), parseInt(g('postenBisMonth')));
  if (bis && ymIdx(bis) < ymIdx(von)) return { error: 'Das Ende liegt vor dem Beginn. Bitte den Zeitraum korrigieren.' };
  return { von, bis };
}
function updatePostenScopeHint() {
  const hint = document.getElementById('postenScopeHint');
  const by = document.getElementById('postenBisYear');
  if (!hint) return;
  if (by) by.disabled = document.getElementById('postenBisMonth').value === '';
  const sc = readPostenScope();
  if (sc.error) { hint.textContent = sc.error; return; }
  const o = { von: sc.von }; if (sc.bis) o.bis = sc.bis;
  const n = sc.bis ? (ymIdx(sc.bis) - ymIdx(sc.von) + 1) : 0;
  hint.textContent = 'Gilt: ' + postenRangeText(o) + (n ? ' (' + n + (n === 1 ? ' Monat' : ' Monate') + ')' : '') + '. In anderen Monaten erscheint der Posten nicht.' + (n === 1 ? '' : ' Der Betrag steht in jedem dieser Monate, soweit das Jahr schon angelegt ist.');
}

// ===== v5.2.1: FENSTER "POSTEN" =====
// Drei Aufgaben: neuer Posten, vorhandener Posten (Name und Betrag), Fixkosten/Sparkonto (nur der Name, den Betrag ändert der Tab).
let postenSerie = null;      // { kind, id } bei Fixkosten und Sparkonten
let postenBereich = 'nur';   // Betrag "nur" in diesem Monat oder "ab" diesem Monat
let postenStart = { name: '', betrag: '' };   // Inhalt der Felder beim Öffnen

// Betrag aus einem Textfeld: 47,80 oder 1.200,50 oder 47.80. Leer = 0, keine lesbare Zahl = null
function betragLesen(text) {
  let t = String(text).replace(/[€\s]/g, '');
  if (!t) return 0;
  if (/^-?(\d+|[1-9]\d{0,2}(\.\d{3})+)?(,\d*)?$/.test(t) && /\d/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (!/^-?\d*\.\d+$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100) / 100;
}
function postenDaten() {
  const kat = katById(currentPostenKatId), posten = kat && currentPostenId ? kat.posten.find(p => p.id === currentPostenId) : null;
  return { kat, posten, serie: postenSerie ? serienList(postenSerie.kind).find(i => i.id === postenSerie.id) : null };
}
// Monate in angelegten Jahren, in denen es den Posten gibt und für die pred(k) gilt
function postenMonate(p, pred) {
  const l = [];
  [...new Set(jahreListe().concat(currentYear))].sort((a, b) => a - b).forEach(y => { for (let k = y * 12; k < y * 12 + 12; k++) if (postenActiveIdx(p, k) && pred(k)) l.push(k); });
  return l;
}
const postenHeute = () => currentYear * 12 + currentMonth;
const postenSpaeter = p => postenMonate(p, k => k > postenHeute());
const planBetragIdx = (k, id) => planBetrag(Math.floor(k / 12), k % 12, id);
function planBetragSetzen(k, id, betrag) {
  const y = Math.floor(k / 12), m = k % 12;
  if (betrag) planMonatAnlegen(y, m).posten[id] = betrag; else delete planMonat(y, m).posten[id];
}

function openPostenModal(katId, postenId = null, returnKatIdx = null, serie = null) {
  currentPostenKatId = katId;
  currentPostenId = postenId;
  postenReturnKatIdx = returnKatIdx;
  postenSerie = serie;
  const d = postenDaten(), neu = !postenId && !serie, g = id => document.getElementById(id), monat = MONTHS[currentMonth];
  const name = serie ? d.serie.name : d.posten ? d.posten.name : '', betrag = d.posten ? planBetrag(currentYear, currentMonth, postenId) : 0, tab = serie && serie.kind === 'fixkosten' ? 'Fixkosten' : 'Sparkonten';
  g('postenModalTitle').textContent = neu ? '🆕 Neuer Posten' : name;
  g('postenModalUnter').textContent = serie ? tab + ' · ' + currentYear : (d.kat ? d.kat.name + ' · ' : '') + monat + ' ' + currentYear;
  g('postenModalName').value = name;
  g('postenModalBetrag').value = betrag ? formatNum(betrag) : '';
  postenStart = { name, betrag: g('postenModalBetrag').value };
  g('postenBetragBox').hidden = !!serie;
  g('postenScopeBox').style.display = neu ? 'block' : 'none';
  g('postenFolge').hidden = neu;
  g('postenLoeschen').hidden = !d.posten;
  g('postenZumTab').hidden = !serie;
  g('postenZumTab').textContent = 'Betrag im Tab ' + tab + ' ändern ›';
  const wahl = g('postenBereich');
  wahl.hidden = !d.posten || !postenSpaeter(d.posten).length;
  wahl.children[0].textContent = 'Nur ' + monat; wahl.children[1].textContent = 'Ab ' + monat;
  postenFehler('Name'); postenFehler('Betrag');
  if (neu) initPostenScope();
  postenBereichSetzen('nur');

  const modal = g('postenModal'), inhalt = modal.querySelector('.modal-content');
  modal.classList.add('active');
  inhalt.scrollTop = 0;
  (neu ? g('postenModalName') : inhalt).focus({ preventScroll: true });   // beim Bearbeiten springt am iPhone nicht gleich die Tastatur auf
}
function postenFehler(feld, text) {
  document.getElementById('posten' + feld + 'Fehler').textContent = text || '';
  const i = document.getElementById('postenModal' + feld);
  i.setAttribute('aria-invalid', text ? 'true' : 'false');
  if (text) i.focus();
}
function postenEingabe(feld) {
  postenFehler(feld.id.slice('postenModal'.length));
  postenFolgeZeigen();
}
function postenBereichSetzen(wert) {
  postenBereich = wert;
  [...document.getElementById('postenBereich').children].forEach((b, i) => b.setAttribute('aria-pressed', String((i === 1) === (wert === 'ab'))));
  postenFolgeZeigen();
}
function postenGeaendert() {
  return document.getElementById('postenModalName').value !== postenStart.name || document.getElementById('postenModalBetrag').value !== postenStart.betrag || postenBereich === 'ab';
}
// Ein Satz sagt vor dem Speichern, was sich ändert
function postenFolgeZeigen() {
  const { posten, serie } = postenDaten(), host = document.getElementById('postenFolge');
  if (!posten && !serie) return;
  const name = document.getElementById('postenModalName').value.trim(), s = [], warnung = [], k0 = postenHeute(), f = k => MONTHS[k % 12] + ' ' + Math.floor(k / 12);
  if (name && name !== postenStart.name) s.push('„' + postenStart.name + '“ heißt dann ' + (serie && serie.scope !== 'from' ? currentYear : 'überall') + ' „' + name + '“.');
  if (serie) s.push((s.length ? 'Der Betrag bleibt: ' : 'Betrag: ') + '€' + formatNum(serie.betrag) + (serie.type === 'jahresausgabe' ? ' im Jahr.' : ' im Monat.'));
  else {
    const text = document.getElementById('postenModalBetrag').value, alt = planBetragIdx(k0, posten.id), neu = text === postenStart.betrag ? alt : betragLesen(text);
    if (neu !== null && postenBereich === 'ab') {
      const l = postenSpaeter(posten), anders = l.filter(k => { const b = planBetragIdx(k, posten.id); return b && Math.abs(b - neu) > 0.004 && Math.abs(b - alt) > 0.004; });
      s.push('€' + formatNum(neu) + ' gilt von ' + f(k0) + ' bis ' + f(l[l.length - 1]) + (postenHasRange(posten) ? ', soweit es den Posten gibt.' : '.'));
      if (anders.length) warnung.push(anders.length > 2 ? anders.length + ' Monate mit eigenem Betrag werden überschrieben.' : anders.map(k => f(k) + ' (bisher €' + formatNum(planBetragIdx(k, posten.id)) + ')').join(' und ') + (anders.length > 1 ? ' werden' : ' wird') + ' überschrieben.');
    } else if (neu !== null && neu !== alt) s.push('€' + formatNum(neu) + ' gilt nur im ' + f(k0) + '.');
    if (!s.length) s.push(postenHasRange(posten) ? 'Diesen Posten gibt es: ' + postenRangeText(posten) + '.' : 'Diesen Posten gibt es in allen Monaten.');
  }
  host.textContent = s.join(' ') + (warnung.length ? ' ' : '');
  warnung.forEach(t => { const b = document.createElement('b'); b.textContent = t; host.appendChild(b); });
}

function closePostenModal() {
  document.getElementById('postenModal').classList.remove('active');
  currentPostenKatId = null;
  currentPostenId = null;
  postenSerie = null;
  // v4.24.0: Abbrechen fuehrt zurueck in das Kategorie-Fenster der Budgetplanung
  const ret = postenReturnKatIdx; postenReturnKatIdx = null;
  if (ret !== null) { try { openKatModal(ret); } catch (e) {} }
}
// Escape schließt nur dieses Fenster, Enter speichert
document.addEventListener('keydown', e => {
  if (!document.getElementById('postenModal').classList.contains('active')) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); closePostenModal(); }
  else if (e.key === 'Enter' && (e.target.id === 'postenModalName' || e.target.id === 'postenModalBetrag')) { e.preventDefault(); savePostenFromModal(); }
});
function postenAusFensterLoeschen() {
  const katId = currentPostenKatId, id = currentPostenId, ret = postenReturnKatIdx;
  postenReturnKatIdx = null;
  closePostenModal();
  deletePosten(katId, id);
  postenReturnKatIdx = ret;
}
function postenZumTab() {
  const { kind, id } = postenSerie;
  postenReturnKatIdx = null;
  closePostenModal();
  switchTab(kind === 'fixkosten' ? 1 : 2);
  (kind === 'fixkosten' ? openFixkostenModal : openSparkontenModal)(serienList(kind).findIndex(i => i.id === id));
}

// v4.24.0: Aus dem Kategorie-Fenster der Budgetplanung heraus
function katAddPosten() { katPostenAction('add'); }
function katEditPosten(pid) { katPostenAction('edit', pid); }
function katEditSerie(kind, id) { katPostenAction('serie', id, kind); }   // v5.2.1
function katPostenAction(kind, pid, serie) {
  if (activeKatIdx === null) return;
  const idx = activeKatIdx;
  const kat = getKategorien()[idx];
  if (!kat) return;
  closeKatModal();   // Eingaben sichern, Felder zurueck in die Card
  if (kind === 'add') openPostenModal(kat.id, null, idx);
  else if (kind === 'edit') openPostenModal(kat.id, pid, idx);
  else openPostenModal(kat.id, null, idx, { kind: serie, id: pid });
}
function renderKatPostenManage(idx) {
  const host = document.getElementById('katPostenManage');
  if (!host) return;
  const kat = getKategorien()[idx];
  if (!kat) { host.innerHTML = ''; return; }
  host.innerHTML = `<button onclick="katAddPosten()" style="width: 100%; min-height: 44px; padding: 7px; font-size: 13px; background: #f0fdf4; border: 1px dashed #86efac; border-radius: 6px; cursor: pointer; color: #166534; font-weight: 500;">➕ Posten hinzufügen</button>`;   // v5.2.1: Umbenennen und Löschen stehen im Fenster des Postens
}

function savePostenFromModal() {
  const { kat, posten, serie } = postenDaten();
  if (!kat) return;
  const name = document.getElementById('postenModalName').value.trim(), text = document.getElementById('postenModalBetrag').value.trim(), betrag = betragLesen(text);
  const doppelt = p => kat.posten.some(x => x.id !== p.id && postenKey(x.name) === postenKey(name) && postenOverlap(x, p));
  const doppeltText = '„' + name + '“ gibt es in ' + kat.name + ' im selben Zeitraum schon.';
  if (!name) { postenFehler('Name', 'Bitte einen Namen eingeben.'); return; }
  let id, art = 'posten_';

  if (serie) {
    // Nur der Name, in allen Jahren
    id = serie.id;
    art = postenSerie.kind === 'fixkosten' ? 'fix_' : 'spar_';
    if (name !== serie.name) serienSaveItem(postenSerie.kind, serienList(postenSerie.kind).indexOf(serie), Object.assign({}, serie, { name }), serie.scope === 'from' ? 'all' : 'year');
  } else {
    if (betrag === null) { postenFehler('Betrag', 'Das ist kein Betrag. Bitte so eingeben: 47,80'); return; }
    if (posten) {
      // v4.24.0.1 + v4.25.0: gleicher Name ist nur erlaubt, wenn sich die Zeitraeume nicht ueberschneiden
      if (name !== posten.name && doppelt(posten)) { postenFehler('Name', doppeltText); return; }
      id = posten.id;
      posten.name = name;
      const k0 = postenHeute(), wert = text === postenStart.betrag ? planBetragIdx(k0, id) : betrag;
      if (text !== postenStart.betrag) planBetragSetzen(k0, id, wert);
      if (postenBereich === 'ab') postenSpaeter(posten).forEach(k => planBetragSetzen(k, id, wert));
    } else {
      // Neu, mit Geltungsbereich. Der Betrag ist Pflicht und gilt für jeden Monat des Zeitraums in angelegten Jahren
      if (!text) { postenFehler('Betrag', 'Bitte einen Betrag eingeben. 0 ist auch erlaubt.'); return; }
      const sc = readPostenScope();
      if (sc.error) { cloudToast(sc.error, true); return; }
      const neu = { id: generateId(), name, von: sc.von };
      if (sc.bis) neu.bis = sc.bis;
      if (doppelt(neu)) { postenFehler('Name', doppeltText); return; }
      id = neu.id;
      kat.posten.push(neu);
      postenMonate(neu, () => true).forEach(k => planBetragSetzen(k, id, betrag));
    }
  }

  saveAllData();
  closePostenModal();   // öffnet das Kategorie-Fenster wieder, aus dem es aufgerufen wurde
  const ret = activeKatIdx;
  renderKategorienTab();
  if (serie) { renderFixkosten(); renderSparkonten(); }
  inputsDirty = true; // v4.7.3: Posten geändert → Tab 0 neu rendern
  renderInputs();     // v4.24.0: Budgetplanung sofort aktualisieren
  buildInputCache();
  if (ret === null) return;
  openKatModal(ret);
  const feld = document.getElementById(art + id), box = feld && feld.closest('.subcategory-box');
  if (box) { box.classList.add('posten-neu'); box.scrollIntoView({ block: 'nearest' }); }
  showSuccessMessage('✅ Gespeichert');
}

function deletePosten(katId, postenId) {
  currentPostenKatId = katId;
  currentPostenId = postenId;
  postenDeleteCtx = { y: currentYear, m: currentMonth };
  const kat = getKategorien().find(k => k.id === katId);
  const posten = kat?.posten.find(p => p.id === postenId);
  document.getElementById('postenDeleteName').textContent = posten?.name || '';
  const sel = document.getElementById('postenDeleteScope');
  const mt = MONTHS[currentMonth] + ' ' + currentYear;
  sel.innerHTML = '';
  [['month', 'Nur ' + mt], ['year', 'Nur ' + currentYear], ['from', 'Ab ' + mt + ' (und alle folgenden Monate)'], ['all', 'In allen Monaten']]
    .forEach(o => sel.add(new Option(o[1], o[0])));
  sel.value = 'month';
  updatePostenDeleteHint();
  document.getElementById('postenDeleteModal').style.display = 'flex';
}
function updatePostenDeleteHint() {
  const sel = document.getElementById('postenDeleteScope'), hint = document.getElementById('postenDeleteHint');
  if (!sel || !hint) return;
  const mt = MONTHS[currentMonth] + ' ' + currentYear;
  const t = {
    month: 'Der Posten fehlt nur im ' + mt + '. Seine Beträge in diesem Monat werden gelöscht, alle anderen Monate bleiben unverändert.',
    year: 'Der Posten fehlt in allen Monaten von ' + currentYear + '. Seine Beträge in diesem Jahr werden gelöscht, andere Jahre bleiben unverändert.',
    from: 'Der Posten endet mit dem Vormonat. Seine Beträge ab ' + mt + ' werden gelöscht, frühere Monate bleiben unverändert.',
    all: 'Der Posten und alle seine Beträge sind in allen Monaten und Jahren weg.'
  };
  hint.textContent = t[sel.value] || '';
}

function closePostenDeleteModal() {
  document.getElementById('postenDeleteModal').style.display = 'none';
  currentPostenKatId = null;
  currentPostenId = null;
  postenDeleteCtx = null;
  const ret = postenReturnKatIdx; postenReturnKatIdx = null;   // v4.24.0: zurueck in die Budgetplanung
  if (ret !== null) { try { openKatModal(ret); } catch (e) {} }
}

function confirmDeletePosten() {
  const user = allData.users[currentUser];
  const kat = user.kategorien.find(k => k.id === currentPostenKatId);
  const p = kat ? kat.posten.find(x => x.id === currentPostenId) : null;
  if (kat && p) {
    const ctx = postenDeleteCtx || { y: currentYear, m: currentMonth };
    const k0 = ctx.y * 12 + ctx.m;
    const scope = (document.getElementById('postenDeleteScope') || {}).value || 'month';
    if (scope === 'all') {
      deletePostenAmounts(user, p, () => true);
      kat.posten = kat.posten.filter(x => x.id !== p.id);
    } else {
      if (scope === 'month') {
        deletePostenAmounts(user, p, k => k === k0);
        p.aus = (p.aus || []).concat(ymStr(ctx.y, ctx.m));
      } else if (scope === 'year') {
        deletePostenAmounts(user, p, k => Math.floor(k / 12) === ctx.y);
        for (let mm = 0; mm < 12; mm++) p.aus = (p.aus || []).concat(ymStr(ctx.y, mm));
      } else {   // from
        deletePostenAmounts(user, p, k => k >= k0);
        const nb = k0 - 1;
        if (ymIdx(p.bis) === null || ymIdx(p.bis) > nb) p.bis = ymStr(Math.floor(nb / 12), ((nb % 12) + 12) % 12);
      }
      normalizePosten(p);
      if (postenIsEmpty(p)) kat.posten = kat.posten.filter(x => x.id !== p.id);
    }
  }
  saveAllData();
  const ret = postenReturnKatIdx; postenReturnKatIdx = null;   // v4.24.0: vor closeModal sichern
  closePostenDeleteModal();
  renderKategorienTab();
  inputsDirty = true; // v4.7.3: Posten gelöscht → Tab 0 neu rendern
  renderInputs();     // v4.24.0: Budgetplanung sofort aktualisieren
  if (ret !== null) { try { openKatModal(ret); } catch (e) {} }
}

