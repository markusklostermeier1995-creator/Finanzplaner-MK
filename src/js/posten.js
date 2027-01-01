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
  hint.textContent = 'Gilt: ' + postenRangeText(o) + (n ? ' (' + n + (n === 1 ? ' Monat' : ' Monate') + ')' : '') + '. In anderen Monaten erscheint der Posten nicht.';
}

function openPostenModal(katId, postenId = null, returnKatIdx = null) {
  currentPostenKatId = katId;
  currentPostenId = postenId;
  postenReturnKatIdx = returnKatIdx;
  const modal = document.getElementById('postenModal');
  const title = document.getElementById('postenModalTitle');
  const nameInput = document.getElementById('postenModalName');
  const scopeBox = document.getElementById('postenScopeBox');
  const info = document.getElementById('postenRangeInfo');

  if (postenId) {
    const kat = getKategorien().find(k => k.id === katId);
    const posten = kat?.posten.find(p => p.id === postenId);
    title.textContent = '✏️ Posten bearbeiten';
    nameInput.value = posten?.name || '';
    scopeBox.style.display = 'none';
    info.style.display = 'block';
    info.textContent = 'Gilt: ' + (posten ? postenRangeText(posten) : '') + '. Der Zeitraum lässt sich nicht ändern. Dafür den Posten löschen und neu anlegen.';
  } else {
    title.textContent = '🆕 Neuer Posten';
    nameInput.value = '';
    scopeBox.style.display = 'block';
    info.style.display = 'none';
    initPostenScope();
  }

  modal.style.display = 'flex';
  nameInput.focus();
}

function closePostenModal() {
  document.getElementById('postenModal').style.display = 'none';
  currentPostenKatId = null;
  currentPostenId = null;
  // v4.24.0: Abbrechen fuehrt zurueck in das Kategorie-Fenster der Budgetplanung
  const ret = postenReturnKatIdx; postenReturnKatIdx = null;
  if (ret !== null) { try { openKatModal(ret); } catch (e) {} }
}

// v4.24.0: Aus dem Kategorie-Fenster der Budgetplanung heraus
function katAddPosten() { katPostenAction('add'); }
function katEditPosten(pid) { katPostenAction('edit', pid); }
function katDeletePosten(pid) { katPostenAction('del', pid); }
function katPostenAction(kind, pid) {
  if (activeKatIdx === null) return;
  const idx = activeKatIdx;
  const kat = getKategorien()[idx];
  if (!kat) return;
  closeKatModal();   // Eingaben sichern, Felder zurueck in die Card
  if (kind === 'add') openPostenModal(kat.id, null, idx);
  else if (kind === 'edit') openPostenModal(kat.id, pid, idx);
  else { deletePosten(kat.id, pid); postenReturnKatIdx = idx; }
}
function renderKatPostenManage(idx) {
  const host = document.getElementById('katPostenManage');
  if (!host) return;
  const kat = getKategorien()[idx];
  if (!kat) { host.innerHTML = ''; return; }
  const list = activePosten(kat);   // v4.25.0: nur Posten, die in diesem Monat gelten
  let html = `<button onclick="katAddPosten()" style="width: 100%; padding: 7px; font-size: 12px; background: #f0fdf4; border: 1px dashed #86efac; border-radius: 6px; cursor: pointer; color: #166534; font-weight: 500;">➕ Posten hinzufügen</button>`;
  if (list.length) {
    html += `<details style="margin-top: 0.5rem;"><summary style="font-size: 12px; cursor: pointer;">Posten umbenennen oder löschen</summary><div style="margin-top: 0.5rem;">` +
      list.map(pp => `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: #f9fafb; border-radius: 6px; margin-bottom: 4px;">
          <div style="min-width: 0;">
            <span style="font-size: 13px; color: #374151;">${esc(pp.name)}</span>
            ${postenHasRange(pp) ? `<div style="font-size: 11px; color: #9ca3af;">${esc(postenRangeText(pp))}</div>` : ''}
          </div>
          <div style="display: flex; gap: 4px; flex-shrink: 0;">
            <button onclick="katEditPosten('${pp.id}')" style="padding: 4px 9px; font-size: 11px; background: white; border: 1px solid #d1d5db; border-radius: 4px; cursor: pointer;">✏️</button>
            <button onclick="katDeletePosten('${pp.id}')" style="padding: 4px 9px; font-size: 11px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 4px; cursor: pointer;">🗑️</button>
          </div>
        </div>`).join('') + `</div></details>`;
  }
  host.innerHTML = html;
}

function savePostenFromModal() {
  const name = document.getElementById('postenModalName').value.trim();
  if (!name) { alert('Name ist erforderlich!'); return; }

  const user = allData.users[currentUser];
  const kat = user.kategorien.find(k => k.id === currentPostenKatId);
  if (!kat) return;

  const dupKey = postenKey(name);
  const conflictMsg = 'Einen Posten mit diesem Namen gibt es in dieser Kategorie im selben Zeitraum schon. Bitte einen anderen Namen oder Zeitraum wählen.';

  if (currentPostenId) {
    // Bearbeiten (nur Name)
    const posten = kat.posten.find(p => p.id === currentPostenId);
    if (posten) {
      // v4.24.0.1 + v4.25.0: gleicher Name ist nur erlaubt, wenn sich die Zeitraeume nicht ueberschneiden
      if (kat.posten.some(p => p.id !== posten.id && postenKey(p.name) === dupKey && postenOverlap(p, posten))) { alert(conflictMsg); return; }
      posten.name = name;
    }
  } else {
    // Neu, mit Geltungsbereich
    const sc = readPostenScope();
    if (sc.error) { alert(sc.error); return; }
    const neu = { id: generateId(), name, von: sc.von };
    if (sc.bis) neu.bis = sc.bis;
    if (kat.posten.some(p => postenKey(p.name) === dupKey && postenOverlap(p, neu))) { alert(conflictMsg); return; }
    kat.posten.push(neu);
  }

  saveAllData();
  const ret = postenReturnKatIdx; postenReturnKatIdx = null;   // v4.24.0: vor closeModal sichern
  closePostenModal();
  renderKategorienTab();
  inputsDirty = true; // v4.7.3: Posten geändert → Tab 0 neu rendern
  renderInputs();     // v4.24.0: Budgetplanung sofort aktualisieren
  if (ret !== null) { try { openKatModal(ret); } catch (e) {} }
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

