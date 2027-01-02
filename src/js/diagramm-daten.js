// ✨ v3.8.1: Input Cache für Performance
let inputCache = {};  // { postenId: { element, katId } }
let activeKatIdx = null;  // v4.9.0: Index der Kategorie, die gerade im Modal geöffnet ist
let updateSummaryTimeout = null;  // Debounce für updateSummary

// ============================================================
// DATEN FÜR DIE DIAGRAMME
// ============================================================
// v5.0.2.1: Ohne Zwischenspeicher. Er zeigte nach dem Löschen den alten Stand, und das Rechnen dauert neben dem Zeichnen praktisch nichts.

// Precompute Fixkosten Chart Daten (EINMAL statt mehrmals!)
function precomputeFixkostenChartData() {
  if (!allData.users[currentUser].fixkosten) {
    return null;
  }
  
  const fixkosten = serienActive('fixkosten');
  
  if (fixkosten.length === 0) {
    return null;
  }

  // v4.2.0: OPTIMIERT - Nur EINE Loop statt mehrere!
  const jahresdaten = {};
  const monatsdaten = {};
  const gesamtdaten = {};
  
  // Ein einziger Loop - berechnet ALLES!
  fixkosten.forEach(item => {
    const betrag = serieBetrag(item, currentMonth);
    if (betrag > 0) {
      if (!gesamtdaten[item.name]) gesamtdaten[item.name] = 0;
      
      if (item.type === 'jahresausgabe') {
        if (!jahresdaten[item.name]) jahresdaten[item.name] = 0;
        jahresdaten[item.name] += betrag;
        gesamtdaten[item.name] += serieMonatsbetrag(item);
      } else {
        if (!monatsdaten[item.name]) monatsdaten[item.name] = 0;
        monatsdaten[item.name] += betrag;
        gesamtdaten[item.name] += betrag;
      }
    }
  });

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
  
  return result;
}

// Precompute Sparkonten Chart Daten (EINMAL statt mehrmals!)
function precomputeSparkontenChartData() {
  if (!allData.users[currentUser].sparkonten) {
    return null;
  }
  
  const sparkonten = serienActive('sparkonten');
  
  if (sparkonten.length === 0) {
    return null;
  }

  // v4.2.0: OPTIMIERT - Nur EINE Loop statt mehrere!
  const jahresdaten = {};
  const monatsdaten = {};
  const gesamtdaten = {};
  
  // Ein einziger Loop - berechnet ALLES!
  sparkonten.forEach(item => {
    const betrag = serieBetrag(item, currentMonth);
    if (betrag > 0) {
      if (!gesamtdaten[item.name]) gesamtdaten[item.name] = 0;
      
      if (item.type === 'jahresausgabe') {
        if (!jahresdaten[item.name]) jahresdaten[item.name] = 0;
        jahresdaten[item.name] += betrag;
        gesamtdaten[item.name] += serieMonatsbetrag(item);
      } else {
        if (!monatsdaten[item.name]) monatsdaten[item.name] = 0;
        monatsdaten[item.name] += betrag;
        gesamtdaten[item.name] += betrag;
      }
    }
  });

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
  
  return result;
}

