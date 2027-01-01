// ============================================================
// v4.8.0: BUDGET KOPIER-FUNKTION (v4.8.2: Logik korrigiert)
// ============================================================
let budgetCopyPending = null; // Zwischenspeicher für pending Copy-Daten

function openBudgetCopyModal() {
  // Ziel = aktueller Monat/Jahr (fix, read-only anzeigen)
  const targetLabel = MONTHS[currentMonth] + ' ' + currentYear;
  document.getElementById('budgetCopyTarget').textContent = targetLabel;

  // Quelle-Monat Default = aktueller Monat
  const prevM = prevMonthOf(currentYear, currentMonth);   // v4.22.0: Vorgabe = Vormonat
  document.getElementById('budgetCopySourceMonth').value = prevM.month;

  // Quelle-Jahr Dropdown befüllen (3 Jahre zurück + 3 voraus)
  const yearSelect = document.getElementById('budgetCopySourceYear');
  yearSelect.innerHTML = '';
  for (let y = currentYear - 3; y <= currentYear + 3; y++) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = y;
    if (y === prevM.year) opt.selected = true;
    yearSelect.appendChild(opt);
  }

  // Checkbox zurücksetzen
  document.getElementById('budgetCopyIncomeCheck').checked = false;

  document.getElementById('budgetCopyModal').classList.add('active');
}

function closeBudgetCopyModal() {
  document.getElementById('budgetCopyModal').classList.remove('active');
  budgetCopyPending = null;
}

function executeBudgetCopy() {
  const sourceMonth = parseInt(document.getElementById('budgetCopySourceMonth').value);
  const sourceYear = parseInt(document.getElementById('budgetCopySourceYear').value);
  const copyIncome = document.getElementById('budgetCopyIncomeCheck').checked;

  // Gleicher Monat = kein Sinn
  if (sourceMonth === currentMonth && sourceYear === currentYear) {
    alert('Quellmonat ist identisch mit dem Zielmonat!');
    return;
  }

  // Ziel = aktueller Monat/Jahr (fix)
  const targetMonthKey = MONTHS[currentMonth];
  const hasData = monthHasManualAmounts(currentYear, currentMonth);   // v4.22.0: nur echte Betraege zaehlen

  // Kopier-Daten zwischenspeichern
  budgetCopyPending = { sourceMonth, sourceYear, copyIncome };

  if (hasData) {
    // Zielmonat hat Daten → Warn-Modal
    const sourceLabel = MONTHS[sourceMonth] + ' ' + sourceYear;
    const targetLabel = targetMonthKey + ' ' + currentYear;
    document.getElementById('budgetCopyOverwriteMessage').textContent =
      `"${targetLabel}" enthält bereits Budget-Einträge. Möchtest du sie mit den Daten aus "${sourceLabel}" überschreiben?`;
    // v4.8.2.1: Modal direkt schließen (closeBudgetCopyModal würde budgetCopyPending nullen!)
    document.getElementById('budgetCopyModal').classList.remove('active');
    document.getElementById('budgetCopyOverwriteModal').classList.add('active');
  } else {
    // Zielmonat leer → direkt kopieren
    // v4.8.2.1: Modal direkt schließen (closeBudgetCopyModal würde budgetCopyPending nullen!)
    document.getElementById('budgetCopyModal').classList.remove('active');
    performBudgetCopy();
  }
}

function closeBudgetCopyOverwriteModal() {
  document.getElementById('budgetCopyOverwriteModal').classList.remove('active');
  budgetCopyPending = null;
}

function confirmBudgetCopyOverwrite() {
  document.getElementById('budgetCopyOverwriteModal').classList.remove('active');
  performBudgetCopy();
}

function performBudgetCopy() {
  if (!budgetCopyPending) return;
  const { sourceMonth, sourceYear, copyIncome } = budgetCopyPending;
  budgetCopyPending = null;

  const sourceMonthKey = MONTHS[sourceMonth], targetMonthKey = MONTHS[currentMonth];

  // Nur Posten, die im Zielmonat gelten (v4.25.0). Galt im Quellmonat ein anderer Posten mit demselben Namen
  // (z. B. je Monat neu angelegt), kommt der Betrag wie bisher von dort.
  const posten = {};
  getKategorien().forEach(kat => activePosten(kat, currentYear, currentMonth).forEach(pp => {
    const quelle = activePosten(kat, sourceYear, sourceMonth).find(q => q.name === pp.name);
    const betrag = quelle ? planBetrag(sourceYear, sourceMonth, quelle.id) : 0;
    if (betrag) posten[pp.id] = betrag;
  }));
  const einkommen = copyIncome ? monatsEinnahme(sourceYear, sourceMonth) : monatsEinnahme(currentYear, currentMonth);   // v4.22.0
  planMonatAnlegen(currentYear, currentMonth).posten = posten;
  setMonatsEinnahme(currentYear, currentMonth, einkommen);

  saveAllData();
  inputsDirty = true;
  renderInputs();
  showSuccessMessage(`✅ ${sourceMonthKey} ${sourceYear} → ${targetMonthKey} ${currentYear} kopiert!`);
}

function showDeleteWarning() {
  const monthKey = MONTHS[currentMonth];
  document.getElementById('deleteMonthMessage').textContent = `Möchtest du wirklich alle Budget-Eingaben für ${monthKey} ${currentYear} löschen?`;
  document.getElementById('deleteMonthModal').classList.add('active');
}

function closeDeleteMonthModal() {
  document.getElementById('deleteMonthModal').classList.remove('active');
}

function confirmDeleteMonth() {
  deleteMonth();
  closeDeleteMonthModal();
}

function deleteMonth() {
  // Löschen NUR der Budget-Eingaben (nicht die Fixkosten!)
  delete (allData.users[currentUser].plan || {})[ymStr(currentYear, currentMonth)];
  // WICHTIG: Fixkosten bleiben UNVERÄNDERT!
  // Fixkosten sind separate Struktur und werden nicht gelöscht
  saveAllData();
  renderInputs();
}


