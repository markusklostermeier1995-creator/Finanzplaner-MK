// ============================================================
// v4.3.0 PHASE 4: EVENT DELEGATION FRAMEWORK - CSS+Event Optimization
// ============================================================
// Zentrale Event Delegation für häufige Buttons
// Fallback auf onclick (backward compatible)
// Non-breaking: Neue Handler laufen parallel zu alten!

// Modal Close Buttons Event Delegation
document.addEventListener('click', function(e) {
  try {
    // Close Fixkosten Modal (X Button + Abbrechen)
    if ((e.target.classList?.contains('fixkosten-modal-close') || 
         e.target.classList?.contains('fixkosten-modal-btn-cancel')) &&
        e.target.closest('#fixkostenModal')) {
      if (typeof closeFixkostenModal === 'function') {
        closeFixkostenModal();
        e.preventDefault();
        return;
      }
    }
    
    // Close Sparkonten Modal (X Button + Abbrechen)
    if ((e.target.classList?.contains('sparkonten-modal-close') || 
         e.target.classList?.contains('sparkonten-modal-btn-cancel')) &&
        e.target.closest('#sparkontenModal')) {
      if (typeof closeSparkontenModal === 'function') {
        closeSparkontenModal();
        e.preventDefault();
        return;
      }
    }
  } catch (err) {
    console.warn('[v4.3.0] Event delegation error (fallback to onclick):', err);
  }
}, true); // Capture phase für sicherer Handling

// v4.3.0: Performance Hint
console.log('[v4.3.0] Event Delegation Framework initialized');

function buildInputCache() {
  inputCache = {};
  // v4.6.8: getKategorien() statt hardcodierter CATEGORIES
  getKategorien().forEach(kat => {
    kat.posten.forEach(posten => {
      const el = document.getElementById('posten_' + posten.id);
      if (el) inputCache[posten.id] = { element: el, katId: kat.id };
    });
  });
}


// ✨ v3.8.1: Debounced updateSummary to avoid excessive recalculations
function debouncedUpdateSummary() {
  if (updateSummaryTimeout) clearTimeout(updateSummaryTimeout);
  updateSummaryTimeout = setTimeout(() => {
    updateSummary();
    updateSummaryTimeout = null;
  }, 100);  // Wait 100ms after last input change
}

