// ✨ v3.8.1: Input Cache für Performance
let inputCache = {};  // { postenId: { element, katId } }
let activeKatIdx = null;  // v4.9.0: Index der Kategorie, die gerade im Modal geöffnet ist
let updateSummaryTimeout = null;  // Debounce für updateSummary

// ============================================================
// v4.2.0 PHASE 3: CHART DATA CACHE - Loop Optimization
// ============================================================
// Cache für vorberechnete Fixkosten/Sparkonten-Daten
// Verhindert teure Neuberechnungen bei jedem render!

let fixkostenChartCache = {
  data: null,
  timestamp: 0,
  currentYear: null
};

let sparkontenChartCache = {
  data: null,
  timestamp: 0,
  currentYear: null
};

// Precompute Fixkosten Chart Daten (EINMAL statt mehrmals!)
function precomputeFixkostenChartData() {
  // Cache Check - nur neu berechnen wenn Jahr sich geändert hat
  if (fixkostenChartCache.currentYear === currentYear && fixkostenChartCache.currentMonth === currentMonth && fixkostenChartCache.data) {
    return fixkostenChartCache.data;
  }
  
  if (!allData.users[currentUser].fixkosten) {
    fixkostenChartCache.data = null;
    return null;
  }
  
  const fixkosten = serienActive('fixkosten');
  
  if (fixkosten.length === 0) {
    fixkostenChartCache.data = null;
    return null;
  }

  // v4.2.0: OPTIMIERT - Nur EINE Loop statt mehrere!
  const jahresdaten = {};
  const monatsdaten = {};
  const gesamtdaten = {};
  
  // Ein einziger Loop - berechnet ALLES!
  fixkosten.forEach(item => {
    const betrag = parseFloat(item.betrag) || 0;
    if (betrag > 0) {
      if (!gesamtdaten[item.name]) gesamtdaten[item.name] = 0;
      
      if (item.type === 'jahresausgabe') {
        if (!jahresdaten[item.name]) jahresdaten[item.name] = 0;
        jahresdaten[item.name] += betrag;
        gesamtdaten[item.name] += betrag / 12;
      } else {
        if (!monatsdaten[item.name]) monatsdaten[item.name] = 0;
        monatsdaten[item.name] += betrag;
        gesamtdaten[item.name] += betrag;
      }
    }
  });

  // Cache speichern
  const result = {
    jahresdaten,
    monatsdaten,
    gesamtdaten,
    jahresLabels: Object.keys(jahresdaten),
    jahresValues: Object.values(jahresdaten),
    monatsLabels: Object.keys(monatsdaten),
    monatsValues: Object.values(monatsdaten),
    gesamtLabels: Object.keys(gesamtdaten),
    gesamtValues: Object.values(gesamtdaten)
  };
  
  // Totals berechnen (sind schnell, da Array bereits sortiert)
  result.jahresTotal = result.jahresValues.reduce((a, b) => a + b, 0);
  result.monatsTotal = result.monatsValues.reduce((a, b) => a + b, 0);
  result.gesamtTotal = result.gesamtValues.reduce((a, b) => a + b, 0);
  
  fixkostenChartCache.data = result;
  fixkostenChartCache.currentYear = currentYear;
  fixkostenChartCache.currentMonth = currentMonth;
  fixkostenChartCache.timestamp = Date.now();
  
  return result;
}

// Precompute Sparkonten Chart Daten (EINMAL statt mehrmals!)
function precomputeSparkontenChartData() {
  // Cache Check - nur neu berechnen wenn Jahr sich geändert hat
  if (sparkontenChartCache.currentYear === currentYear && sparkontenChartCache.currentMonth === currentMonth && sparkontenChartCache.data) {
    return sparkontenChartCache.data;
  }
  
  if (!allData.users[currentUser].sparkonten) {
    sparkontenChartCache.data = null;
    return null;
  }
  
  const sparkonten = serienActive('sparkonten');
  
  if (sparkonten.length === 0) {
    sparkontenChartCache.data = null;
    return null;
  }

  // v4.2.0: OPTIMIERT - Nur EINE Loop statt mehrere!
  const jahresdaten = {};
  const monatsdaten = {};
  const gesamtdaten = {};
  
  // Ein einziger Loop - berechnet ALLES!
  sparkonten.forEach(item => {
    const betrag = parseFloat(item.betrag) || 0;
    if (betrag > 0) {
      if (!gesamtdaten[item.name]) gesamtdaten[item.name] = 0;
      
      if (item.type === 'jahresausgabe') {
        if (!jahresdaten[item.name]) jahresdaten[item.name] = 0;
        jahresdaten[item.name] += betrag;
        gesamtdaten[item.name] += betrag / 12;
      } else {
        if (!monatsdaten[item.name]) monatsdaten[item.name] = 0;
        monatsdaten[item.name] += betrag;
        gesamtdaten[item.name] += betrag;
      }
    }
  });

  // Cache speichern
  const result = {
    jahresdaten,
    monatsdaten,
    gesamtdaten,
    jahresLabels: Object.keys(jahresdaten),
    jahresValues: Object.values(jahresdaten),
    monatsLabels: Object.keys(monatsdaten),
    monatsValues: Object.values(monatsdaten),
    gesamtLabels: Object.keys(gesamtdaten),
    gesamtValues: Object.values(gesamtdaten)
  };
  
  // Totals berechnen (sind schnell, da Array bereits sortiert)
  result.jahresTotal = result.jahresValues.reduce((a, b) => a + b, 0);
  result.monatsTotal = result.monatsValues.reduce((a, b) => a + b, 0);
  result.gesamtTotal = result.gesamtValues.reduce((a, b) => a + b, 0);
  
  sparkontenChartCache.data = result;
  sparkontenChartCache.currentYear = currentYear;
  sparkontenChartCache.currentMonth = currentMonth;
  sparkontenChartCache.timestamp = Date.now();
  
  return result;
}

