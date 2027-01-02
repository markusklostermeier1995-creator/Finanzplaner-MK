// ============================================================
// 🆕 NEUE BENUTZERVERWALTUNG - SAUBERE VERSION
// ============================================================

// ============================================================
// v4.6.6: KATEGORIEN VERWALTUNG UI
// ============================================================

let currentKategorieId = null; // für Edit-Modus

function renderKategorienTab() {
  const kategorien = getKategorien();
  const container = document.getElementById('kategorienContainer');
  if (!container) return;

  if (kategorien.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 3rem 1rem; color: #9ca3af;">
        <div style="font-size: 36px; margin-bottom: 1rem;">🏷️</div>
        <p style="font-size: 14px; font-weight: 500; color: #6b7280; margin-bottom: 0.5rem;">Noch keine Kategorien vorhanden</p>
        <p style="font-size: 12px;">Erstelle deine erste Kategorie mit dem Button oben.</p>
      </div>`;
    return;
  }

  container.innerHTML = kategorien.map(kat => {
    const tagColor = kat.tag === 'sparen' ? '#059669' : '#2563eb';
    const tagBg   = kat.tag === 'sparen' ? '#d1fae5' : '#dbeafe';
    const tagLabel = kat.tag === 'sparen' ? '💰 Sparen' : '📤 Ausgaben';
    const postenCount = kat.posten.length;

    const postenNames = postenCount > 0 ? kat.posten.map(p => esc(p.name) + (postenHasRange(p) ? ' (' + esc(postenRangeText(p)) + ')' : '')).join(', ') : 'Noch keine Posten (in der Budgetplanung anlegen)';

    return `
      <div style="background: white; border: 1px solid #e5e7eb; border-radius: 12px; margin-bottom: 0.5rem; padding: 0.875rem 1rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;">
          <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; min-width: 0;">
            <span style="font-size: 14px; font-weight: 600; color: #111827;">${esc(kat.name)}</span>
            <span style="font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 20px; background: ${tagBg}; color: ${tagColor};">${tagLabel}</span>
            <span style="font-size: 11px; color: #9ca3af;">${postenCount} Posten</span>
          </div>
          <div style="display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0;">
            <button onclick="openKategorieModal('${kat.id}')" style="padding: 4px 9px; font-size: 11px; background: #f3f4f6; border: 1px solid #d1d5db; border-radius: 5px; cursor: pointer; color: #374151;">✏️ Bearbeiten</button>
            <button onclick="openKategorieDeleteModal('${kat.id}')" style="padding: 4px 9px; font-size: 11px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 5px; cursor: pointer; color: #991b1b;">🗑️</button>
          </div>
        </div>
        <p style="font-size: 11px; color: #9ca3af; margin: 0.5rem 0 0 0;">${postenNames}</p>
      </div>`;
  }).join('');
}

// v5.2.1.1: Umlaute zählen mit, Namen nur aus Symbolen werden als Ganzes verglichen
function postenKey(n) { return String(n).replace(/[^\p{L}\p{N}]/gu, '').toLowerCase() || String(n).trim(); }

function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function toggleKategorieAccordion(katId) {
  const body  = document.getElementById('accordion-body-' + katId);
  const arrow = document.getElementById('accordion-arrow-' + katId);
  if (!body) return;
  const isOpen = body.style.display !== 'none';
  body.style.display  = isOpen ? 'none' : 'block';
  if (arrow) arrow.style.transform = isOpen ? '' : 'rotate(180deg)';
}

function openKategorieModal(katId = null) {
  currentKategorieId = katId;
  const modal = document.getElementById('kategorieModal');
  const title = document.getElementById('kategorieModalTitle');
  const nameInput = document.getElementById('kategorieModalName');

  if (katId) {
    const kat = getKategorien().find(k => k.id === katId);
    if (!kat) return;
    title.textContent = '✏️ Kategorie bearbeiten';
    nameInput.value = kat.name;
    document.querySelector(`input[name="kategorieTag"][value="${kat.tag}"]`).checked = true;
  } else {
    title.textContent = '🆕 Neue Kategorie';
    nameInput.value = '';
    document.querySelector('input[name="kategorieTag"][value="ausgaben"]').checked = true;
  }

  modal.style.display = 'flex';
  nameInput.focus();
}

function closeKategorieModal() {
  document.getElementById('kategorieModal').style.display = 'none';
  currentKategorieId = null;
}

function saveKategorieFromModal() {
  const name = document.getElementById('kategorieModalName').value.trim();
  const tag = document.querySelector('input[name="kategorieTag"]:checked').value;

  if (!name) { alert('Name ist erforderlich!'); return; }

  const user = allData.users[currentUser];
  initKategorien(user);

  if (currentKategorieId) {
    // Bearbeiten
    const kat = user.kategorien.find(k => k.id === currentKategorieId);
    if (kat) {
      kat.name = name;   // v5.0.0: alles andere verweist auf die ID, Umbenennen ändert nur den Namen
      kat.tag = tag;
    }
  } else {
    // Neu
    user.kategorien.push({ id: generateId(), name, tag, posten: [] });
  }

  saveAllData();
  closeKategorieModal();
  renderKategorienTab();
  inputsDirty = true;  // v4.7.3: Kategorie-Struktur geändert → Tab 0 neu rendern
  lastActiveTab = -1; // v4.7.2.2: Force Re-Render aller Tabs nach Kategorie-Änderung
}

function openKategorieDeleteModal(katId) {
  const kat = getKategorien().find(k => k.id === katId);
  if (!kat) return;
  currentKategorieId = katId;
  document.getElementById('kategorieDeleteName').textContent = kat.name;

  // v4.6.9.5: Betroffene Fixkosten + Sparkonten zählen
  const user = allData.users[currentUser];
  const allYears = Object.keys(user.fixkosten || {});
  let fixCount = 0, sparCount = 0;
  allYears.forEach(year => {
    fixCount += (user.fixkosten[year] || []).filter(i => i.katId === kat.id).length;
  });
  Object.keys(user.sparkonten || {}).forEach(year => {
    sparCount += (user.sparkonten[year] || []).filter(i => i.katId === kat.id).length;
  });

  const warningEl = document.getElementById('kategorieDeleteWarning');
  // v5.2.0.2: auch die Beträge aus der Budgetplanung nennen
  const monate = [].concat(...kat.posten.map(p => Object.keys(user.plan || {}).filter(key => postenActiveIdx(p, ymIdx(key)) && (user.plan[key].posten || {})[p.id])));
  const betragJahre = [...new Set(monate.map(key => key.slice(0, 4)))].sort();
  if (fixCount > 0 || sparCount > 0 || monate.length > 0) {
    let warningText = '⚠️ Das wird mit der Kategorie gelöscht, in allen Jahren:<br>';
    if (monate.length > 0) warningText += `• <strong>${monate.length}</strong> ${monate.length === 1 ? 'Betrag' : 'Beträge'} aus der Budgetplanung (${betragJahre.join(', ')})<br>`;
    if (fixCount > 0) warningText += `• <strong>${fixCount}</strong> Fixkosten-Einträge<br>`;
    if (sparCount > 0) warningText += `• <strong>${sparCount}</strong> Sparkonten-Einträge<br>`;
    warningEl.innerHTML = warningText;
    warningEl.style.display = 'block';
  } else {
    warningEl.style.display = 'none';
  }

  document.getElementById('kategorieDeleteModal').style.display = 'flex';
}

function closeKategorieDeleteModal() {
  document.getElementById('kategorieDeleteModal').style.display = 'none';
  currentKategorieId = null;
}

function confirmDeleteKategorie() {
  const user = allData.users[currentUser];
  const kat = user.kategorien.find(k => k.id === currentKategorieId);
  if (!kat) { closeKategorieDeleteModal(); return; }

  // v4.6.9.5: Fixkosten + Sparkonten mit dieser Kategorie ebenfalls löschen
  Object.keys(user.fixkosten || {}).forEach(year => {
    user.fixkosten[year] = (user.fixkosten[year] || []).filter(i => i.katId !== kat.id);
  });
  Object.keys(user.sparkonten || {}).forEach(year => {
    user.sparkonten[year] = (user.sparkonten[year] || []).filter(i => i.katId !== kat.id);
  });
  ['fixkosten', 'sparkonten'].forEach(kind => reihenJahre(kind).forEach(year => Object.values(reihenMerk(kind, year)).filter(i => i.katId === kat.id).forEach(i => reihenMerkLoeschen(kind, year, i.id))));   // v5.2.0.1

  kat.posten.forEach(p => deletePostenAmounts(user, p, () => true));
  (user.szenarien || []).forEach(sz => sz.lines.forEach(l => { if (l.katId === kat.id) { l.kat = kat.name; delete l.katId; } }));   // Szenarien behalten die Zeile

  // Kategorie selbst löschen
  user.kategorien = user.kategorien.filter(k => k.id !== currentKategorieId);
  saveAllData();
  closeKategorieDeleteModal();
  renderKategorienTab();
  // Charts + Summary aktualisieren
  updateSummary();
  inputsDirty = true;  // v4.7.3: Kategorie gelöscht → Tab 0 neu rendern
  lastActiveTab = -1; // v4.7.2.2: Force Re-Render aller Tabs nach Kategorie-Löschen
}

