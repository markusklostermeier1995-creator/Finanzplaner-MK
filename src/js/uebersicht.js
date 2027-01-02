function updateSummary() {
  try {
    // Safety check - wenn kein Benutzer, nicht updaten
    if (!currentUser || !allData.users || !allData.users[currentUser]) {
      return;
    }
    
    // v4.6.4: Tag-basiert statt hardcodierter Kategorienamen
    let totalSpent = 0, sparenAmount = 0;
    
    // Use cache if available, otherwise build it
    if (Object.keys(inputCache).length === 0) {
      buildInputCache();
    }
    
    // Fast cache-based iteration
    Object.keys(inputCache).forEach(inputId => {
      const cached = inputCache[inputId];
      const val = parseFloat(cached.element.value) || 0;
      totalSpent += val;
      if (isSparKategorie(cached.katId)) sparenAmount += val;
    });
    updateKategorieCardTotals();  // v4.9.0: Card-Summen aktuell halten
    
    const income = getMonthIncome();
    const fixkostenTotals = getFixkostenTotal();
    const sparkontenTotals = getSparkontenTotal();
    
    // v4.5.10: KORREKTE FORMELN
    // AUSGABEN = Budget-Inputs (tag:ausgaben) + Fixkosten (tag:ausgaben) + Sparkonten (tag:ausgaben)
    // SPAREN   = Budget-Inputs (tag:sparen)  + Fixkosten (tag:sparen)  + Sparkonten (tag:sparen)
    // SALDO    = Einkommen - Ausgaben - Sparen (= noch nicht verplant)
    
    const budgetAusgaben = totalSpent - sparenAmount;
    const ausgaben = budgetAusgaben + fixkostenTotals.total + sparkontenTotals.total;
    const totalSavings = sparenAmount + fixkostenTotals.totalSpar + sparkontenTotals.totalSpar;
    const saldo = income - ausgaben - totalSavings;
    
    const saverate = income > 0 ? Math.round((totalSavings / income) * 100) : 0;   // v4.20.0: Einkommen kann 0 sein (neuer Benutzer)
    
    // v4.7.1: Batch DOM updates via DOM_CACHE (kein getElementById mehr in Hot-Path)
    if (DOM_CACHE.kpiIncome) DOM_CACHE.kpiIncome.textContent = '€' + formatNum(Math.round(income));
    updateIncomeHint();
    if (DOM_CACHE.kpiSpent) DOM_CACHE.kpiSpent.textContent = '€' + formatNum(Math.round(ausgaben));
    if (DOM_CACHE.kpiRemaining) DOM_CACHE.kpiRemaining.textContent = '€' + formatNum(Math.round(totalSavings));
    if (DOM_CACHE.kpiSaverate) DOM_CACHE.kpiSaverate.textContent = saverate + '%';
    
    // v4.5.7: Fixkosten KPI = Gesamte Fixkosten (zur Anzeige)
    if (DOM_CACHE.kpiFixkosten) DOM_CACHE.kpiFixkosten.textContent = '€' + formatNum(fixkostenTotals.totalGesamt);
    
    if (DOM_CACHE.kpiSaldo && DOM_CACHE.kpiSaldoBox) {
      // Conditional styling - nur wenn nötig updaten
      const isPositive = saldo >= 0;
      const currentColor = DOM_CACHE.kpiSaldo.style.color;
      const shouldUpdate = (isPositive && currentColor !== '#10B981') || (!isPositive && currentColor !== '#EF4444');
      
      if (shouldUpdate) {
        if (isPositive) {
          DOM_CACHE.kpiSaldo.textContent = '€' + formatNum(Math.round(saldo));
          DOM_CACHE.kpiSaldo.style.color = '#10B981';
          DOM_CACHE.kpiSaldoBox.style.background = '#f0fdf4';
          DOM_CACHE.kpiSaldoBox.style.borderColor = '#10B981';
        } else {
          DOM_CACHE.kpiSaldo.textContent = '-€' + formatNum(Math.round(Math.abs(saldo)));
          DOM_CACHE.kpiSaldo.style.color = '#EF4444';
          DOM_CACHE.kpiSaldoBox.style.background = '#fef2f2';
          DOM_CACHE.kpiSaldoBox.style.borderColor = '#EF4444';
        }
      } else {
        // Just update text even if styles don't change
        if (isPositive) {
          DOM_CACHE.kpiSaldo.textContent = '€' + formatNum(Math.round(saldo));
        } else {
          DOM_CACHE.kpiSaldo.textContent = '-€' + formatNum(Math.round(Math.abs(saldo)));
        }
      }
    }
  } catch (e) {
    console.warn('updateSummary error (non-critical):', e);
    // Continue - app still works
  }
}

function saveMonth() {
  if (Object.keys(inputCache).length === 0) buildInputCache();
  const posten = planMonatAnlegen(currentYear, currentMonth).posten;
  Object.keys(inputCache).forEach(id => {
    if (inputCache[id].element.validity.badInput) return;   // v5.2.0.2: nicht lesbar, der alte Betrag bleibt
    const betrag = parseFloat(inputCache[id].element.value) || 0;
    if (betrag) posten[id] = betrag; else delete posten[id];
  });
  saveAllData();
}

// v4.22.0: Hinweis bei leerem Monat ("Aus Vormonat uebernehmen")
// "Leer" = kein selbst eingetragener Betrag (>0) bei den Posten der Kategorien. Fixkosten/Sparkonten zaehlen nicht mit,
// weil sie automatisch aus ihren Eintraegen kommen.
function monthHasManualAmounts(year, monthIdx) {
  return getKategorien().some(kat => activePosten(kat, year, monthIdx).some(p => planBetrag(year, monthIdx, p.id) > 0));
}
function prevMonthOf(year, monthIdx) {
  return monthIdx === 0 ? { year: year - 1, month: 11 } : { year: year, month: monthIdx - 1 };
}
function anyOtherMonthHasAmounts() {
  return Object.keys(allData.users[currentUser].plan || {}).some(key => key !== ymStr(currentYear, currentMonth) && monthHasManualAmounts(Math.floor(ymIdx(key) / 12), ymIdx(key) % 12));
}
function updateEmptyMonthHint() {
  const box = document.getElementById('emptyMonthHint');
  if (!box) return;
  try {
    const wrap = document.getElementById('clearMonthWrap');   // v4.22.0.1: "Monat leeren" nur bei Monaten mit Betraegen
    if (wrap) wrap.style.display = monthHasManualAmounts(currentYear, currentMonth) ? '' : 'none';
    const hasPosten = getKategorien().some(k => activePosten(k).length > 0);
    if (!hasPosten || monthHasManualAmounts(currentYear, currentMonth) || !anyOtherMonthHasAmounts()) { box.style.display = 'none'; return; }
    const prev = prevMonthOf(currentYear, currentMonth);
    const prevOk = monthHasManualAmounts(prev.year, prev.month);
    let html = '<div class="empty-hint-title">Noch keine Beträge für ' + MONTHS[currentMonth] + ' ' + currentYear + '</div><div class="empty-hint-actions">';
    if (prevOk) html += '<button type="button" class="btn-primary" onclick="copyFromPreviousMonth()">📋 Aus ' + MONTHS[prev.month] + ' ' + prev.year + ' übernehmen</button>';
    html += '<button type="button" onclick="openBudgetCopyModal()">Anderen Monat wählen …</button></div>';
    box.innerHTML = html;
    box.style.display = 'block';
  } catch (e) { console.warn('updateEmptyMonthHint:', e); box.style.display = 'none'; }
}
function copyFromPreviousMonth() {
  const prev = prevMonthOf(currentYear, currentMonth);
  budgetCopyPending = { sourceMonth: prev.month, sourceYear: prev.year, copyIncome: false };
  performBudgetCopy();
}

// v5.2.0.2: Keine lesbare Zahl getippt: alten Betrag wieder zeigen, Feld kurz rot markieren
function betragZurueck(feld, alt) {
  feld.value = alt || '';
  feld.classList.add('betrag-falsch');
  setTimeout(() => feld.classList.remove('betrag-falsch'), 5000);
  cloudToast('Das war kein Betrag. ' + (alt ? 'Es bleibt bei €' + formatNum(alt) + '. ' : '') + 'Bitte so eingeben: 47,80', true);
}

// v4.21.0: Jede Aenderung eines Betrags wird sofort uebernommen (synchron, damit ein Monatswechsel nichts verliert)
function onBudgetInputChange(feld) {
  if (feld && feld.validity.badInput) { betragZurueck(feld, planBetrag(currentYear, currentMonth, feld.id.slice('posten_'.length))); return; }
  saveMonth();
  debouncedUpdateSummary();
  updateEmptyMonthHint();
}

