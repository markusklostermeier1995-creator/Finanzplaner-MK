// ===== v4.12.0: GÜLTIGKEIT AB JAHR + ÜBERSCHREIBEN PRO JAHR =====
// Datenmodell: Fixkosten/Sparkonten bleiben pro Jahr gespeichert (user.fixkosten[Jahr]).
// Jeder Eintrag hat eine feste id und katId (v5.0.0). Serien-Einträge tragen in allen Jahren dieselbe id, zusätzlich: scope:'from', von (Startjahr), ov:true (in diesem Jahr einzeln angepasst).
// Neue Jahre übernehmen die Serien automatisch (ensureSerienForYear). user.serienEnde[id] = Jahr, ab dem eine Serie nicht mehr gilt.
// v4.18.0: Enddatum (optional) pro Fixkost/Sparkonto: item.bis = 'JJJJ-MM' (letzter Monat, der noch zaehlt)
function serieAktiv(item, y, m) {
  if (!item || !item.bis) return true;
  const p = String(item.bis).split('-');
  const by = parseInt(p[0]), bm = parseInt(p[1]);
  if (isNaN(by) || isNaN(bm)) return true;
  return (y * 12 + m) <= (by * 12 + bm - 1);
}
function serienActive(kind) {
  return serienList(kind).filter(it => serieAktiv(it, currentYear, currentMonth));
}
function serieBisLabel(item) {
  const p = String(item.bis).split('-');
  const names = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  return names[(parseInt(p[1]) || 1) - 1] + ' ' + p[0];
}
function endeBadgeHtml(item) {
  if (!item || !item.bis) return '';
  if (serieAktiv(item, currentYear, currentMonth)) return ' <span class="serie-badge" style="background:#e0f2fe;color:#075985;">⏳ bis ' + serieBisLabel(item) + '</span>';
  return ' <span class="serie-badge" style="background:#fee2e2;color:#991b1b;">beendet (bis ' + serieBisLabel(item) + ')</span>';
}
function bisFromModal(monId, yearId) {
  const m = document.getElementById(monId).value;
  if (!m) return '';
  const y = parseInt(document.getElementById(yearId).value);
  return y + '-' + String(parseInt(m)).padStart(2, '0');
}
function fillBisFields(monId, yearId, item) {
  const monEl = document.getElementById(monId), yEl = document.getElementById(yearId);
  if (!monEl || !yEl) return;
  const names = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  monEl.innerHTML = '<option value="">Kein Enddatum</option>' + names.map((n, i) => '<option value="' + (i + 1) + '">' + n + '</option>').join('');
  let yHtml = '';
  for (let y = currentYear; y <= currentYear + 30; y++) yHtml += '<option value="' + y + '">' + y + '</option>';
  yEl.innerHTML = yHtml;
  if (item && item.bis) {
    const p = String(item.bis).split('-');
    const by = parseInt(p[0]);
    if (by < currentYear) { yEl.insertAdjacentHTML('afterbegin', '<option value="' + by + '">' + by + '</option>'); }
    monEl.value = String(parseInt(p[1]));
    yEl.value = String(by);
  } else {
    monEl.value = '';
    yEl.value = String(currentYear);
  }
  yEl.style.display = monEl.value ? '' : 'none';
}
function toggleBisYear(monId, yearId) {
  document.getElementById(yearId).style.display = document.getElementById(monId).value ? '' : 'none';
}
function serienNewId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function serienYears(kind) {
  const u = allData.users[currentUser];
  return Object.keys((u && u[kind]) || {}).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
}
// v5.2.0.1: Ist eine Reihe in einem Jahr einzeln angepasst oder gelöscht ("Nur 2027") und steht ihr eigentlicher Wert sonst nirgends, steht er in
// user.reihen[kind][Jahr][id]. Sonst fehlte sie in später angelegten Jahren. Gilt nur, solange das Jahr keinen eigenen Reihenwert hat.
function reihenMerk(kind, y) { return ((allData.users[currentUser].reihen || {})[kind] || {})[y] || {}; }
function reihenMerkLoeschen(kind, y, id) {
  const alle = allData.users[currentUser].reihen, m = reihenMerk(kind, y);
  if (!m[id]) return;
  delete m[id];
  if (!Object.keys(m).length) delete alle[kind][y];
  if (!Object.keys(alle[kind]).length) delete alle[kind];
  if (!Object.keys(alle).length) delete allData.users[currentUser].reihen;
}
function reihenJahre(kind) {
  const merk = Object.keys((allData.users[currentUser].reihen || {})[kind] || {}).map(Number);
  return [...new Set(serienYears(kind).concat(merk))].sort((a, b) => a - b);
}
// Der Eintrag, der in diesem Jahr den Wert der Reihe trägt (nicht die einzelne Anpassung)
function reihenWert(kind, y, id) {
  const it = ((allData.users[currentUser][kind] || {})[y] || []).find(i => i && i.id === id && i.scope === 'from' && !i.ov), m = reihenMerk(kind, y)[id];
  return it || (m && katById(m.katId) ? m : null);
}
// Stand aller Reihen vor einem Jahr. ersatz: Bis v5.2.0 ging der Wert verloren, wenn das erste Jahr angepasst wurde; dann gilt der angepasste.
function reihenStand(kind, year, ersatz) {
  const u = allData.users[currentUser], stand = {}, notbehelf = {};
  reihenJahre(kind).filter(y => y < year).forEach(y => {
    new Set(((u[kind] || {})[y] || []).filter(it => it && it.scope === 'from').map(it => it.id).concat(Object.keys(reihenMerk(kind, y)))).forEach(id => {
      const wert = reihenWert(kind, y, id);
      if (wert) stand[id] = wert; else notbehelf[id] = (u[kind][y] || []).find(it => it.id === id) || notbehelf[id];
    });
  });
  if (ersatz) Object.keys(notbehelf).forEach(id => { if (!stand[id] && notbehelf[id]) stand[id] = Object.assign({}, notbehelf[id], { ov: false }); });
  return stand;
}
// Reihen "ab Jahr", die ein Jahr von den früheren übernimmt
function serienVorlage(kind, year, ohneErsatz) {
  const ende = allData.users[currentUser].serienEnde || {}, latest = reihenStand(kind, year, !ohneErsatz);
  const out = [];
  Object.keys(latest).forEach(id => {
    if (ende[id] !== undefined && ende[id] <= year) return;
    if (latest[id].bis && parseInt(String(latest[id].bis).split('-')[0]) < year) return; // v4.18.0: Enddatum liegt vor diesem Jahr
    out.push(Object.assign({}, latest[id]));
  });
  return out;
}
function reiheMerken(kind, y, wert) {
  const u = allData.users[currentUser];
  if (!u.reihen) u.reihen = {};
  if (!u.reihen[kind]) u.reihen[kind] = {};
  u.reihen[kind][y] = Object.assign({}, u.reihen[kind][y], { [wert.id]: Object.assign({}, wert) });
}
// Führt eine Änderung aus, die nur dieses Jahr betrifft, und hält den Wert der Reihe für spätere Jahre fest, wenn er dadurch verloren ginge
function reiheBewahren(kind, y, ids, aendern) {
  const vorher = reihenStand(kind, y + 1, true);
  aendern();
  const nachher = reihenStand(kind, y + 1);
  ids.filter(id => vorher[id] && (!nachher[id] || cloudCanonical(vorher[id]) !== cloudCanonical(nachher[id]))).forEach(id => reiheMerken(kind, y, vorher[id]));
}
// Felder, die zusammengehören: Ein Betrag ohne seine Art (Monat/Jahr) wäre falsch
const SERIE_TEILE = [['name'], ['katId', 'category'], ['betrag', 'type'], ['bis']];
function serieTeileGeaendert(alt, neu) { return SERIE_TEILE.filter(t => t.some(f => String(alt[f] || '') !== String(neu[f] || ''))); }
function serieSetzen(it, daten, teile) {
  teile.forEach(t => t.forEach(f => { if (daten[f] === undefined) delete it[f]; else it[f] = daten[f]; }));
}
// Trägt Änderungen ab einem Jahr in die späteren ein. Weicht ein späteres Jahr dort schon ab (z. B. Erhöhung "Ab 2028"), bleibt es ab da dabei.
// Ein Enddatum gilt auch für einzeln angepasste Jahre, denn der Vertrag ist dann zu Ende.
function serieWeitergeben(kind, y, id, alt, daten, teile) {
  const u = allData.users[currentUser];
  let offen = teile.filter(t => t[0] !== 'bis');
  const mitEnde = teile.some(t => t[0] === 'bis'), altBis = alt.bis || '', neuBis = daten.bis || '';
  reihenJahre(kind).filter(yy => yy > y).forEach(yy => {
    const liste = u[kind][yy], wert = reihenWert(kind, yy, id), eigener = (liste || []).find(i => i.id === id);
    if (wert) { offen = offen.filter(t => !serieTeileGeaendert(alt, wert).includes(t)); serieSetzen(wert, daten, offen); }
    if (!mitEnde) return;
    [...new Set([wert, eigener])].filter(Boolean).forEach(it => {
      const bis = it.bis || '';
      if (bis === altBis || (neuBis && (!bis || neuBis < bis))) serieSetzen(it, daten, [['bis']]);
    });
    // Verlängert: In schon angelegten Jahren nach dem alten Ende steht die Reihe noch nicht
    if (!Array.isArray(liste) || eigener || !altBis || parseInt(altBis) >= yy) return;
    const fehlt = serienVorlage(kind, yy).find(i => i.id === id);
    if (fehlt && !liste.some(i => i.katId === fehlt.katId && i.name === fehlt.name)) liste.push(fehlt);
  });
}
function ensureSerienForYear(kind, year) {
  const u = allData.users[currentUser];
  if (!u) return;
  year = parseInt(year);
  if (!u[kind]) u[kind] = {};
  if (Array.isArray(u[kind][year])) return;
  const out = serienVorlage(kind, year);
  if (out.length) u[kind][year] = out;
}
function serienList(kind) {
  const u = allData.users[currentUser];
  if (!u) return [];
  ensureSerienForYear(kind, currentYear);
  return (u[kind] && u[kind][currentYear]) || [];
}
function serienPropagate(kind, item, fromYear) {
  const u = allData.users[currentUser];
  serienYears(kind).filter(y => y > fromYear).forEach(y => {
    const list = u[kind][y];
    if (!Array.isArray(list)) return;
    if (list.some(i => i.katId === item.katId && i.name === item.name)) return;
    list.push(Object.assign({}, item, { ov: false }));
  });
}
function serienSaveItem(kind, idx, data, scope) {
  const u = allData.users[currentUser];
  const y = parseInt(currentYear);
  if (!u[kind]) u[kind] = {};
  if (!u[kind][y]) u[kind][y] = [];
  const arr = u[kind][y];
  if (idx === -1) {
    const item = Object.assign({ id: serienNewId() }, data);
    if (scope === 'from') { item.scope = 'from'; item.von = y; }
    arr.push(item);
    if (scope === 'from') serienPropagate(kind, item, y);
    return;
  }
  const old = arr[idx];
  if (!old) return;
  if (old.scope === 'from') {
    // v5.2.0.1: Übertragen wird nur, was sich geändert hat
    // Wert der Reihe ohne die einzelne Anpassung; ist er hier verloren (Stand bis v5.2.0), steht er noch im nächsten späteren Jahr
    const spaeter = reihenJahre(kind).filter(yy => yy > y).map(yy => reihenWert(kind, yy, old.id)).find(Boolean);
    const reihe = reihenWert(kind, y, old.id) || reihenStand(kind, y)[old.id] || spaeter || old, alt = Object.assign({}, reihe);
    if (scope === 'year') {
      const teile = serieTeileGeaendert(old, data), ende = teile.filter(t => t[0] === 'bis'), rest = teile.filter(t => t[0] !== 'bis');
      if (ende.length) {   // ein Enddatum gilt immer auch für die Folgejahre
        const merk = reihenMerk(kind, y)[old.id];
        if (merk) serieSetzen(merk, data, ende);
        // Trägt ein früheres Jahr den Wert der Reihe, bekommt dieses Jahr einen eigenen mit dem neuen Ende
        const neu = Object.assign({}, alt); serieSetzen(neu, data, ende);
        serieSetzen(old, data, ende);
        if (old.ov && !merk) reiheMerken(kind, y, neu);
        serieWeitergeben(kind, y, old.id, { bis: alt.bis }, data, ende);
      }
      if (rest.length) reiheBewahren(kind, y, [old.id], () => { arr[idx] = Object.assign({}, old, { ov: true }); serieSetzen(arr[idx], data, rest); });
    } else if (scope === 'from') {
      const teile = serieTeileGeaendert(alt, data);
      arr[idx] = Object.assign({}, old, { ov: false }); serieSetzen(arr[idx], data, serieTeileGeaendert(old, data));
      reihenMerkLoeschen(kind, y, old.id);
      serieWeitergeben(kind, y, old.id, alt, data, teile);
    } else {
      const geaendert = serieTeileGeaendert(old, data), teile = geaendert.length ? geaendert : SERIE_TEILE;
      reihenJahre(kind).forEach(yy => {
        const merk = reihenMerk(kind, yy)[old.id], it = (u[kind][yy] || []).find(i => i.id === old.id), stand = reihenStand(kind, yy)[old.id];
        if (merk) serieSetzen(merk, data, teile);
        if (!it) return;
        serieSetzen(it, data, teile);
        // Kein Unterschied mehr zur Reihe: nicht länger als einzeln angepasst führen
        const basis = merk || stand;
        if (it.ov && (!basis || !serieTeileGeaendert(basis, it).length)) { it.ov = false; reihenMerkLoeschen(kind, yy, old.id); }
      });
      if (teile.some(t => t[0] === 'bis')) serieWeitergeben(kind, y, old.id, alt, data, [['bis']]);
    }
  } else if (scope === 'from') {
    const item = Object.assign({}, data, { id: old.id, scope: 'from', von: y });
    arr[idx] = item;
    serienPropagate(kind, item, y);
  } else {
    arr[idx] = Object.assign({ id: old.id }, data);
  }
}
function serienDeleteItem(kind, idx, scope) {
  const u = allData.users[currentUser];
  const y = parseInt(currentYear);
  const arr = (u[kind] && u[kind][y]) || [];
  const it = arr[idx];
  if (!it) return;
  if (it.scope !== 'from') { arr.splice(idx, 1); return; }
  if (scope === 'year') { reiheBewahren(kind, y, [it.id], () => arr.splice(idx, 1)); return; }
  if (!u.serienEnde) u.serienEnde = {};
  serienYears(kind).filter(yy => scope === 'all' || yy >= y).forEach(yy => {
    u[kind][yy] = (u[kind][yy] || []).filter(i => i.id !== it.id);
  });
  reihenJahre(kind).filter(yy => scope === 'all' || yy >= y).forEach(yy => reihenMerkLoeschen(kind, yy, it.id));
  u.serienEnde[it.id] = scope === 'all' ? 0 : y;
}
function serieBadgeHtml(item) {
  if (!item || item.scope !== 'from') return '';
  return item.ov ? ' <span class="serie-badge ov">✏️ in diesem Jahr angepasst</span>' : ' <span class="serie-badge">🔁 ab ' + item.von + '</span>';
}
function serieScopeOptions(item, isNew) {
  const y = currentYear;
  const opts = [{ v: 'year', l: 'Nur ' + y }, { v: 'from', l: 'Ab ' + y + ' (alle folgenden Jahre)' }];
  if (!isNew && item && item.scope === 'from') opts.push({ v: 'all', l: 'Alle Jahre (auch frühere)' });
  return opts;
}
function serieScopeHintText(v, isSerie) {
  if (v === 'from') return 'Gilt ab ' + currentYear + '. Spätere Jahre übernehmen nur, was du hier änderst. Ein Betrag, der dort schon anders ist, bleibt.';
  if (v === 'all') return 'Ändert den Eintrag in allen Jahren, auch in einzeln angepassten. Übertragen wird nur, was du hier änderst.';
  return isSerie ? 'Nur ' + currentYear + ' wird geändert, andere Jahre behalten ihren Wert. Ein Enddatum gilt auch für die Jahre danach.' : 'Gilt nur für ' + currentYear + '.';
}
function fillSerieScope(selId, hintId, opts) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  sel.innerHTML = '';
  opts.forEach(o => { const op = document.createElement('option'); op.value = o.v; op.textContent = o.l; sel.appendChild(op); });
  sel.value = 'year';
  sel.setAttribute('data-serie', opts.length > 2 ? '1' : '');
  const hint = document.getElementById(hintId);
  if (hint) hint.textContent = serieScopeHintText('year', opts.length > 2);
}
function updateSerieScopeHint(kind) {
  const selId = kind === 'fixkosten' ? 'modalScope' : 'sparkontenModalScope';
  const hintId = kind === 'fixkosten' ? 'modalScopeHint' : 'sparkontenModalScopeHint';
  const sel = document.getElementById(selId), hint = document.getElementById(hintId);
  if (sel && hint) hint.textContent = serieScopeHintText(sel.value, !!sel.getAttribute('data-serie'));
}
function fillDeleteScope(boxId, selId, item) {
  const box = document.getElementById(boxId), sel = document.getElementById(selId);
  if (!box || !sel) return;
  sel.innerHTML = '';
  if (item && item.scope === 'from') {
    [['year', 'Nur ' + currentYear], ['from', 'Ab ' + currentYear + ' (und alle folgenden Jahre)'], ['all', 'In allen Jahren']].forEach(o => {
      const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op);
    });
    sel.value = 'year';
    box.style.display = 'block';
  } else {
    box.style.display = 'none';
  }
}

