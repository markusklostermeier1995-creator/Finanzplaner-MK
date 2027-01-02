// ============================================================
// v4.4.2: STANDARD GEHALT MODAL FUNCTIONS
// ============================================================


function closeStandardGehaltModal() {
  document.getElementById('standardGehaltModal').style.display = 'none';
}

// v4.8.2.4: saveStandardGehaltInline — wird via onchange aufgerufen (kein Button mehr)
// v5.2.0: Leeren entfernt den eigenen Standard des Jahres (dann gilt der frühere, falls es einen gibt), 0 schaltet ihn ab diesem Jahr ab
function saveStandardGehaltInline() {
  const feld = document.getElementById('standardGehaltInput'), leer = feld.value === '', betrag = parseFloat(feld.value);
  const falsch = feld.validity.badInput || betrag < 0;
  if (falsch) cloudToast('Bitte einen Betrag ab 0 eingeben, z. B. 3200', true);
  else {
    setStandardEinnahme(currentYear, leer ? null : betrag);
    saveAllData();
    updateSummary();   // v5.2.0: Summe im Fenster
    const info = getStandardInfo(currentYear);
    showSuccessMessage(betrag > 0 ? `✅ Standard ${currentYear}: €${formatNum(betrag)} gespeichert!` : info.value ? `Für ${currentYear} gilt wieder €${formatNum(info.value)}` + (info.from ? ` aus ${info.from}` : '') : `Kein Standard-Gehalt für ${currentYear}`);
  }
  feld.value = getStandardInfo(currentYear).value || '';
}

