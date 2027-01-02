// v5.2.1: Name im Kategorie-Fenster, ein Tipp öffnet das Fenster zum Bearbeiten
function postenNameKnopf(name, tun) { return `<button type="button" class="posten-name" aria-label="${esc(name)} bearbeiten"${tun ? ` onclick="${tun}"` : ''}>${esc(name)}</button>`; }

function renderInputs() {
  try {
    // Safety check
    if (!currentUser || !allData.users || !allData.users[currentUser]) {
      console.warn('renderInputs: Missing user data');
      return;
    }

    // v4.9.0: Offenes Kategorie-Modal schließen, bevor der Container neu aufgebaut wird (sonst doppelte IDs)
    if (activeKatIdx !== null) {
      activeKatIdx = null;
      document.getElementById('katModalBody').innerHTML = '';
      document.getElementById('katModal').classList.remove('active');
    }

    jahrHinweisZeigen();   // v5.1.0
    renderEinnahmen();   // v5.2.0

    // v4.8.2.2: Input nur mit user.income vorausfüllen wenn kein jahresspezifischer Standard gesetzt
    // Wenn bereits manuell gesetzt → bestehenden Wert behalten, nicht überschreiben
    const standardInput = document.getElementById('standardGehaltInput');
    if (standardInput) {
      standardInput.value = getStandardInfo(currentYear).value || '';   // v4.20.0: Vorjahres-Standard statt Benutzer-Gehalt
    }
    
    // v4.5.2: Initialize year display in standard gehalt
    const yearDisplay = document.getElementById('standardGehaltYear');
    if (yearDisplay) {
      yearDisplay.textContent = currentYear;
    }

    // Get fixkosten items for dynamic display
    const fixkosten = serienActive('fixkosten');
    
    // Get sparkonten items for dynamic display (NEU!)
    const sparkonten = serienActive('sparkonten');

    let html = '';
    // v4.6.2: Dynamische Kategorien statt hardcodierter CATEGORIES
    const kategorien = getKategorien();
    if (kategorien.length > 1) html += `<p class="kat-order-hint">↕ Card gedrückt halten (am Mac: ziehen), um die Reihenfolge zu ändern</p>`;
    getKategorieBudgetOrder(kategorien).forEach(katIdx => {
      const kat = kategorien[katIdx];
      const catName = kat.name;
      let subHtml = '';
      
      // Render Posten der Kategorie (v4.25.0: nur Posten, die in diesem Monat gelten)
      activePosten(kat).forEach(posten => {
        const subcat = posten.name;
        const value = planBetrag(currentYear, currentMonth, posten.id) || '';
        const inputId = 'posten_' + posten.id;
        subHtml += `<div class="subcategory-box">${postenNameKnopf(subcat, `katEditPosten('${posten.id}')`)}<input type="number" step="0.01" id="${inputId}" value="${value}" aria-label="Betrag ${esc(subcat)}" onchange="onBudgetInputChange(this)"></div>`;
      });

    // ✨ v3.8.0: Add dynamic Fixkosten items from same category
    const categoryFixkosten = fixkosten.filter(item => item.katId === kat.id);
    categoryFixkosten.forEach(fkItem => {
      // Calculate monthly amount
      const monthlyAmount = serieMonatsbetrag(fkItem);
      const value = monthlyAmount; // v4.16.1: immer der Betrag aus dem Tab, nicht ueberschreibbar
      const inputId = 'fix_' + fkItem.id;
      
      // Show with STANDARD badge
      subHtml += `<div class="subcategory-box posten-fix" style="background: #eff6ff; border-color: #bfdbfe;" onclick="katEditSerie('fixkosten', '${fkItem.id}')">
        ${postenNameKnopf('📌 ' + fkItem.name, '')}
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span style="font-size: 10px; background: #3B82F6; color: white; padding: 2px 6px; border-radius: 3px; font-weight: 600;">STANDARD</span>
          <input type="number" step="0.01" id="${inputId}" value="${value}" readonly tabindex="-1" aria-label="Betrag im Monat" onchange="debouncedUpdateSummary()" style="flex: 1; background: #f3f4f6; color: #555; cursor: not-allowed;">
        </div>
        ${(fkItem.nurMonat || {})[currentMonth + 1] !== undefined ? `<div class="serie-zeile">nur im ${MONTHS[currentMonth]} anders</div>` : ''}
      </div>`;
    });

    // ✨ v4.0.7.6: Add dynamic Sparkonten items from same category (NEU!)
    const categorySparkonten = sparkonten.filter(item => item.katId === kat.id);
    categorySparkonten.forEach(skItem => {
      // Calculate monthly amount
      const monthlyAmount = serieMonatsbetrag(skItem);
      const value = monthlyAmount; // v4.16.1: immer der Betrag aus dem Tab, nicht ueberschreibbar
      const inputId = 'spar_' + skItem.id;
      
      // Show with SPAREN badge
      subHtml += `<div class="subcategory-box posten-spar" style="background: #f0fdf4; border-color: #86efac;" onclick="katEditSerie('sparkonten', '${skItem.id}')">
        ${postenNameKnopf('🏦 ' + skItem.name, '')}
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span style="font-size: 10px; background: #16a34a; color: white; padding: 2px 6px; border-radius: 3px; font-weight: 600;">SPAREN</span>
          <input type="number" step="0.01" id="${inputId}" value="${value}" readonly tabindex="-1" aria-label="Betrag im Monat" onchange="debouncedUpdateSummary()" style="flex: 1; background: #f3f4f6; color: #555; cursor: not-allowed;">
        </div>
        ${(skItem.nurMonat || {})[currentMonth + 1] !== undefined ? `<div class="serie-zeile">nur im ${MONTHS[currentMonth]} anders</div>` : ''}
      </div>`;
    });

    // v4.9.0: Card→Modal — kompakte Card (Name + Summe); die Eingabefelder bleiben versteckt im DOM
    // (IDs, inputCache, updateSummary und saveMonth laufen unverändert) und werden beim Klick ins Modal verschoben
    const postenCount = activePosten(kat).length + categoryFixkosten.length + categorySparkonten.length;
    html += `<div class="category-section kat-card" data-kat="${katIdx}" onclick="openKatModal(${katIdx})" role="button" tabindex="0">
      <div class="kat-card-main">
        <div class="kat-card-name">${esc(catName)}</div>
        <div class="kat-card-meta">${postenCount} Posten</div>
      </div>
      <div class="kat-card-right"><span class="kat-card-total" id="katTotal_${katIdx}">€0,00</span><span class="kat-card-chev">›</span></div>
      <div id="katStore_${katIdx}" style="display: none;"><div class="subcategory-grid" id="katGrid_${katIdx}">${subHtml}</div></div>
    </div>`;
  });

  // v4.5.8: Fixkosten-Feld entfernt → wird jetzt in KPI-Übersicht oben angezeigt
  // fixkostenMonthlyPerCategory Container bleibt versteckt für updateFixkostenMonthlyDisplay() Kompatibilität
  html += `<div id="fixkostenMonthlyPerCategory" style="display:none;"></div>`;

  html += `<div class="category-section">
    <div class="category-header">ℹ️ Hinweis zu Standardausgaben</div>
    <div style="padding: 1rem; background: #f0f7ff; border: 2px solid #3B82F6; border-radius: 8px; margin-bottom: 0.5rem;">
      <p style="font-size: 12px; color: #333; margin-bottom: 0.75rem; font-weight: 500;">In deinen Eingaben werden <strong>Fixkosten</strong> und <strong>Sparkonten</strong> automatisch als Unterkategorien angezeigt und mit Badges markiert.</p>
      <div style="font-size: 11px; color: #666; line-height: 1.6;">
        <strong style="color: #3B82F6;">📌 STANDARD</strong> = Fixkosten (z.B. Netflix → Abos & Verträge)<br>
        <strong style="color: #16a34a;">🏦 SPAREN</strong> = Sparkonten (z.B. Notfallfonds → Sparkonten)<br>
        Sie erscheinen dann automatisch hier mit dem aktuellen Monatsbetrag. Tippe einen Eintrag an, um ihn zu ändern, nur für diesen Monat oder dauerhaft.
      </div>
    </div>
  </div>`;

  document.getElementById('categoriesContainer').innerHTML = html;
  
  // ✨ v3.8.1: Build cache after rendering for performance
  // Longer timeout to ensure all elements are in DOM
  setTimeout(() => {
    try {
      buildInputCache();
      updateFixkostenMonthlyDisplay();
      updateSummary();
    } catch (e) {
      console.warn('Render optimization error (non-critical):', e);
      // Fallback: still functional but without cache optimization
      updateFixkostenMonthlyDisplay();
      updateSummary();
    }
  }, 10);
  inputsDirty = false; // v4.7.3: DOM ist jetzt aktuell
  updateEmptyMonthHint();   // v4.22.0
  } catch (e) {
    console.error('renderInputs error:', e);
    // Show error message
    const container = document.getElementById('categoriesContainer');
    if (container) {
      container.innerHTML = '<div class="settings-card"><p style="color: #666;">⚠️ Fehler beim Laden der Kategorien</p></div>';
    }
  }
}

// ============================================================
// v4.9.0: KATEGORIE CARD → MODAL
// ============================================================
function formatKatEuro(value) {
  return euro(value);
}

// Summe aller Eingabefelder einer Kategorie (egal ob Grid in der Card oder im Modal liegt)
function getKategorieSum(idx) {
  const grid = document.getElementById('katGrid_' + idx);
  if (!grid) return 0;
  let sum = 0;
  grid.querySelectorAll('input').forEach(inp => { sum += parseFloat(inp.value) || 0; });
  return sum;
}

function updateKategorieCardTotals() {
  try {
    document.querySelectorAll('.kat-card').forEach(card => {
      const idx = card.getAttribute('data-kat');
      const totalEl = document.getElementById('katTotal_' + idx);
      if (totalEl) totalEl.textContent = formatKatEuro(getKategorieSum(idx));
    });
    if (activeKatIdx !== null) {
      const sumEl = document.getElementById('katModalSum');
      if (sumEl) sumEl.textContent = 'Summe: ' + formatKatEuro(getKategorieSum(activeKatIdx));
    }
  } catch (e) {
    console.warn('updateKategorieCardTotals error (non-critical):', e);
  }
}

function openKatModal(idx) {
  if (typeof katDrag !== 'undefined' && Date.now() < katDrag.suppressClickUntil) return;
  try {
    const grid = document.getElementById('katGrid_' + idx);
    const body = document.getElementById('katModalBody');
    if (!grid || !body) return;
    if (activeKatIdx !== null) closeKatModal();

    const kat = getKategorien()[idx];
    document.getElementById('katModalTitle').textContent = kat ? kat.name : '';

    body.innerHTML = '';
    body.appendChild(grid);   // Grid mit allen Feldern ins Modal verschieben (gleiche Elemente, gleiche IDs)
    if (!grid.children.length) {
      const hint = document.createElement('p');
      hint.id = 'katModalEmpty';
      hint.style.cssText = 'font-size: 12px; opacity: 0.7; margin: 0.5rem 0;';
      hint.textContent = 'Für diesen Monat gibt es in dieser Kategorie noch keine Posten. Füge einen unten mit "Posten hinzufügen" hinzu.';
      body.appendChild(hint);
    }

    activeKatIdx = idx;
    renderKatPostenManage(idx);   // v4.24.0
    updateKategorieCardTotals();
    document.getElementById('katModal').classList.add('active');
  } catch (e) {
    console.error('openKatModal error:', e);
  }
}

function closeKatModal() {
  try {
    // Fokus lösen, damit ein offenes onchange noch vor dem Zurückverschieben feuert
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    if (activeKatIdx !== null) {
      const grid = document.getElementById('katGrid_' + activeKatIdx);
      const store = document.getElementById('katStore_' + activeKatIdx);
      if (grid && store) store.appendChild(grid);   // Grid zurück in die (versteckte) Card
    }
    activeKatIdx = null;
    const body = document.getElementById('katModalBody');
    if (body) body.innerHTML = '';
    const pm = document.getElementById('katPostenManage'); if (pm) pm.innerHTML = '';   // v4.24.0
    document.getElementById('katModal').classList.remove('active');
    updateSummary();
    updateKategorieCardTotals();
  } catch (e) {
    console.error('closeKatModal error:', e);
  }
}

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && activeKatIdx !== null) closeKatModal();
});

