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
// Reihen "ab Jahr", die ein Jahr von den früheren übernimmt
function serienVorlage(kind, year) {
  const u = allData.users[currentUser];
  const ende = u.serienEnde || {};
  const latest = {};
  serienYears(kind).filter(y => y < year).forEach(y => {
    (u[kind][y] || []).forEach(it => { if (it && it.scope === 'from' && !it.ov) latest[it.id] = it; });
  });
  const out = [];
  Object.keys(latest).forEach(id => {
    if (ende[id] !== undefined && ende[id] <= year) return;
    if (latest[id].bis && parseInt(String(latest[id].bis).split('-')[0]) < year) return; // v4.18.0: Enddatum liegt vor diesem Jahr
    out.push(Object.assign({}, latest[id]));
  });
  return out;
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
    if (scope === 'year') {
      arr[idx] = Object.assign({}, old, data, { ov: true });
    } else if (scope === 'from') {
      arr[idx] = Object.assign({}, old, data, { ov: false });
      serienYears(kind).filter(yy => yy > y).forEach(yy => {
        (u[kind][yy] || []).forEach((it, i) => { if (it.id === old.id && !it.ov) u[kind][yy][i] = Object.assign({}, it, data); });
      });
    } else {
      serienYears(kind).forEach(yy => {
        (u[kind][yy] || []).forEach((it, i) => { if (it.id === old.id) u[kind][yy][i] = Object.assign({}, it, data, { ov: false }); });
      });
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
  if (it.scope !== 'from' || scope === 'year') { arr.splice(idx, 1); return; }
  if (!u.serienEnde) u.serienEnde = {};
  serienYears(kind).filter(yy => scope === 'all' || yy >= y).forEach(yy => {
    u[kind][yy] = (u[kind][yy] || []).filter(i => i.id !== it.id);
  });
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
  if (v === 'from') return 'Gilt ab ' + currentYear + '. Spätere Jahre übernehmen es automatisch, einzeln angepasste Jahre bleiben unverändert.';
  if (v === 'all') return 'Ändert den Eintrag in allen Jahren, auch in einzeln angepassten.';
  return isSerie ? 'Nur ' + currentYear + ' wird geändert, andere Jahre behalten ihren Wert.' : 'Gilt nur für ' + currentYear + '.';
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

