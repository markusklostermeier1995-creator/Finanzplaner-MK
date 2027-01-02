// ============================================================
// v4.26.0: BUDGET-SCHNELLRECHNER (Szenarien, aendern nie die echten Daten)
// Ein Szenario ist eine Kopie eines Monats (oder leer) mit Einkommen und Zeilen (Kategorie, Name, Betrag pro Monat).
// Gerechnet wird wie in der Budgetplanung: Ausgaben/Sparen nach Tag der Kategorie, Saldo = Einkommen - Ausgaben - Sparen.
// ============================================================
let szOpenId = null;
let szSaveTimer = null;

function szList() {
  const u = allData.users[currentUser];
  if (!u.szenarien) u.szenarien = [];
  return u.szenarien;
}
function szFind(id) { return szList().find(x => x.id === id) || null; }
function szFmt(v) {
  const r = Math.round(v);
  return (r < 0 ? '-€' : '€') + Math.abs(r).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function szMonthLabel(b) { return b ? MONTHS[b.m] + ' ' + b.y : ''; }

// Einkommen und Zeilen eines echten Monats (nur lesen; ensureSerienForYear legt bei Bedarf wie ueberall die Jahresliste an)
function szBasisFromMonth(y, m) {
  const u = allData.users[currentUser];
  const prevY = currentYear;
  currentYear = y;
  // ensureSerienForYear legt fehlende Jahreslisten an; der Schnellrechner soll echte Daten nie veraendern, also wieder entfernen
  const hadList = {}; ['fixkosten', 'sparkonten'].forEach(k => { hadList[k] = !!(u[k] && u[k][y]); });
  try {
    const income = monatsEinnahmen(y, m);   // v5.2.0: Gehalt, Kapitalerträge und andere Erträge zusammen
    const lines = [];
    [['fixkosten', 'fix'], ['sparkonten', 'spar']].forEach(pair => {
      serienList(pair[0]).filter(it => serieAktiv(it, y, m)).forEach(it => {
        const b = parseFloat(it.betrag) || 0;
        const mon = it.type === 'jahresausgabe' ? parseFloat((b / 12).toFixed(2)) : b;
        lines.push(Object.assign({ id: generateId(), name: it.name, betrag: mon, quelle: pair[1] }, katById(it.katId) ? { katId: it.katId } : { kat: it.category || '' }));
      });
    });
    getKategorien().forEach(kat => {
      activePosten(kat, y, m).forEach(pp => {
        lines.push({ id: generateId(), katId: kat.id, name: pp.name, betrag: planBetrag(y, m, pp.id), quelle: 'posten' });
      });
    });
    return { income: parseFloat(income) || 0, lines };
  } finally {
    currentYear = prevY;
    ['fixkosten', 'sparkonten'].forEach(k => { if (!hadList[k] && u[k] && u[k][y]) delete u[k][y]; });
  }
}
// Zeilen verweisen per katId auf die Kategorie; ist sie gelöscht, steht ihr Name als Text in kat
function szKatKey(l) { return katById(l.katId) ? l.katId : 'alt:' + (l.kat || ''); }
function szTotals(income, lines) {
  let aus = 0, spar = 0;
  lines.forEach(l => { const v = parseFloat(l.betrag) || 0; if (isSparKategorie(l.katId)) spar += v; else aus += v; });
  income = parseFloat(income) || 0;
  return { income, aus, spar, saldo: income - aus - spar, quote: income > 0 ? Math.round(spar / income * 100) : 0 };
}
function szIst(sz) {
  if (!sz.basis) return null;
  const b = szBasisFromMonth(sz.basis.y, sz.basis.m);
  return szTotals(b.income, b.lines);
}
function szSave() {
  clearTimeout(szSaveTimer);
  szSaveTimer = setTimeout(() => { try { saveAllData(); } catch (e) {} }, 150);
}

function renderSzenarien() {
  const host = document.getElementById('szHost');
  if (!host || !currentUser || !allData.users[currentUser]) return;
  try {
    const sz = szOpenId ? szFind(szOpenId) : null;
    if (szOpenId && !sz) szOpenId = null;
    host.innerHTML = sz ? szEditorHtml(sz) : szListHtml();
    if (sz) szUpdateKpis();
  } catch (e) { console.error('renderSzenarien error:', e); }
}

function szListHtml() {
  const list = szList();
  let html = `<button onclick="openSzNew()" class="btn-primary" style="width: 100%; padding: 0.75rem; font-size: 14px; margin-bottom: 1rem;">➕ Neues Szenario</button>`;
  if (!list.length) {
    return html + `<div style="text-align: center; padding: 2rem 1rem; color: #9ca3af;"><div style="font-size: 32px; margin-bottom: 0.75rem;">🧮</div>
      <p style="font-size: 14px; font-weight: 500; color: #6b7280; margin: 0 0 0.5rem 0;">Noch kein Szenario</p>
      <p style="font-size: 12px; margin: 0;">Lege eines an und starte mit den Zahlen eines Monats, um "Was wäre wenn?" durchzuspielen.</p></div>`;
  }
  list.forEach(sz => {
    const t = szTotals(sz.income, sz.lines);
    html += `<div class="settings-card" style="margin-bottom: 0.75rem;">
      <div onclick="openSzenario('${sz.id}')" style="cursor: pointer;">
        <div style="font-size: 14px; font-weight: 600;">${esc(sz.name)}</div>
        <div style="font-size: 11px; color: #9ca3af; margin: 2px 0 6px 0;">${sz.basis ? 'Start: ' + esc(szMonthLabel(sz.basis)) : 'Leer gestartet'}</div>
        <div style="font-size: 13px;">Saldo <strong class="${t.saldo >= 0 ? 'sz-pos' : 'sz-neg'}">${szFmt(t.saldo)}</strong> · Sparquote <strong>${t.quote}%</strong></div>
      </div>
      <div style="display: flex; gap: 0.4rem; margin-top: 0.75rem;">
        <button onclick="openSzenario('${sz.id}')" class="btn-primary" style="flex: 1; padding: 6px; font-size: 12px;">Öffnen</button>
        <button onclick="szDuplicate('${sz.id}')" style="padding: 6px 10px; font-size: 12px; background: white; border: 1px solid #d1d5db; border-radius: 6px; cursor: pointer;" title="Duplizieren">⧉</button>
        <button onclick="szRename('${sz.id}')" style="padding: 6px 10px; font-size: 12px; background: white; border: 1px solid #d1d5db; border-radius: 6px; cursor: pointer;" title="Umbenennen">✏️</button>
        <button onclick="szDelete('${sz.id}')" style="padding: 6px 10px; font-size: 12px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 6px; cursor: pointer;" title="Löschen">🗑️</button>
      </div></div>`;
  });
  return html;
}

function szEditorHtml(sz) {
  const kats = getKategorien();
  const order = kats.map(k => k.id);
  sz.lines.forEach(l => { if (order.indexOf(szKatKey(l)) < 0) order.push(szKatKey(l)); });
  let html = `<button onclick="closeSzenario()" style="padding: 6px 10px; font-size: 12px; background: #f3f4f6; border: 1px solid #d1d5db; border-radius: 6px; cursor: pointer; color: #374151; margin-bottom: 0.75rem;">← Alle Szenarien</button>
    <div style="font-size: 16px; font-weight: 700;">${esc(sz.name)}</div>
    <div style="font-size: 12px; color: #9ca3af; margin: 2px 0 1rem 0;">${sz.basis ? 'Start: ' + esc(szMonthLabel(sz.basis)) + ' (Kopie, deine echten Daten bleiben unverändert)' : 'Leer gestartet'}</div>
    <div class="summary-grid" style="margin-bottom: 1rem;">
      <div class="kpi"><div class="kpi-label">Einnahmen</div><input type="number" step="0.01" id="szIncome" value="${sz.income || ''}" placeholder="0" oninput="if (!this.validity.badInput) szEditIncome(this.value)" onfocus="this.dataset.alt = this.value" onchange="szBetragPruefen(this)" style="width: 100%; padding: 4px 6px; font-size: 16px; font-weight: 700; border: 1.5px solid #d1d5db; border-radius: 6px; box-sizing: border-box;"><div class="sz-delta" id="szDeltaIncome"></div></div>
      <div class="kpi"><div class="kpi-label">Ausgaben</div><div class="kpi-value" id="szAus">€0</div><div class="sz-delta" id="szDeltaAus"></div></div>
      <div class="kpi"><div class="kpi-label">Sparen</div><div class="kpi-value" id="szSpar">€0</div><div class="sz-delta" id="szDeltaSpar"></div></div>
      <div class="kpi"><div class="kpi-label">Sparquote</div><div class="kpi-value" id="szQuote">0%</div><div class="sz-delta" id="szDeltaQuote"></div></div>
      <div class="kpi"><div class="kpi-label">Saldo</div><div class="kpi-value" id="szSaldo">€0</div><div class="sz-delta" id="szDeltaSaldo"></div></div>
    </div>`;
  if (sz.basis) html += `<button onclick="szReset('${sz.id}')" style="padding: 6px 10px; font-size: 12px; background: #f3f4f6; border: 1px solid #d1d5db; border-radius: 6px; cursor: pointer; color: #374151; margin-bottom: 1rem;">↺ Auf ${esc(szMonthLabel(sz.basis))} zurücksetzen</button>`;
  order.forEach(key => {
    const ls = sz.lines.filter(l => szKatKey(l) === key);
    if (!ls.length) return;
    const spar = isSparKategorie(key), kn = (katById(key) || { name: ls[0].kat || '' }).name;
    html += `<div class="settings-card" style="margin-bottom: 0.75rem;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
        <div style="font-size: 14px; font-weight: 600;">${esc(kn)} <span style="font-size: 11px; color: #9ca3af; font-weight: 400;">${spar ? 'Sparen' : 'Ausgaben'}</span></div>
        <div style="font-size: 13px; font-weight: 600;" data-szcat="${esc(key)}"></div>
      </div>`;
    ls.forEach(l => {
      const mark = l.quelle === 'fix' ? '📌 ' : (l.quelle === 'spar' ? '🏦 ' : '');
      html += `<div style="display: flex; align-items: center; gap: 0.5rem; padding: 6px 10px; background: #f9fafb; border-radius: 6px; margin-bottom: 4px;">
        <span style="flex: 1; min-width: 0; font-size: 13px; color: #374151; overflow-wrap: anywhere;">${mark}${esc(l.name)}</span>
        <input type="number" step="0.01" value="${l.betrag === 0 ? '' : l.betrag}" placeholder="0" oninput="if (!this.validity.badInput) szEditLine('${l.id}', this.value)" onfocus="this.dataset.alt = this.value" onchange="szBetragPruefen(this, '${l.id}')" style="width: 96px; padding: 6px 8px; font-size: 14px; border: 1.5px solid #d1d5db; border-radius: 6px; box-sizing: border-box; text-align: right;">
        <button onclick="szDeleteLine('${l.id}')" style="padding: 4px 8px; font-size: 11px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 4px; cursor: pointer;" title="Zeile entfernen">🗑️</button>
      </div>`;
    });
    html += `</div>`;
  });
  if (!sz.lines.length) html += `<p style="font-size: 12px; color: #9ca3af; text-align: center; margin: 1rem 0;">Noch keine Zeilen. Füge unten die erste hinzu.</p>`;
  html += `<button onclick="openSzLine()" style="width: 100%; padding: 7px; font-size: 12px; background: #f0fdf4; border: 1px dashed #86efac; border-radius: 6px; cursor: pointer; color: #166534; font-weight: 500;">➕ Zeile hinzufügen</button>`;
  return html;
}

// Kennzahlen und Kategorie-Summen neu rechnen, ohne die Eingabefelder neu aufzubauen
function szUpdateKpis() {
  const sz = szFind(szOpenId);
  if (!sz) return;
  const t = szTotals(sz.income, sz.lines), ist = szIst(sz);
  const set = (id, txt) => { const e = document.getElementById(id); if (e) e.textContent = txt; };
  set('szAus', szFmt(t.aus)); set('szSpar', szFmt(t.spar)); set('szQuote', t.quote + '%'); set('szSaldo', szFmt(t.saldo));
  const sd = document.getElementById('szSaldo');
  if (sd) sd.className = 'kpi-value ' + (t.saldo >= 0 ? 'sz-pos' : 'sz-neg');
  const dl = (cur, base, unit) => {
    const d = Math.round(cur - base);
    if (!d) return 'wie Ist';
    return (d > 0 ? '+' : '−') + Math.abs(d).toLocaleString('de-DE') + unit + ' ggü. Ist';
  };
  set('szDeltaIncome', ist ? dl(t.income, ist.income, ' €') : '');
  set('szDeltaAus', ist ? dl(t.aus, ist.aus, ' €') : '');
  set('szDeltaSpar', ist ? dl(t.spar, ist.spar, ' €') : '');
  set('szDeltaQuote', ist ? dl(t.quote, ist.quote, ' Pkt.') : '');
  set('szDeltaSaldo', ist ? dl(t.saldo, ist.saldo, ' €') : '');
  document.querySelectorAll('#szHost [data-szcat]').forEach(el => {
    const key = el.getAttribute('data-szcat');   // getAttribute liefert den entschluesselten Namen
    el.textContent = szFmt(sz.lines.filter(l => szKatKey(l) === key).reduce((a, l) => a + (parseFloat(l.betrag) || 0), 0));
  });
}
// v5.2.0.2: Keine lesbare Zahl: zurück auf den Betrag vor dem Tippen (beim Tippen wird schon laufend gespeichert)
function szBetragPruefen(feld, zeile) {
  if (!feld.validity.badInput) return;
  const alt = parseFloat(feld.dataset.alt) || 0;
  betragZurueck(feld, alt);
  if (zeile) szEditLine(zeile, alt); else szEditIncome(alt);
}
function szEditIncome(v) {
  const sz = szFind(szOpenId); if (!sz) return;
  sz.income = parseFloat(v) || 0;
  szUpdateKpis(); szSave();
}
function szEditLine(id, v) {
  const sz = szFind(szOpenId); if (!sz) return;
  const l = sz.lines.find(x => x.id === id); if (!l) return;
  l.betrag = parseFloat(v) || 0;
  szUpdateKpis(); szSave();
}
function szDeleteLine(id) {
  const sz = szFind(szOpenId); if (!sz) return;
  sz.lines = sz.lines.filter(x => x.id !== id);
  saveAllData(); renderSzenarien();
}
function openSzenario(id) { szOpenId = id; renderSzenarien(); window.scrollTo(0, 0); }
function closeSzenario() { szOpenId = null; renderSzenarien(); window.scrollTo(0, 0); }

// Neues Szenario
let szRenameId = null;
function fillSzNewSelects() {
  const m = document.getElementById('szNewMonth'), y = document.getElementById('szNewYear');
  if (!m) return;
  fuelleJahre(y);   // v5.1.0
  if (!m.options.length) MONTHS.forEach((n, i) => m.add(new Option(n, i)));
}
function openSzNew() {
  szRenameId = null;
  fillSzNewSelects();
  document.getElementById('szNewTitle').textContent = '🆕 Neues Szenario';
  document.getElementById('szNewName').value = 'Szenario ' + (szList().length + 1);
  document.getElementById('szNewStartBox').style.display = 'block';
  document.getElementById('szNewStart').value = 'month';
  document.getElementById('szNewMonth').value = String(currentMonth);
  document.getElementById('szNewYear').value = String(currentYear);
  szNewStartChanged();
  document.getElementById('szNewModal').style.display = 'flex';
  document.getElementById('szNewName').focus();
}
function szNewStartChanged() {
  const month = document.getElementById('szNewStart').value === 'month';
  document.getElementById('szNewMonthRow').style.display = month ? 'flex' : 'none';
  document.getElementById('szNewHint').textContent = month
    ? 'Einnahmen, Fixkosten, Sparkonten und die Posten-Beträge dieses Monats werden als Kopie übernommen.'
    : 'Du startest ohne Zahlen und fügst Einnahmen und Zeilen selbst hinzu.';
}
function closeSzNew() { document.getElementById('szNewModal').style.display = 'none'; szRenameId = null; }
function saveSzNew() {
  const name = document.getElementById('szNewName').value.trim();
  if (!name) { alert('Name ist erforderlich!'); return; }
  if (szRenameId) {
    const sz = szFind(szRenameId); if (sz) sz.name = name;
    closeSzNew(); saveAllData(); renderSzenarien(); return;
  }
  const sz = { id: generateId(), name, income: 0, basis: null, lines: [], created: Date.now() };
  if (document.getElementById('szNewStart').value === 'month') {
    const y = parseInt(document.getElementById('szNewYear').value), m = parseInt(document.getElementById('szNewMonth').value);
    const b = szBasisFromMonth(y, m);
    sz.income = b.income; sz.lines = b.lines; sz.basis = { y, m };
  }
  szList().push(sz);
  closeSzNew(); saveAllData();
  szOpenId = sz.id; renderSzenarien(); window.scrollTo(0, 0);
}
function szRename(id) {
  const sz = szFind(id); if (!sz) return;
  szRenameId = id;
  document.getElementById('szNewTitle').textContent = '✏️ Szenario umbenennen';
  document.getElementById('szNewName').value = sz.name;
  document.getElementById('szNewStartBox').style.display = 'none';
  document.getElementById('szNewModal').style.display = 'flex';
  document.getElementById('szNewName').focus();
}
function szDuplicate(id) {
  const sz = szFind(id); if (!sz) return;
  const c = JSON.parse(JSON.stringify(sz));
  c.id = generateId(); c.name = sz.name + ' (Kopie)'; c.created = Date.now();
  c.lines.forEach(l => { l.id = generateId(); });
  szList().push(c); saveAllData(); renderSzenarien();
}
function szDelete(id) {
  const sz = szFind(id); if (!sz) return;
  // v4.26.0.1: eigenes Bestaetigungs-Modal statt confirm() (confirm() wird in manchen Umgebungen blockiert)
  openCloudConfirm('Szenario löschen', 'Szenario "' + sz.name + '" löschen?\nDeine echten Daten bleiben unverändert.', 'Löschen', true, () => {
    const u = allData.users[currentUser];
    u.szenarien = szList().filter(x => x.id !== id);
    if (szOpenId === id) szOpenId = null;
    saveAllData(); renderSzenarien();
  });
}
function szReset(id) {
  const sz = szFind(id); if (!sz || !sz.basis) return;
  openCloudConfirm('Szenario zurücksetzen', 'Alle Änderungen in diesem Szenario verwerfen und auf ' + szMonthLabel(sz.basis) + ' zurücksetzen?', 'Zurücksetzen', true, () => {
    const b = szBasisFromMonth(sz.basis.y, sz.basis.m);
    sz.income = b.income; sz.lines = b.lines;
    saveAllData(); renderSzenarien();
  });
}
// Zeile hinzufuegen
function openSzLine() {
  const sel = document.getElementById('szLineKat');
  sel.innerHTML = '';
  getKategorien().forEach(k => sel.add(new Option(k.name + ' (' + (k.tag === 'sparen' ? 'Sparen' : 'Ausgaben') + ')', k.id)));
  document.getElementById('szLineName').value = '';
  document.getElementById('szLineAmount').value = '';
  document.getElementById('szLineModal').style.display = 'flex';
  document.getElementById('szLineName').focus();
}
function closeSzLine() { document.getElementById('szLineModal').style.display = 'none'; }
function saveSzLine() {
  const sz = szFind(szOpenId); if (!sz) return;
  const name = document.getElementById('szLineName').value.trim();
  const katId = document.getElementById('szLineKat').value;
  if (!name) { alert('Name ist erforderlich!'); return; }
  if (!katId) { alert('Bitte eine Kategorie wählen. Kategorien legst du im Budgetplaner an.'); return; }
  if (document.getElementById('szLineAmount').validity.badInput) { betragZurueck(document.getElementById('szLineAmount'), 0); return; }
  sz.lines.push({ id: generateId(), katId, name, betrag: parseFloat(document.getElementById('szLineAmount').value) || 0, quelle: 'neu' });
  closeSzLine(); saveAllData(); renderSzenarien();
}

