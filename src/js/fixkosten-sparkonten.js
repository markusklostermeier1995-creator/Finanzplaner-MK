// v5.2.1.1: Kennung der aufklappbaren Kategorie über ihre ID (Namen aus Symbolen ergaben alle dieselbe)
function gruppenId(art, gruppe, nr) { return 'accordion-' + art + '-' + (gruppe.katId ? esc(gruppe.katId) : 'alt' + nr); }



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
    // v4.6.9.5: Kategorie nicht mehr vorhanden → als Warnung markieren
    const gruppen = serienGruppen(fixkosten.map((item, idx) => ({ ...item, idx })), (name, da) => da ? name : name ? `⚠️ Kategorie "${name}" gelöscht` : '⚠️ Keine Kategorie');
    
    const totalItems = fixkosten.length;
    const totalMonthly = fixkosten.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + serieMonatsbetrag(item);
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
  
  gruppen.forEach((gruppe, nr) => {
    const category = gruppe.name, items = gruppe.items;
    const total = items.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + serieMonatsbetrag(item);
    }, 0);
    
    const categoryId = gruppenId('fix', gruppe, nr);
    
    htmlParts.push(`<div class="accordion-header" onclick="toggleAccordion('${categoryId}')">
      <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 1rem;">
        <div>
          <div style="font-size: 13px; font-weight: 600;">${esc(category)}</div>
          <div style="font-size: 11px; color: #999; font-weight: normal;">${items.length} Einträge • €${total.toFixed(2)}/Monat</div>
        </div>
        <div class="accordion-toggle">▼</div>
      </div>
    </div>`);
    
    htmlParts.push(`<div id="${categoryId}" class="accordion-content">`);
    
    items.forEach(item => {
      const monthlyAmount = serieMonatsbetrag(item).toFixed(2);
      const standardBadge = item.isStandard ? '<span style="display: inline-block; background: #3B82F6; color: white; padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: 600; margin-left: 0.5rem;">📌 STANDARD</span>' : '';
      htmlParts.push(`<div class="fixkosten-item" style="cursor: pointer; background: ${item.isStandard ? '#eff6ff' : '#f9fafb'}; border: 1px solid ${item.isStandard ? '#bfdbfe' : '#e5e7eb'}; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem;" onclick="openFixkostenModal(${item.idx})">
        <div style="flex: 1; min-width: 150px;">
          <div style="font-size: 13px; font-weight: 600; color: #333;">${esc(item.name)}${standardBadge}</div>
          <div style="font-size: 11px; color: #999; margin-top: 0.25rem;">${item.type === 'jahresausgabe' ? 'Jahresausgabe' : 'Monatsausgabe'}${serieBadgeHtml(item)}${endeBadgeHtml(item)}</div>${serieVorschauHtml('fixkosten', item)}
        </div>
        <div style="text-align: right; min-width: 80px;">
          <div style="font-size: 13px; font-weight: 600; color: #3B82F6;">€${monthlyAmount}</div>
          <div style="font-size: 11px; color: #999;">${item.type === 'jahresausgabe' ? 'im Monat (1/12)' : 'im ' + MONTHS[currentMonth] + ' ' + currentYear}</div>
        </div>
        <button onclick="openDeleteConfirm(event, ${item.idx}); return false;" class="btn-danger" style="padding: 6px 10px; font-size: 12px; flex-shrink: 0; margin-left: auto;">✕</button>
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
    // v4.6.9.5: Kategorie nicht mehr vorhanden → als Warnung markieren
    const gruppen = serienGruppen(sparkonten.map((item, idx) => ({ ...item, idx })), (name, da) => da ? name : name ? `⚠️ Kategorie "${name}" gelöscht` : '⚠️ Keine Kategorie');
    
    const totalItems = sparkonten.length;
    const totalMonthly = sparkonten.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + serieMonatsbetrag(item);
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
  
  gruppen.forEach((gruppe, nr) => {
    const category = gruppe.name, items = gruppe.items;
    const total = items.filter(i => serieAktiv(i, currentYear, currentMonth)).reduce((sum, item) => {
      return sum + serieMonatsbetrag(item);
    }, 0);
    
    const categoryId = gruppenId('spar', gruppe, nr);
    const isWarning = gruppe.geloescht;
    
    // v4.7.2.3: Warning-Kategorie bekommt direkten "Alle löschen"-Button
    if (isWarning) {
      const idxList = items.map(i => i.idx).join(',');
      htmlParts.push(`<div style="background: #fef3c7; border: 1px solid #fbbf24; border-radius: 8px; padding: 0.75rem; margin-bottom: 0.5rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem;">
        <div>
          <div style="font-size: 13px; font-weight: 600; color: #92400e;">${esc(category)}</div>
          <div style="font-size: 11px; color: #b45309;">${items.length} Einträge • €${total.toFixed(2)}/Monat — Kategorie nicht mehr vorhanden</div>
        </div>
        <button onclick="deleteOrphanedSparkonten([${idxList}])" class="btn-danger" style="padding: 6px 10px; font-size: 12px; white-space: nowrap; flex-shrink: 0;">🗑️ Alle löschen</button>
      </div>`);
      return;
    }
    
    htmlParts.push(`<div class="accordion-header" onclick="toggleAccordion('${categoryId}')">
      <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 1rem;">
        <div>
          <div style="font-size: 13px; font-weight: 600;">${esc(category)}</div>
          <div style="font-size: 11px; color: #999; font-weight: normal;">${items.length} Einträge • €${total.toFixed(2)}/Monat</div>
        </div>
        <div class="accordion-toggle">▼</div>
      </div>
    </div>`);
    
    htmlParts.push(`<div id="${categoryId}" class="accordion-content">`);
    
    items.forEach(item => {
      const monthlyAmount = serieMonatsbetrag(item).toFixed(2);
      const sparenBadge = '<span style="display: inline-block; background: #16a34a; color: white; padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: 600; margin-left: 0.5rem;">🏦 SPAREN</span>';
      htmlParts.push(`<div class="fixkosten-item" style="cursor: pointer; background: #f0fdf4; border: 1px solid #86efac; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem;" onclick="openSparkontenModal(${item.idx})">
        <div style="flex: 1; min-width: 150px;">
          <div style="font-size: 13px; font-weight: 600; color: #333;">${esc(item.name)}${sparenBadge}</div>
          <div style="font-size: 11px; color: #999; margin-top: 0.25rem;">${item.type === 'jahresausgabe' ? 'Jahresausgabe' : 'Monatsausgabe'}${serieBadgeHtml(item)}${endeBadgeHtml(item)}</div>${serieVorschauHtml('sparkonten', item)}
        </div>
        <div style="text-align: right; min-width: 80px;">
          <div style="font-size: 13px; font-weight: 600; color: #16a34a;">€${monthlyAmount}</div>
          <div style="font-size: 11px; color: #999;">${item.type === 'jahresausgabe' ? 'im Monat (1/12)' : 'im ' + MONTHS[currentMonth] + ' ' + currentYear}</div>
        </div>
        <button onclick="openDeleteConfirmSparkonten(event, ${item.idx}); return false;" class="btn-danger" style="padding: 6px 10px; font-size: 12px; flex-shrink: 0; margin-left: auto;">✕</button>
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

function openDeleteConfirm(event, idx) {
  event.stopPropagation();
  pendingDeleteIdx = idx;
  document.getElementById('deleteItemName').textContent = serienList('fixkosten')[idx].name;
  fillDeleteScope('deleteScopeBox', 'deleteScope', serienList('fixkosten')[idx]);
  document.getElementById('deleteConfirmModal').classList.add('active');
}

function openDeleteConfirmSparkonten(event, idx) {
  event.stopPropagation();
  window.pendingDeleteIdxSparkonten = idx;
  document.getElementById('deleteItemNameSparkonten').textContent = serienList('sparkonten')[idx].name;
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

