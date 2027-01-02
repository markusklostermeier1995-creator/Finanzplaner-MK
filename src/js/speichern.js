// ========================================
// v4.0.9.6 OPTIMIERUNGEN
// ========================================

// 1️⃣ DOM CACHING - Alle häufig verwendeten Elemente cachen
const DOM_CACHE = {
  // Modals
  fixkostenModal: null,
  sparkontenModal: null,
  deleteAllConfirmModal: null,
  deleteMonthModal: null,
  
  // Year Selects
  
  // Container
  fixkostenCategoryContainer: null,
  sparkontenCategoryContainer: null,
  budgetplanungChartContainer: null,
  
  // Tab Container
  tabContainers: [],
  tabButtons: [],    // v4.7.2: Tab-Buttons gecacht
  tabContents: [],   // v4.7.2: Tab-Content divs gecacht
  
  // Success Messages
  successMsgFixkosten: null,
  successMsgSparkonten: null
};

// DOM Cache initialisieren
function initDOMCache() {
  DOM_CACHE.fixkostenModal = document.getElementById('fixkostenModal');
  DOM_CACHE.sparkontenModal = document.getElementById('sparkontenModal');
  DOM_CACHE.deleteAllConfirmModal = document.getElementById('deleteAllConfirmModal');
  DOM_CACHE.deleteMonthModal = document.getElementById('deleteMonthModal');
  DOM_CACHE.fixkostenCategoryContainer = document.getElementById('fixkostenCategoryContainer');
  DOM_CACHE.sparkontenCategoryContainer = document.getElementById('sparkontenCategoryContainer');
  DOM_CACHE.budgetplanungChartContainer = document.getElementById('budgetplanungChartContainer');
  DOM_CACHE.successMsgFixkosten = document.getElementById('successMsgFixkosten');
  DOM_CACHE.successMsgSparkonten = document.getElementById('successMsgSparkonten');
  
  // Tab Containers
  for (let i = 0; i < 5; i++) {
    const tab = document.getElementById('tab-' + i);
    if (tab) DOM_CACHE.tabContainers[i] = tab;
  }
  
  // v4.7.2: Tab-Buttons + Tab-Contents cachen (switchTab Hot-Path)
  DOM_CACHE.tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
  DOM_CACHE.tabContents = Array.from(document.querySelectorAll('.tab-content'));
  DOM_CACHE.welcomeTab = document.getElementById('welcomeTab');
  
  // v4.7.1: KPI-Elemente cachen (updateSummary Hot-Path)
  DOM_CACHE.kpiIncome = document.getElementById('income');
  DOM_CACHE.kpiSpent = document.getElementById('spent');
  DOM_CACHE.kpiRemaining = document.getElementById('remaining');
  DOM_CACHE.kpiSaverate = document.getElementById('saverate');
  DOM_CACHE.kpiFixkosten = document.getElementById('fixkostenKpiValue');
  DOM_CACHE.kpiSaldo = document.getElementById('saldo');
  DOM_CACHE.kpiSaldoBox = document.getElementById('saldoKpi');
}

// 2️⃣ DEBOUNCE für saveAllData - speichert nur alle 500ms
let saveTimeout;
let savePending = false;   // v4.21.0: wartet ein Speichern auf den Timer?
// v5.2.0.2: Der gespeicherte Stand, auf dem die Daten in diesem Fenster beruhen. Steht im Speicher etwas anderes, hat ein zweites Fenster gespeichert.
let basisText = localStorage.getItem(STORAGE_KEY);
let speicherFehler = false;
// Liefert den gespeicherten Text. null = nicht gespeichert: dann steht ein Banner da und es wird alle 5 Sekunden neu versucht.
function writeAllDataNow() {
  clearTimeout(saveTimeout);
  jahreFesthalten();   // v5.1.0
  const eigen = JSON.stringify(allData);
  let text = eigen;
  try {
    const gespeichert = localStorage.getItem(STORAGE_KEY);
    if (gespeichert !== null && gespeichert !== basisText && gespeichert !== eigen) text = mitAnderemFenster(eigen, gespeichert);
    localStorage.setItem(STORAGE_KEY, text);
    if (localStorage.getItem(STORAGE_KEY) !== text) throw new Error('Der Browser hat die Daten nicht übernommen.');
  } catch (e) {
    console.warn('Speichern:', e);
    savePending = true;
    saveTimeout = setTimeout(writeAllDataNow, 5000);
    speicherMeldung(true);
    return null;
  }
  savePending = false;
  basisText = eigen;
  speicherMeldung(false);
  if (text !== eigen) fremdenStandPruefen();   // die Änderungen des anderen Fensters auch hier zeigen
  try { if (typeof cloudOnLocalSaved === 'function') cloudOnLocalSaved(text); } catch (e) { console.warn('cloudOnLocalSaved:', e); }
  return text;
}
function speicherMeldung(fehler) {
  if (fehler === speicherFehler) return;
  speicherFehler = fehler;
  document.getElementById('speicherBanner').style.display = fehler ? 'flex' : 'none';
  document.getElementById('autosaveText').textContent = fehler ? '⚠️ Änderungen sind nicht gespeichert' : '✓ Änderungen werden automatisch gespeichert';
  if (fehler) cloudToast('Nicht gespeichert! Bitte jetzt exportieren und die App offen lassen.', true);
  else showSuccessMessage('✅ Speichern klappt wieder, alles ist gesichert');
}
// Der neueste Stand als Text, auch wenn das Speichern gerade nicht klappt oder dieses Fenster noch einen älteren zeigt
function aktuellerStand() {
  flushPendingSave();
  return (!savePending && localStorage.getItem(STORAGE_KEY)) || JSON.stringify(allData || {});
}
function debouncedSaveAllData() {
  clearTimeout(saveTimeout);
  savePending = true;
  saveTimeout = setTimeout(writeAllDataNow, 500);
}
// v4.21.0: Beim Verlassen/Schliessen der App sofort schreiben (Autospeichern darf nichts verlieren)
function flushPendingSave() {
  if (!savePending) return;
  clearTimeout(saveTimeout);
  try { writeAllDataNow(); } catch (e) { console.warn('flushPendingSave:', e); }
}
// v5.2.1.1: Ein getippter Betrag zählt auch, wenn das Feld beim Schließen noch offen ist. Ohne Meldung und ohne das Feld umzuschreiben,
// damit man nach einem kurzen Wechsel in eine andere App weitertippen kann. Nicht lesbare Eingaben werden übergangen.
let offenesFeld = null;
document.addEventListener('input', e => { offenesFeld = e.target; }, true);
document.addEventListener('change', () => { offenesFeld = null; }, true);
function offenesFeldUebernehmen() {
  const feld = offenesFeld;
  offenesFeld = null;
  if (feld && feld.id === 'einNotiz' && feld === document.activeElement && currentUser) { einNotizGeaendert(feld); return; }   // v5.2.2
  if (!feld || feld !== document.activeElement || !currentUser || feld.type !== 'number' || feld.validity.badInput) return;
  const betrag = feld.value === '' ? null : parseFloat(feld.value);
  if (feld.id.startsWith('posten_')) saveMonth();
  else if (betrag < 0) return;
  else if (feld.dataset.ein) setMonatsEinnahme(currentYear, currentMonth, betrag, feld.dataset.ein);
  else if (feld.id === 'standardGehaltInput') setStandardEinnahme(currentYear, betrag);
  else return;
  saveAllData();
  updateSummary();
}
function beimVerlassen() {
  try { offenesFeldUebernehmen(); } catch (e) { console.warn('offenesFeldUebernehmen:', e); }
  flushPendingSave();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') beimVerlassen(); });
window.addEventListener('pagehide', beimVerlassen);

// saveAllData → leitet immer durch debouncedSaveAllData (v4.7.4: Doppel-Definition entfernt)
function saveAllData() {
  debouncedSaveAllData();
}

// ✨ v4.0.7.1: Migration - Stelle sicher dass alle Benutzer sparkonten haben
function migrateDataStructure() {
  if (!allData.users) allData.users = {};
  
  Object.keys(allData.users).forEach(userId => {
    const user = allData.users[userId];
    
    // Füge sparkonten hinzu falls nicht vorhanden
    if (!user.sparkonten) {
      user.sparkonten = {};
    }
    
    // Stelle sicher dass fixkosten existiert
    if (!user.fixkosten) {
      user.fixkosten = {};
    }
  });
  
  saveAllData();
}

// Rufe Migration beim Start auf
migrateDataStructure();

