// ===== v4.12.0: GÜLTIGKEIT AB JAHR + ÜBERSCHREIBEN PRO JAHR =====
// Datenmodell: Fixkosten/Sparkonten bleiben pro Jahr gespeichert (user.fixkosten[Jahr]).
// Jeder Eintrag hat eine feste id und katId (v5.0.0). Serien-Einträge tragen in allen Jahren dieselbe id, zusätzlich: scope:'from', von (Startjahr), ov:true (in diesem Jahr einzeln angepasst).
// Neue Jahre übernehmen die Serien automatisch (ensureSerienForYear). user.serienEnde[id] = Jahr, ab dem eine Serie nicht mehr gilt.
// v4.18.0: Enddatum (optional) pro Fixkost/Sparkonto: item.bis = 'JJJJ-MM' (letzter Monat, der noch zaehlt)
function serieAktiv(item, y, m) {
  return !(item && item.start && ymStr(y, m) < item.start) && serieNichtBeendet(item, y, m);
}
function serieNichtBeendet(item, y, m) {
  if (!item || !item.bis) return true;
  const p = String(item.bis).split('-');
  const by = parseInt(p[0]), bm = parseInt(p[1]);
  if (isNaN(by) || isNaN(bm)) return true;
  return (y * 12 + m) <= (by * 12 + bm - 1);
}
// v5.2.4: BETRÄGE JE MONAT. Nur bei Monatsausgaben, im Eintrag des Jahres, Schlüssel sind die Monate "1" bis "12":
//   stufen { "6": 950 }    "Dauerhaft ab Juni": ab da statt betrag, bis zur nächsten Stufe. Der letzte Stand des Jahres geht in die Folgejahre über.
//   nurMonat { "12": 0 }   "Nur im Dezember": gilt allein dort und geht nie in ein anderes Jahr über.
//   start "JJJJ-MM"        erster Monat, der zählt (Gegenstück zu bis), nur im ersten Jahr des Eintrags
// Ohne diese Felder gilt betrag das ganze Jahr, wie bis v5.2.3.
const serieCent = b => aufCent(parseFloat(b) || 0);
function serieStufe(item, m) {   // ohne die einzelnen Monate; m = 0 bis 11
  let b = item.betrag;
  if (item.stufen && item.type !== 'jahresausgabe') for (let i = 1; i <= m + 1; i++) if (item.stufen[i] !== undefined) b = item.stufen[i];
  return parseFloat(b) || 0;
}
function serieBetrag(item, m) {
  const n = item.nurMonat && item.type !== 'jahresausgabe' ? item.nurMonat[m + 1] : undefined;
  return n !== undefined ? parseFloat(n) || 0 : serieStufe(item, m);
}
// So steht ein Eintrag im Folgejahr: mit dem letzten Betrag, ohne die Monate dieses Jahres
function serieUebertrag(item) {
  const neu = Object.assign({}, item);
  if (item.stufen) neu.betrag = serieStufe(item, 11);
  delete neu.stufen; delete neu.nurMonat; delete neu.start;
  return neu;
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
      if (wert) stand[id] = serieUebertrag(wert); else { const n = (u[kind][y] || []).find(it => it.id === id); if (n) notbehelf[id] = serieUebertrag(n); }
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
  if (teile.some(t => t[0] === 'betrag')) { delete it.stufen; delete it.nurMonat; }   // v5.2.4: ein neuer Betrag fürs ganze Jahr
}
// Trägt Änderungen ab einem Jahr in die späteren ein. Weicht ein späteres Jahr dort schon ab (z. B. Erhöhung "Ab 2028"), bleibt es ab da dabei.
// Ein Enddatum gilt auch für einzeln angepasste Jahre, denn der Vertrag ist dann zu Ende.
function serieWeitergeben(kind, y, id, alt, daten, teile) {
  const u = allData.users[currentUser];
  let offen = teile.filter(t => t[0] !== 'bis');
  const mitEnde = teile.some(t => t[0] === 'bis'), altBis = alt.bis || '', neuBis = daten.bis || '';
  reihenJahre(kind).filter(yy => yy > y).forEach(yy => {
    const liste = u[kind][yy], wert = reihenWert(kind, yy, id), eigener = (liste || []).find(i => i.id === id);
    if (wert) { offen = offen.filter(t => !serieTeileGeaendert(alt, wert).includes(t) && !(t[0] === 'betrag' && (wert.stufen || wert.nurMonat))); serieSetzen(wert, daten, offen); }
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
    list.push(Object.assign(serieUebertrag(item), { ov: false }));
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
    const reihe = reihenWert(kind, y, old.id) || reihenStand(kind, y)[old.id] || spaeter || old, alt = serieUebertrag(reihe);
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
// v5.2.4: Betrag einer Monatsausgabe für einzelne Monate. Der Eintrag muss in diesem Jahr stehen.
function serieImJahr(kind, y, id) { ensureSerienForYear(kind, y); return ((allData.users[currentUser][kind] || {})[y] || []).find(i => i.id === id); }
function serieAufraeumen(it) {   // Stufen ohne Änderung entfallen
  if (it.stufen) {
    let b = serieCent(it.betrag);
    Object.keys(it.stufen).map(Number).sort((x, y) => x - y).forEach(m => { if (serieCent(it.stufen[m]) === b) delete it.stufen[m]; else b = serieCent(it.stufen[m]); });
    if (!Object.keys(it.stufen).length) delete it.stufen;
  }
  if (it.nurMonat && !Object.keys(it.nurMonat).length) delete it.nurMonat;
}
// "Nur im Juni". betrag null = wieder wie die anderen Monate
function serieNurSetzen(kind, y, m, id, betrag) {
  const it = serieImJahr(kind, y, id), nur = Object.assign({}, it.nurMonat);
  delete nur[m + 1];
  if (betrag !== null && serieCent(serieStufe(it, m)) !== serieCent(betrag)) nur[m + 1] = betrag;
  it.nurMonat = nur;
  serieAufraeumen(it);
}
// "Dauerhaft ab Juni": bis zur nächsten späteren Änderung, auch in den Folgejahren. Frühere Monate und einzelne Monate behalten ihren Betrag.
function serieStufeSetzen(kind, y, m, id, betrag) {
  const it = serieImJahr(kind, y, id), vorher = reihenStand(kind, y + 1, true)[id] || serieUebertrag(it);
  const beginn = it.start && it.start.startsWith(y + '-') ? parseInt(it.start.slice(5)) - 1 : 0, stufen = Object.assign({}, it.stufen);
  if (m < beginn) {   // beginnt früher: ab dem bisherigen Beginn bleibt der bisherige Betrag
    stufen[beginn + 1] = serieStufe(it, beginn);
    if (m) it.start = ymStr(y, m); else delete it.start;
  }
  if (m <= beginn) it.betrag = betrag; else stufen[m + 1] = betrag;
  const spaeter = Object.keys(stufen).some(k => k > m + 1);
  it.stufen = stufen;
  serieAufraeumen(it);
  if (it.scope !== 'from' || spaeter) return;
  it.ov = false;
  reihenMerkLoeschen(kind, y, id);
  for (const yy of reihenJahre(kind).filter(j => j > y)) {
    const wert = reihenWert(kind, yy, id);
    if (!wert) continue;
    if (wert.type === 'jahresausgabe' || serieCent(wert.betrag) !== serieCent(vorher.betrag)) break;
    const eigene = !!wert.stufen;
    wert.betrag = betrag;
    serieAufraeumen(wert);
    if (eigene) break;
  }
}
// Ein Eintrag, der nur in einem Jahr steht, läuft ab diesem Jahr weiter
function serieFortsetzen(kind, y, id) {
  const it = serieImJahr(kind, y, id);
  if (it.scope === 'from') return;
  it.scope = 'from'; it.von = y;
  serienPropagate(kind, it, y);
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

