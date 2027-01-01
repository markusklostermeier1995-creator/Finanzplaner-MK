

function renderFixkosten() {
  try {
    ensureSerienForYear('fixkosten', currentYear);
    // Safety check
    if (!currentUser || !allData.users || !allData.users[currentUser]) {
      console.warn('renderFixkosten: Missing user data');
      return;
    }
    
    if (!allData.users[currentUser].fixkosten) allData.users[currentUser].fixkosten = {};
    // WICHTIG: Nicht automatisch ein leeres Array erstellen!
    // Das verhindert dass leere Fixkosten angelegt werden
    const fixkosten = serienList('fixkosten');
    
    // Gruppiere Fixkosten nach Kategorie
    const groupedByCategory = {};
    fixkosten.forEach((item, idx) => {
      let category = serieKatName(item);
      // v4.6.9.5: Kategorie nicht mehr vorhanden → als Warnung markieren
      if (!category) {
        category = '⚠️ Keine Kategorie';
      } else if (!katById(item.katId)) {
        category = `⚠️ Kategorie "${category}" gelöscht`;
      }
      if (!groupedByCategory[category]) groupedByCategory[category] = [];
      groupedByCategory[category].push({ ...item, idx });
    });
    
    const totalItems = fixkosten.length;
    const totalMonthly = fixkosten.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + (item.type === 'jahresausgabe' ? item.betrag / 12 : item.betrag);
    }, 0);
    
    // Überprüfe ob die Section collapsiert sein sollte (aus localStorage)
    const isCollapsed = localStorage.getItem('fixkostenSectionCollapsed') === 'true';
    
    // v4.1.0: OPTIMIZATION - Array statt String Concatenation
    const htmlParts = [];
    
    htmlParts.push('<div class="settings-card" style="padding: 0; border-radius: 8px; overflow: hidden;">');
    
    // Collapsible Section Header
    htmlParts.push(`<div class="fixkosten-section-header ${isCollapsed ? 'collapsed' : ''}" onclick="toggleFixkostenSection()">
    <span>
      <span style="font-weight: 700;">💰 Fixkosten verwalten</span>
      <span style="font-weight: 400; margin-left: 1rem; opacity: 0.9;">${totalItems} Einträge • €${totalMonthly.toFixed(2)}/Monat</span>
    </span>
    <span class="toggle-icon">▼</span>
  </div>`);
  
  // Collapsible Section Content
  htmlParts.push(`<div class="fixkosten-section-content ${isCollapsed ? 'collapsed' : ''}" id="fixkostenSectionContent">`);
  
  htmlParts.push('<button onclick="addFixkosten()" class="btn-success" style="padding: 8px 12px; font-size: 12px; margin-bottom: 1rem; width: 100%;">+ Neue Fixkosten</button>');
  
  // Sortiere Kategorien alphabetisch
  const sortedCategories = Object.keys(groupedByCategory).sort();
  
  sortedCategories.forEach(category => {
    const items = groupedByCategory[category];
    const total = items.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + (item.type === 'jahresausgabe' ? item.betrag / 12 : item.betrag);
    }, 0);
    
    const categoryId = 'accordion-' + category.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    
    htmlParts.push(`<div class="accordion-header" onclick="toggleAccordion('${categoryId}')">
      <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 1rem;">
        <div>
          <div style="font-size: 13px; font-weight: 600;">${category}</div>
          <div style="font-size: 11px; color: #999; font-weight: normal;">${items.length} Einträge • €${total.toFixed(2)}/Monat</div>
        </div>
        <div class="accordion-toggle">▼</div>
      </div>
    </div>`);
    
    htmlParts.push(`<div id="${categoryId}" class="accordion-content">`);
    
    items.forEach(item => {
      const monthlyAmount = item.type === 'jahresausgabe' ? (item.betrag / 12).toFixed(2) : item.betrag.toFixed(2);
      const standardBadge = item.isStandard ? '<span style="display: inline-block; background: #3B82F6; color: white; padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: 600; margin-left: 0.5rem;">📌 STANDARD</span>' : '';
      htmlParts.push(`<div class="fixkosten-item" style="cursor: pointer; background: ${item.isStandard ? '#eff6ff' : '#f9fafb'}; border: 1px solid ${item.isStandard ? '#bfdbfe' : '#e5e7eb'}; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem;" onclick="openFixkostenModal(${item.idx})">
        <div style="flex: 1; min-width: 150px;">
          <div style="font-size: 13px; font-weight: 600; color: #333;">${item.name}${standardBadge}</div>
          <div style="font-size: 11px; color: #999; margin-top: 0.25rem;">${item.type === 'jahresausgabe' ? 'Jahresausgabe' : 'Monatsausgabe'}${serieBadgeHtml(item)}${endeBadgeHtml(item)}</div>
        </div>
        <div style="text-align: right; min-width: 80px;">
          <div style="font-size: 13px; font-weight: 600; color: #3B82F6;">€${monthlyAmount}</div>
          <div style="font-size: 11px; color: #999;">pro Monat</div>
        </div>
        <button onclick="openDeleteConfirm(event, ${item.idx}, '${item.name.replace(/'/g, "\\'")}'); return false;" class="btn-danger" style="padding: 6px 10px; font-size: 12px; flex-shrink: 0; margin-left: auto;">✕</button>
      </div>`);
    });
    
    htmlParts.push('</div>');
  });
  
  htmlParts.push('</div></div>');
  
  // v4.1.0: Join array EINMAL statt vieler += Operationen!
  const html = htmlParts.join('');
  
  DOM_CACHE.fixkostenCategoryContainer.innerHTML = html;
  updateFixkostenMonthlyDisplay();
  } catch (e) {
    console.error('renderFixkosten error:', e);
    // Render error message instead of crashing
    const container = DOM_CACHE.fixkostenCategoryContainer;
    if (container) {
      container.innerHTML = '<div class="settings-card"><p style="color: #666;">⚠️ Fehler beim Laden der Fixkosten</p></div>';
    }
  }
}

function toggleFixkostenSection() {
  const content = document.getElementById('fixkostenSectionContent');
  const header = document.querySelector('.fixkosten-section-header');
  
  if (content.classList.contains('collapsed')) {
    // Öffnen
    content.classList.remove('collapsed');
    header.classList.remove('collapsed');
    localStorage.setItem('fixkostenSectionCollapsed', 'false');
  } else {
    // Schließen
    content.classList.add('collapsed');
    header.classList.add('collapsed');
    localStorage.setItem('fixkostenSectionCollapsed', 'true');
  }
}

function toggleSparkontenSection() {
  const content = document.getElementById('sparkontenSectionContent');
  const header = content ? content.previousElementSibling : null;
  
  if (!content || !header) return;
  
  if (content.classList.contains('collapsed')) {
    // Öffnen
    content.classList.remove('collapsed');
    header.classList.remove('collapsed');
    localStorage.setItem('sparkontenSectionCollapsed', 'false');
  } else {
    // Schließen
    content.classList.add('collapsed');
    header.classList.add('collapsed');
    localStorage.setItem('sparkontenSectionCollapsed', 'true');
  }
}


function renderSparkonten() {
  try {
    ensureSerienForYear('sparkonten', currentYear);
    // Safety check
    if (!currentUser || !allData.users || !allData.users[currentUser]) {
      console.warn('renderSparkonten: Missing user data');
      return;
    }
    
    if (!allData.users[currentUser].sparkonten) allData.users[currentUser].sparkonten = {};
    // WICHTIG: Nicht automatisch ein leeres Array erstellen!
    // Das verhindert dass leere Sparkonten angelegt werden
    const sparkonten = serienList('sparkonten');
    
    // Gruppiere Sparkonten nach Kategorie
    const groupedByCategory = {};
    sparkonten.forEach((item, idx) => {
      let category = serieKatName(item);
      // v4.6.9.5: Kategorie nicht mehr vorhanden → als Warnung markieren
      if (!category) {
        category = '⚠️ Keine Kategorie';
      } else if (!katById(item.katId)) {
        category = `⚠️ Kategorie "${category}" gelöscht`;
      }
      if (!groupedByCategory[category]) groupedByCategory[category] = [];
      groupedByCategory[category].push({ ...item, idx });
    });
    
    const totalItems = sparkonten.length;
    const totalMonthly = sparkonten.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + (item.type === 'jahresausgabe' ? item.betrag / 12 : item.betrag);
    }, 0);
    
    // Überprüfe ob die Section collapsiert sein sollte (aus localStorage)
    const isCollapsed = localStorage.getItem('sparkontenSectionCollapsed') === 'true';
    
    // v4.1.0: OPTIMIZATION - Array statt String Concatenation
    const htmlParts = [];
    
    htmlParts.push('<div class="settings-card" style="padding: 0; border-radius: 8px; overflow: hidden;">');
    
    // Collapsible Section Header
  htmlParts.push(`<div class="fixkosten-section-header ${isCollapsed ? 'collapsed' : ''}" onclick="toggleSparkontenSection()">
    <span>
      <span style="font-weight: 700;">🏦 Sparkonten verwalten</span>
      <span style="font-weight: 400; margin-left: 1rem; opacity: 0.9;">${totalItems} Einträge • €${totalMonthly.toFixed(2)}/Monat</span>
    </span>
    <span class="toggle-icon">▼</span>
  </div>`);
  
  // Collapsible Section Content
  htmlParts.push(`<div class="fixkosten-section-content ${isCollapsed ? 'collapsed' : ''}" id="sparkontenSectionContent">`);
  
  htmlParts.push('<button onclick="addSparkonten()" class="btn-success" style="padding: 8px 12px; font-size: 12px; margin-bottom: 1rem; width: 100%;">+ Neuer Sparkonten</button>');
  
  // Sortiere Kategorien alphabetisch
  const sortedCategories = Object.keys(groupedByCategory).sort();
  
  sortedCategories.forEach(category => {
    const items = groupedByCategory[category];
    const total = items.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + (item.type === 'jahresausgabe' ? item.betrag / 12 : item.betrag);
    }, 0);
    
    const categoryId = 'accordion-' + category.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    const isWarning = category.startsWith('⚠️');
    
    // v4.7.2.3: Warning-Kategorie bekommt direkten "Alle löschen"-Button
    if (isWarning) {
      const idxList = items.map(i => i.idx).join(',');
      htmlParts.push(`<div style="background: #fef3c7; border: 1px solid #fbbf24; border-radius: 8px; padding: 0.75rem; margin-bottom: 0.5rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem;">
        <div>
          <div style="font-size: 13px; font-weight: 600; color: #92400e;">${category}</div>
          <div style="font-size: 11px; color: #b45309;">${items.length} Einträge • €${total.toFixed(2)}/Monat — Kategorie nicht mehr vorhanden</div>
        </div>
        <button onclick="deleteOrphanedSparkonten([${idxList}])" class="btn-danger" style="padding: 6px 10px; font-size: 12px; white-space: nowrap; flex-shrink: 0;">🗑️ Alle löschen</button>
      </div>`);
      return;
    }
    
    htmlParts.push(`<div class="accordion-header" onclick="toggleAccordion('${categoryId}')">
      <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 1rem;">
        <div>
          <div style="font-size: 13px; font-weight: 600;">${category}</div>
          <div style="font-size: 11px; color: #999; font-weight: normal;">${items.length} Einträge • €${total.toFixed(2)}/Monat</div>
        </div>
        <div class="accordion-toggle">▼</div>
      </div>
    </div>`);
    
    htmlParts.push(`<div id="${categoryId}" class="accordion-content">`);
    
    items.forEach(item => {
      const monthlyAmount = item.type === 'jahresausgabe' ? (item.betrag / 12).toFixed(2) : item.betrag.toFixed(2);
      const sparenBadge = '<span style="display: inline-block; background: #16a34a; color: white; padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: 600; margin-left: 0.5rem;">🏦 SPAREN</span>';
      htmlParts.push(`<div class="fixkosten-item" style="cursor: pointer; background: #f0fdf4; border: 1px solid #86efac; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem;" onclick="openSparkontenModal(${item.idx})">
        <div style="flex: 1; min-width: 150px;">
          <div style="font-size: 13px; font-weight: 600; color: #333;">${item.name}${sparenBadge}</div>
          <div style="font-size: 11px; color: #999; margin-top: 0.25rem;">${item.type === 'jahresausgabe' ? 'Jahresausgabe' : 'Monatsausgabe'}${serieBadgeHtml(item)}${endeBadgeHtml(item)}</div>
        </div>
        <div style="text-align: right; min-width: 80px;">
          <div style="font-size: 13px; font-weight: 600; color: #16a34a;">€${monthlyAmount}</div>
          <div style="font-size: 11px; color: #999;">pro Monat</div>
        </div>
        <button onclick="openDeleteConfirmSparkonten(event, ${item.idx}, '${item.name.replace(/'/g, "\\'")}'); return false;" class="btn-danger" style="padding: 6px 10px; font-size: 12px; flex-shrink: 0; margin-left: auto;">✕</button>
      </div>`);
    });
    
    htmlParts.push('</div>');
  });
  
  htmlParts.push('</div></div>');
  
  // v4.1.0: Join array EINMAL statt vieler += Operationen!
  const html = htmlParts.join('');
  
  DOM_CACHE.sparkontenCategoryContainer.innerHTML = html;
  updateSparkontenMonthlyDisplay();
  } catch (e) {
    console.error('renderSparkonten error:', e);
    // Render error message instead of crashing
    const container = DOM_CACHE.sparkontenCategoryContainer;
    if (container) {
      container.innerHTML = '<div class="settings-card"><p style="color: #666;">⚠️ Fehler beim Laden der Sparkonten</p></div>';
    }
  }
}

function toggleAccordion(categoryId) {
  const content = document.getElementById(categoryId);
  const header = content.previousElementSibling;
  
  if (content.classList.contains('active')) {
    content.classList.remove('active');
    header.classList.remove('active');
  } else {
    content.classList.add('active');
    header.classList.add('active');
  }
}

function addFixkosten() {
  // Öffne Modal für NEUE Fixkosten (idx = -1)
  // NICHT speichern! Nur Modal öffnen!
  openFixkostenModal(-1, true);
}

function addSparkonten() {
  // Öffne Modal für NEUE Sparkonten (idx = -1)
  // NICHT speichern! Nur Modal öffnen!
  openSparkontenModal(-1, true);
}


// Modal Funktionen
function openFixkostenModal(idx, isNew = false) {
  // Global Variable speichern für saveFixkostenFromModal
  window.currentFixkostenIdx = idx;
  
  const modal = document.getElementById('fixkostenModal');
  const titleElem = document.getElementById('modalTitle');
  const typeElem = document.getElementById('modalType');
  const categoryElem = document.getElementById('modalCategory');
  const nameElem = document.getElementById('modalName');
  const betragElem = document.getElementById('modalBetrag');
  
  // v4.6.9.6: Nur Ausgaben-Kategorien für Fixkosten
  categoryElem.innerHTML = '<option value="">-- Kategorie wählen --</option>';
  getKategorien().filter(kat => kat.tag === 'ausgaben').forEach(kat => {
    const option = document.createElement('option');
    option.value = kat.id;
    option.textContent = kat.name;
    categoryElem.appendChild(option);
  });
  
  if (isNew) {
    // Neue Fixkosten
    titleElem.textContent = '🆕 Neue Fixkosten';
    typeElem.value = 'monatsausgabe';
    categoryElem.value = '';
    nameElem.value = '';
    betragElem.value = '';
  } else {
    // Vorhandene Fixkosten bearbeiten
    const item = allData.users[currentUser].fixkosten[currentYear][idx];
    titleElem.textContent = '✏️ Fixkosten bearbeiten';
    typeElem.value = item.type || 'monatsausgabe';
    categoryElem.value = item.katId || '';
    nameElem.value = item.name || '';
    betragElem.value = item.betrag || '';
  }
  
  { const _it = isNew ? null : serienList('fixkosten')[idx]; fillSerieScope('modalScope', 'modalScopeHint', serieScopeOptions(_it, isNew)); fillBisFields('modalBisMonat', 'modalBisJahr', _it); }
    modal.classList.add('active');
  nameElem.focus();
}

function openSparkontenModal(idx, isNew = false) {
  // Global Variable speichern für saveSparkontenFromModal
  window.currentSparkontenIdx = idx;
  
  const modal = document.getElementById('sparkontenModal');
  const titleElem = document.getElementById('sparkontenModalTitle');
  const typeElem = document.getElementById('sparkontenModalType');
  const categoryElem = document.getElementById('sparkontenModalCategory');
  const nameElem = document.getElementById('sparkontenModalName');
  const betragElem = document.getElementById('sparkontenModalBetrag');
  
  // v4.6.9.6: Nur Sparen-Kategorien für Sparkonten
  categoryElem.innerHTML = '<option value="">-- Kategorie wählen --</option>';
  getKategorien().filter(kat => kat.tag === 'sparen').forEach(kat => {
    const option = document.createElement('option');
    option.value = kat.id;
    option.textContent = kat.name;
    categoryElem.appendChild(option);
  });
  
  if (isNew) {
    // Neuer Sparkonten
    titleElem.textContent = '🆕 Neuer Sparkonten';
    typeElem.value = 'monatsausgabe';
    categoryElem.value = '';
    nameElem.value = '';
    betragElem.value = '';
  } else {
    // Vorhandener Sparkonten bearbeiten
    const item = allData.users[currentUser].sparkonten[currentYear][idx];
    titleElem.textContent = '✏️ Sparkonten bearbeiten';
    typeElem.value = item.type || 'monatsausgabe';
    categoryElem.value = item.katId || '';
    nameElem.value = item.name || '';
    betragElem.value = item.betrag || '';
  }
  
  { const _it = isNew ? null : serienList('sparkonten')[idx]; fillSerieScope('sparkontenModalScope', 'sparkontenModalScopeHint', serieScopeOptions(_it, isNew)); fillBisFields('sparkontenBisMonat', 'sparkontenBisJahr', _it); }
    modal.classList.add('active');
  nameElem.focus();
}

function closeFixkostenModal() {
  const modal = document.getElementById('fixkostenModal');
  modal.classList.remove('active');
  window.currentFixkostenIdx = null;
}

function closeSparkontenModal() {
  const modal = document.getElementById('sparkontenModal');
  modal.classList.remove('active');
  window.currentSparkontenIdx = null;
}

function saveFixkostenFromModal() {
  const idx = window.currentFixkostenIdx;
  if (idx === null || idx === undefined) return;
  
  const typeElem = document.getElementById('modalType');
  const categoryElem = document.getElementById('modalCategory');
  const nameElem = document.getElementById('modalName');
  const betragElem = document.getElementById('modalBetrag');
  
  const type = typeElem.value;
  const katId = categoryElem.value;
  const category = (katById(katId) || {}).name;
  const name = nameElem.value.trim();
  const betrag = parseFloat(betragElem.value) || 0;
  
  // Validierung - v4.6.9.4: Inline statt alert()
  if (!name) {
    nameElem.style.border = '2px solid #dc2626';
    nameElem.placeholder = '⚠️ Name erforderlich!';
    nameElem.focus();
    setTimeout(() => { nameElem.style.border = ''; nameElem.placeholder = 'z.B. Netflix'; }, 3000);
    return;
  }
  
  if (!category) {
    categoryElem.style.border = '2px solid #dc2626';
    categoryElem.focus();
    setTimeout(() => { categoryElem.style.border = ''; }, 3000);
    return;
  }
  
  if (betrag <= 0) {
    betragElem.style.border = '2px solid #dc2626';
    betragElem.placeholder = '⚠️ Betrag erforderlich!';
    betragElem.focus();
    setTimeout(() => { betragElem.style.border = ''; betragElem.placeholder = '0.00'; }, 3000);
    return;
  }

  // Daten speichern
  if (!allData.users[currentUser].fixkosten[currentYear]) {
    allData.users[currentUser].fixkosten[currentYear] = [];
  }
  
  // Wenn idx === -1, dann NEUE Fixkosten (push), sonst UPDATE (array access)
  // v4.12.0: Gültigkeit (nur dieses Jahr / ab diesem Jahr / alle Jahre)
  const _scopeEl = document.getElementById('modalScope');
  serienSaveItem('fixkosten', idx, { type: type, katId: katId, category: undefined, name: name, betrag: betrag, bis: bisFromModal('modalBisMonat', 'modalBisJahr') }, _scopeEl ? _scopeEl.value : 'year');
  
  saveAllData();
  closeFixkostenModal();
  
  // v4.2.0: Invalidiere Chart Cache damit neue Daten berechnet werden!
  fixkostenChartCache.data = null;
  
  // ✨ v3.8.0: Re-render both tabs to show changes
  renderFixkosten();
  renderInputs();  // Update input tab with new fixkosten items
  waitForChartJS(() => renderFixkostenChart());
  updateFixkostenMonthlyDisplay();
  updateSummary();
  
  // Success Message anzeigen
  showFixkostenSuccessMessage(`✓ "${name}" erfolgreich gespeichert!`);
  
  // Accordion wieder öffnen für die gespeicherte Kategorie
  setTimeout(() => {
    const categoryId = 'accordion-' + category.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    const content = document.getElementById(categoryId);
    const header = content ? content.previousElementSibling : null;
    
    if (content && header) {
      content.classList.add('active');
      header.classList.add('active');
    }
  }, 100);
}

function saveSparkontenFromModal() {
  const idx = window.currentSparkontenIdx;
  if (idx === null || idx === undefined) return;
  
  const typeElem = document.getElementById('sparkontenModalType');
  const categoryElem = document.getElementById('sparkontenModalCategory');
  const nameElem = document.getElementById('sparkontenModalName');
  const betragElem = document.getElementById('sparkontenModalBetrag');
  
  const type = typeElem.value;
  const katId = categoryElem.value;
  const category = (katById(katId) || {}).name;
  const name = nameElem.value.trim();
  const betrag = parseFloat(betragElem.value) || 0;
  
  // Validierung - v4.6.9.4: Inline statt alert()
  if (!name) {
    nameElem.style.border = '2px solid #dc2626';
    nameElem.placeholder = '⚠️ Name erforderlich!';
    nameElem.focus();
    setTimeout(() => { nameElem.style.border = ''; nameElem.placeholder = 'z.B. Notfallfonds'; }, 3000);
    return;
  }
  
  if (!category) {
    categoryElem.style.border = '2px solid #dc2626';
    categoryElem.focus();
    setTimeout(() => { categoryElem.style.border = ''; }, 3000);
    return;
  }
  
  if (betrag <= 0) {
    betragElem.style.border = '2px solid #dc2626';
    betragElem.placeholder = '⚠️ Betrag erforderlich!';
    betragElem.focus();
    setTimeout(() => { betragElem.style.border = ''; betragElem.placeholder = '0.00'; }, 3000);
    return;
  }

  // Daten speichern
  if (!allData.users[currentUser].sparkonten[currentYear]) {
    allData.users[currentUser].sparkonten[currentYear] = [];
  }
  
  // Wenn idx === -1, dann NEUE Sparkonten (push), sonst UPDATE (array access)
  // v4.12.0: Gültigkeit (nur dieses Jahr / ab diesem Jahr / alle Jahre)
  const _scopeEl = document.getElementById('sparkontenModalScope');
  serienSaveItem('sparkonten', idx, { type: type, katId: katId, category: undefined, name: name, betrag: betrag, bis: bisFromModal('sparkontenBisMonat', 'sparkontenBisJahr') }, _scopeEl ? _scopeEl.value : 'year');
  
  saveAllData();
  closeSparkontenModal();
  
  // v4.2.0: Invalidiere Chart Cache damit neue Daten berechnet werden!
  sparkontenChartCache.data = null;
  
  // ✨ v3.8.0: Re-render both tabs to show changes
  renderSparkonten();
  // Nur renderInputs() wenn Tab 0 aktiv ist (nicht im Tab 2!)
  const activeTab = document.querySelector('.tab-content.active');
  if (activeTab && activeTab.id === 'tab0') {
    renderInputs();  // Update input tab with new sparkonten items
  }
  updateSparkontenMonthlyDisplay();
  waitForChartJS(() => renderSparkontenChart());  // v4.2.0: Render chart!
  updateSummary();
  
  // Success Message anzeigen
  showSparkontenSuccessMessage(`✓ "${name}" erfolgreich gespeichert!`);
  
  // Accordion wieder öffnen für die gespeicherte Kategorie
  setTimeout(() => {
    const categoryId = 'accordion-' + category.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    const content = document.getElementById(categoryId);
    const header = content ? content.previousElementSibling : null;
    
    if (content && header) {
      content.classList.add('active');
      header.classList.add('active');
    }
  }, 100);
}

// ESC-Taste zum Schließen der Modals
document.addEventListener('keydown', function(event) {
  if (event.key === 'Escape') {
    closeFixkostenModal();
    closeSparkontenModal();
  }
});

function showFixkostenSuccessMessage(message) {
  const msgElement = document.getElementById('successMsgFixkosten');
  if (!msgElement) return;
  
  msgElement.textContent = message;
  msgElement.style.display = 'block';
  msgElement.style.animation = 'none';
  
  // Animation neu starten
  setTimeout(() => {
    msgElement.style.animation = 'slideDown 0.3s ease';
  }, 10);
  
  // Nach 3 Sekunden ausblenden
  setTimeout(() => {
    msgElement.style.display = 'none';
  }, 3000);
}

function showSparkontenSuccessMessage(message) {
  const msgElement = document.getElementById('successMsgSparkonten');
  if (!msgElement) return;
  
  msgElement.textContent = message;
  msgElement.style.display = 'block';
  msgElement.style.animation = 'none';
  
  // Animation neu starten
  setTimeout(() => {
    msgElement.style.animation = 'slideDown 0.3s ease';
  }, 10);
  
  // Nach 3 Sekunden ausblenden
  setTimeout(() => {
    msgElement.style.display = 'none';
  }, 3000);
}

// Global variable für delete-Bestätigung
let pendingDeleteIdx = null;

function openDeleteConfirm(event, idx, itemName) {
  event.stopPropagation();
  pendingDeleteIdx = idx;
  document.getElementById('deleteItemName').textContent = itemName;
  fillDeleteScope('deleteScopeBox', 'deleteScope', serienList('fixkosten')[idx]);
  document.getElementById('deleteConfirmModal').classList.add('active');
}

function openDeleteConfirmSparkonten(event, idx, itemName) {
  event.stopPropagation();
  window.pendingDeleteIdxSparkonten = idx;
  document.getElementById('deleteItemNameSparkonten').textContent = itemName;
  fillDeleteScope('deleteScopeBoxSparkonten', 'deleteScopeSparkonten', serienList('sparkonten')[idx]);
  document.getElementById('deleteConfirmModalSparkonten').classList.add('active');
}

function closeDeleteConfirm() {
  document.getElementById('deleteConfirmModal').classList.remove('active');
  pendingDeleteIdx = null;
}

function confirmDelete() {
  if (pendingDeleteIdx !== null) {
    deleteFixkosten(pendingDeleteIdx);
    closeDeleteConfirm();
  }
}

function closeDeleteConfirmSparkonten() {
  document.getElementById('deleteConfirmModalSparkonten').classList.remove('active');
  window.pendingDeleteIdxSparkonten = null;
}

function confirmDeleteSparkonten() {
  if (window.pendingDeleteIdxSparkonten !== null) {
    deleteSparkonten(window.pendingDeleteIdxSparkonten);
    closeDeleteConfirmSparkonten();
  }
}

function deleteFixkosten(idx) {
  if (!allData.users[currentUser].fixkosten[currentYear]) return;
  
  // Bekomme den Namen für die Success-Message
  const item = allData.users[currentUser].fixkosten[currentYear][idx];
  const itemName = item ? item.name : 'Eintrag';
  
  // Löschen
  serienDeleteItem('fixkosten', idx, (document.getElementById('deleteScope') || {}).value || 'year');
  saveAllData();
  renderFixkosten();
  renderInputs();  // ✨ v3.8.0: Update input tab
  updateSummary();
  
  // Success Message anzeigen
  showFixkostenSuccessMessage(`✓ "${itemName}" wurde gelöscht!`);
}

function deleteSparkonten(idx) {
  if (!allData.users[currentUser].sparkonten[currentYear]) return;
  
  // Bekomme den Namen für die Success-Message
  const item = allData.users[currentUser].sparkonten[currentYear][idx];
  const itemName = item ? item.name : 'Eintrag';
  
  // Löschen
  serienDeleteItem('sparkonten', idx, (document.getElementById('deleteScopeSparkonten') || {}).value || 'year');
  saveAllData();
  renderSparkonten();
  renderInputs();  // ✨ v3.8.0: Update input tab
  updateSummary();
  
  // Success Message anzeigen
  showSparkontenSuccessMessage(`✓ "${itemName}" wurde gelöscht!`);
}

// v4.7.2.3: Verwaiste Sparkonten (gelöschte Kategorie) auf einmal bereinigen
function deleteOrphanedSparkonten(idxList) {
  if (!allData.users[currentUser].sparkonten[currentYear]) return;
  // Von hinten löschen damit Indizes nicht verrutschen
  const sorted = [...idxList].sort((a, b) => b - a);
  sorted.forEach(idx => {
    allData.users[currentUser].sparkonten[currentYear].splice(idx, 1);
  });
  saveAllData();
  renderSparkonten();
  renderInputs();
  updateSummary();
  showSparkontenSuccessMessage(`✓ ${idxList.length} verwaiste Einträge gelöscht!`);
}

