// v4.20.0: Standard fuers Jahr. Rueckfall: letzter frueherer Jahres-Standard; danach (nur alte Daten) das fruehere Benutzer-Gehalt; sonst 0.
function getStandardInfo(year) {
  const u = allData.users[currentUser];
  const ms = {};
  Object.keys(u.einnahmenStandard || {}).forEach(y => { ms[y] = u.einnahmenStandard[y][EINNAHME_GEHALT]; });
  if (ms[year] > 0) return { value: ms[year], from: year, legacy: false };
  const earlier = Object.keys(ms).map(Number).filter(y => y < year && ms[y] > 0).sort((a, b) => b - a);
  if (earlier.length) return { value: ms[earlier[0]], from: earlier[0], legacy: false };
  if (u.income > 0) return { value: u.income, from: null, legacy: true };
  return { value: 0, from: null, legacy: false };
}
function getMonthlyStandard() {
  return getStandardInfo(currentYear).value;
}

function getMonthIncome() {
  return monatsEinnahme(currentYear, currentMonth) || getMonthlyStandard();
}


function getFixkostenTotal() {
  ensureSerienForYear('fixkosten', currentYear);
  if (!allData.users[currentUser].fixkosten) allData.users[currentUser].fixkosten = {};
  const fixkosten = serienActive('fixkosten');
  
  // v4.6.3: Tag-basiert statt hardcodierter SPAR_KATEGORIEN Liste
  let jahresausgaben = 0, monatsausgaben = 0;
  let jahresausgabenSpar = 0, monatsausgabenSpar = 0;
  
  for (let i = 0; i < fixkosten.length; i++) {
    const item = fixkosten[i];
    const betrag = parseFloat(item.betrag) || 0;
    const sparKat = isSparKategorie(item.katId);
    
    if (item.type === 'jahresausgabe') {
      if (sparKat) jahresausgabenSpar += betrag;
      else jahresausgaben += betrag;
    } else if (item.type === 'monatsausgabe') {
      if (sparKat) monatsausgabenSpar += betrag;
      else monatsausgaben += betrag;
    }
  }
  
  const jahresmonatlich = Math.round((jahresausgaben / 12) * 100) / 100;
  const jahresmonatlichSpar = Math.round((jahresausgabenSpar / 12) * 100) / 100;
  const total = jahresmonatlich + monatsausgaben;
  const totalSpar = jahresmonatlichSpar + monatsausgabenSpar;
  const totalGesamt = total + totalSpar;
  
  return { jahresmonatlich, monatsausgaben, total, totalSpar, totalGesamt };
}

// ✨ v4.0.7.6: Berechne Sparkonten-Gesamtbetrag
function getSparkontenTotal() {
  ensureSerienForYear('sparkonten', currentYear);
  if (!allData.users[currentUser].sparkonten) allData.users[currentUser].sparkonten = {};
  const sparkonten = serienActive('sparkonten');
  
  // v4.6.3: Tag-basiert statt hardcodierter SPAR_KATEGORIEN Liste
  let jahresausgaben = 0, monatsausgaben = 0;
  let jahresausgabenSpar = 0, monatsausgabenSpar = 0;
  
  for (let i = 0; i < sparkonten.length; i++) {
    const item = sparkonten[i];
    const betrag = parseFloat(item.betrag) || 0;
    const sparKat = isSparKategorie(item.katId);
    
    if (item.type === 'jahresausgabe') {
      if (sparKat) jahresausgabenSpar += betrag;
      else jahresausgaben += betrag;
    } else if (item.type === 'monatsausgabe') {
      if (sparKat) monatsausgabenSpar += betrag;
      else monatsausgaben += betrag;
    }
  }
  
  const jahresmonatlich = Math.round((jahresausgaben / 12) * 100) / 100;
  const jahresmonatlichSpar = Math.round((jahresausgabenSpar / 12) * 100) / 100;
  const total = jahresmonatlich + monatsausgaben;           // → nur Ausgaben-Tag (für KPI)
  const totalSpar = jahresmonatlichSpar + monatsausgabenSpar; // → nur Sparen-Tag (für KPI)
  
  // v4.6.9.1: totalAll für Anzeige (unabhängig vom Tag)
  const jahresmonatlichAll = Math.round(((jahresausgaben + jahresausgabenSpar) / 12) * 100) / 100;
  const monatsausgabenAll = monatsausgaben + monatsausgabenSpar;
  const totalAll = jahresmonatlichAll + monatsausgabenAll;
  
  return { jahresmonatlich, monatsausgaben, total, totalSpar, jahresmonatlichAll, monatsausgabenAll, totalAll };
}

// ✨ NEW v3.8: Sync input data to Fixkosten as standard expenses
function setMonthlyIncome() {
  const monthKey = MONTHS[currentMonth];
  const income = parseFloat(document.getElementById('monthlyIncome').value);
  let msg;
  if (income && income > 0) {
    setMonatsEinnahme(currentYear, currentMonth, income);
    msg = `Einkommen ${monthKey} ${currentYear}: ${income.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (abweichend)`;
  } else {
    setMonatsEinnahme(currentYear, currentMonth, 0);
    msg = `${monthKey} ${currentYear} nutzt wieder den Standard`;
  }
  saveAllData();      // v4.19.0.1: sofort speichern
  updateSummary();
  closeIncomeModal();
  showSuccessMessage(msg);  // v4.19.0.1: Meldung statt alert()
}

function resetToStandardIncome() {
  const monthKey = MONTHS[currentMonth];
  const monthlyIncome = getMonthlyStandard();
  // v4.19.0.1: Abweichung entfernen (statt den Standardwert fest einzutragen), damit spaetere Aenderungen des Standards wirken
  setMonatsEinnahme(currentYear, currentMonth, 0);
  document.getElementById('monthlyIncome').value = '';
  saveAllData();
  updateSummary();
  closeIncomeModal();
  showSuccessMessage(`${monthKey} ${currentYear} nutzt wieder den Standard (${(monthlyIncome || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`);
}

function saveMonthlyStandardIncome() {
  const monthlyIncome = parseFloat(document.getElementById('monthlyIncomeInput').value);
  if (monthlyIncome && monthlyIncome > 0) {
    setStandardEinnahme(currentYear, monthlyIncome);
    saveAllData();
    updateYearDisplay();
    showSuccessMessage(`✅ Gehalt ${currentYear}: €${monthlyIncome.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  } else {
    alert('⚠️ Bitte geben Sie einen gültigen Betrag ein!');
  }
}

function updateYearSettingDisplay() {
  const monthlyIncome = getMonthlyStandard();
  document.getElementById('monthlyIncomeInput').value = monthlyIncome;
}

// ============================================================
// v4.4.0: NEW INTEGRATED STANDARD GEHALT FUNCTIONS
// ============================================================
