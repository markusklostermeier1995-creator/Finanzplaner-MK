// v4.20.0: Standard fuers Jahr. Rueckfall: letzter frueherer Jahres-Standard; danach (nur alte Daten) das fruehere Benutzer-Gehalt; sonst 0.
function getStandardInfo(year) {
  const u = allData.users[currentUser];
  const ms = {};
  Object.keys(u.einnahmenStandard || {}).forEach(y => { ms[y] = u.einnahmenStandard[y][EINNAHME_GEHALT]; });
  if (ms[year] >= 0) return { value: ms[year], from: year, legacy: false };
  const earlier = Object.keys(ms).map(Number).filter(y => y < year && ms[y] >= 0).sort((a, b) => b - a);
  if (earlier.length) return { value: ms[earlier[0]], from: earlier[0], legacy: false };
  if (u.income > 0) return { value: u.income, from: null, legacy: true };
  return { value: 0, from: null, legacy: false };
}
function getMonthlyStandard() {
  return getStandardInfo(currentYear).value;
}

function getMonthIncome() {
  return monatsEinnahmen(currentYear, currentMonth);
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
// v5.2.0: Einnahmen-Fenster. Ein Feld je Posten, gespeichert wird beim Verlassen des Felds wie in der Budgetplanung.
const einnahmeFeldId = id => id === EINNAHME_GEHALT ? 'monthlyIncome' : 'einnahme_' + id;
const einnahmeFeldWert = id => monatsEinnahme(currentYear, currentMonth, id) || (id === EINNAHME_GEHALT && gehaltAbweichend(currentYear, currentMonth) ? 0 : '');
function renderEinnahmen() {
  document.getElementById('einnahmenListe').innerHTML = einnahmenKategorien().map(kat => {
    const einzeln = kat.posten.length === 1 && kat.posten[0].name === kat.name;   // "Gehalt > Gehalt" nicht doppelt zeigen
    return (einzeln ? '' : '<div class="ein-kat"><span>' + esc(kat.name) + '</span><span data-ein-kat="' + esc(kat.id) + '"></span></div>')
      + kat.posten.map(p => '<div class="ein-zeile' + (einzeln ? ' ein-haupt' : '') + '"><label for="' + esc(einnahmeFeldId(p.id)) + '">' + esc(p.name) + '</label><input type="number" inputmode="decimal" step="0.01" min="0" class="schritt-input" id="' + esc(einnahmeFeldId(p.id)) + '" data-ein="' + esc(p.id) + '" value="' + einnahmeFeldWert(p.id) + '" placeholder="0,00" onchange="einnahmeGeaendert(this)"></div>'
        + (p.id === EINNAHME_GEHALT ? '<div class="ein-hinweis"><span id="gehaltHinweis"></span><button type="button" class="link-subtle" id="gehaltStandardKnopf" onclick="resetToStandardIncome()">Standard nutzen</button></div>' : '')).join('');
  }).join('');
  updateEinnahmenSummen();
}
function updateEinnahmenSummen() {
  const gehalt = document.getElementById('monthlyIncome');
  if (!gehalt) return;
  const abweichend = gehaltAbweichend(currentYear, currentMonth), standard = getMonthlyStandard();
  einnahmenKategorien().forEach(kat => {
    const el = document.querySelector('[data-ein-kat="' + kat.id + '"]');
    if (el) el.textContent = '€' + formatNum(kat.posten.reduce((s, p) => s + monatsEinnahme(currentYear, currentMonth, p.id), 0));
  });
  gehalt.placeholder = standard ? formatNum(standard) : '0,00';
  document.getElementById('gehaltHinweis').textContent = abweichend ? 'Abweichend nur in diesem Monat.' : standard ? 'Leer = Standard gilt.' : 'Noch kein Standard festgelegt.';
  document.getElementById('gehaltStandardKnopf').style.display = abweichend && standard ? '' : 'none';
  document.getElementById('einnahmenSumme').textContent = '€' + formatNum(getMonthIncome());
}
function einnahmeGeaendert(feld) {
  const id = feld.dataset.ein, betrag = feld.value === '' ? null : parseFloat(feld.value);
  if (feld.validity.badInput || betrag < 0) {
    feld.value = einnahmeFeldWert(id);
    cloudToast('Bitte einen Betrag ab 0 eingeben, z. B. 47,80', true);
    return;
  }
  setMonatsEinnahme(currentYear, currentMonth, betrag, id);
  feld.value = einnahmeFeldWert(id);
  saveAllData();
  updateSummary();
}
function resetToStandardIncome() {
  // v4.19.0.1: Abweichung entfernen (statt den Standardwert fest einzutragen), damit spaetere Aenderungen des Standards wirken
  setMonatsEinnahme(currentYear, currentMonth, null);
  document.getElementById('monthlyIncome').value = '';
  saveAllData();
  updateSummary();
  showSuccessMessage(`${MONTHS[currentMonth]} ${currentYear} nutzt wieder den Standard (€${formatNum(getMonthlyStandard())})`);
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
