// ============================================================
// v4.7.5: ZENTRALE ZAHLENFORMATIERUNG
// ============================================================
// Ersetzt: x.toFixed(2).toLocaleString('de-DE') (toLocaleString auf String = No-op!)
// Korrekt:  Intl.NumberFormat formatiert Zahl direkt mit DE-Locale
let zahlenFormat = null;   // v5.0.2: einmal anlegen und behalten, das Anlegen ist der teure Teil
function formatNum(value) {
  if (!zahlenFormat) zahlenFormat = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return zahlenFormat.format(+value);
}
// v5.2.1.1: Betrag mit Euro auf den Cent genau, Minus vor dem Zeichen und nie "-€0,00"
function aufCent(v) { return parseFloat((+v).toFixed(2)) || 0; }
function euro(v) { const r = aufCent(v); return (r < 0 ? '-€' : '€') + formatNum(Math.abs(r)); }

// ============================================================
// v4.6.0: NEUE DYNAMISCHE KATEGORIEN-DATENSTRUKTUR
// v4.6.8: CATEGORIES + FIXKOSTEN_CATEGORY_MAPPING entfernt
// ============================================================

function generateId() {
  return 'id_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// Standard-Kategorien für Migration (entspricht bisherigen CATEGORIES)
const DEFAULT_KATEGORIEN = [
  { name: "Versicherungen",           tag: "ausgaben", posten: ["Zahnzusatz","Berufsunfähigkeit","Haftpflicht"] },
  { name: "Auto & Mobilität",         tag: "ausgaben", posten: ["Tanken","Steuer & Versicherung","ADAC"] },
  { name: "Wohnung",                  tag: "ausgaben", posten: ["Hausgeld","Nebenkosten"] },
  { name: "Sparen",                   tag: "sparen",   posten: ["Bausparer I","Spareinlage","Bausparer II","Tagesgeld"] },
  { name: "Investitionen",            tag: "sparen",   posten: ["Einzelaktien","Aktien ETFs","Immobilien","P2P","Anleihen ETFs","Edelmetalle"] },
  { name: "Unterhalt & Familie",      tag: "ausgaben", posten: ["Unterhalt","Geschenke"] },
  { name: "Gesundheit & Körperpflege",tag: "ausgaben", posten: ["Gesundheit","Freizeit & Lebensmittel","Kleidung"] },
  { name: "Abos & Verträge",          tag: "ausgaben", posten: ["Amazon Prime","Spotify","VPN","YouTube","Telekom Handy","Apple","TV/Streaming","IG Metall","Der Aktionär","Handelsblatt","Auto Versicherung","Parquet"] }
];

function initKategorien(user, isNewUser = false) {
  // v4.6.9.2: Flag statt length-Check — verhindert Migration bei absichtlich leeren Kategorien
  if (user.kategorienInitialized) return;
  
  if (isNewUser) {
    // Neue User starten mit leerem Kategorien-Array
    user.kategorien = [];
  } else {
    // Bestehende User ohne kategorienInitialized → Migration mit DEFAULT_KATEGORIEN
    user.kategorien = DEFAULT_KATEGORIEN.map(kat => ({
      id: generateId(),
      name: kat.name,
      tag: kat.tag,
      posten: kat.posten.map(p => ({ id: generateId(), name: p }))
    }));
  }
  
  user.kategorienInitialized = true; // Flag setzen
}

function getKategorien() {
  if (!currentUser || !allData.users[currentUser]) return [];
  const user = allData.users[currentUser];
  initKategorien(user);
  return user.kategorien;
}

function katById(katId) { return getKategorien().find(k => k.id === katId) || null; }
function isSparKategorie(katId) {
  const kat = katById(katId);
  return kat ? kat.tag === 'sparen' : false;
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

let currentUser = null, currentYear = new Date().getFullYear(), currentMonth = new Date().getMonth();   // v5.1.0: beginnt im heutigen Monat, jahrAnzeigePruefen() wechselt, falls es das Jahr nicht gibt
let lastActiveTab = -1; // v4.7.2: Guard gegen doppelte Tab-Renders
let inputsDirty = true; // v4.7.3: Dirty Flag für renderInputs()

