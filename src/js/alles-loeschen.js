// ========================================
// v4.0.9.4: DELETE ALL FUNCTIONS
// ========================================

function deleteAllFixkostenConfirm() {
  const year = parseInt(document.getElementById("yearFixkostenSelect").value);
  const count = allData.users[currentUser].fixkosten[year]?.length || 0;
  
  if (count === 0) {
    alert("Keine Fixkosten im Jahr " + year + " vorhanden!");
    return;
  }
  
  // Öffne Bestätigungs-Modal (NEU!)
  const modal = document.getElementById("deleteAllConfirmModal");
  document.getElementById("deleteAllMessage").innerHTML = 
    `<strong>${count}</strong> Fixkosten von ${year} werden unwiederbringlich gelöscht!`;
  fillDeleteAllScope('fixkosten', year);   // v4.22.0.3
  
  document.getElementById("deleteAllConfirmButton").onclick = () => {
    const scope = (document.getElementById("deleteAllScope") || {}).value || 'year';
    executeDeleteAllFixkosten(year, scope);
    modal.style.display = "none";
  };
  
  modal.style.display = "block";
}

function deleteAllSparkontenConfirm() {
  const year = parseInt(document.getElementById("yearSparkontenSelect").value);
  const count = allData.users[currentUser].sparkonten[year]?.length || 0;
  
  if (count === 0) {
    alert("Keine Sparkonten im Jahr " + year + " vorhanden!");
    return;
  }
  
  // Öffne Bestätigungs-Modal (NEU!)
  const modal = document.getElementById("deleteAllConfirmModal");
  document.getElementById("deleteAllMessage").innerHTML = 
    `<strong>${count}</strong> Sparkonten von ${year} werden unwiederbringlich gelöscht!`;
  fillDeleteAllScope('sparkonten', year);   // v4.22.0.3
  
  document.getElementById("deleteAllConfirmButton").onclick = () => {
    const scope = (document.getElementById("deleteAllScope") || {}).value || 'year';
    executeDeleteAllSparkonten(year, scope);
    modal.style.display = "none";
  };
  
  modal.style.display = "block";
}

function closeDeleteAllConfirm() {
  document.getElementById("deleteAllConfirmModal").style.display = "none";
}

// v4.22.0.3: Geltungsbereich beim Alle-Loeschen (nur sichtbar, wenn Reihen "ab Jahr" im Jahr vorkommen)
function fillDeleteAllScope(kind, year) {
  const box = document.getElementById('deleteAllScopeBox'), sel = document.getElementById('deleteAllScope');
  if (!box || !sel) return;
  const arr = (allData.users[currentUser][kind] || {})[year] || [];
  sel.innerHTML = '';
  if (arr.some(i => i && i.scope === 'from')) {
    [['year', 'Nur ' + year], ['from', 'Ab ' + year + ' (und alle folgenden Jahre)']].forEach(o => {
      const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op);
    });
    sel.value = 'year';
    box.style.display = 'block';
    sel.setAttribute('data-year', year);
  } else {
    box.style.display = 'none';
  }
  updateDeleteAllScopeHint();
}
function updateDeleteAllScopeHint() {
  const sel = document.getElementById('deleteAllScope'), hint = document.getElementById('deleteAllScopeHint');
  if (!sel || !hint) return;
  const y = sel.getAttribute('data-year') || '';
  hint.textContent = sel.value === 'from'
    ? 'Reihen enden mit ' + (parseInt(y) - 1) + '. Ab ' + y + ' sind sie in diesem und in allen folgenden Jahren weg, frühere Jahre bleiben unverändert.'
    : 'Nur ' + y + ' wird geleert. Reihen laufen in den anderen Jahren weiter (auch in späteren, noch nicht geöffneten Jahren).';
}
function deleteAllInYear(kind, year, scope) {
  const u = allData.users[currentUser];
  const prev = currentYear;
  currentYear = year;
  try {
    ensureSerienForYear(kind, year);
    let guard = 0;
    // Immer den ersten Eintrag der aktuellen Liste entfernen (serienDeleteItem ersetzt bei "ab Jahr" die Liste)
    while (((u[kind] && u[kind][year]) || []).length && guard++ < 5000) serienDeleteItem(kind, 0, scope === 'from' ? 'from' : 'year');
    if (!u[kind]) u[kind] = {};
    if (!Array.isArray(u[kind][year])) u[kind][year] = [];
  } finally { currentYear = prev; }
}

function executeDeleteAllFixkosten(year, scope) {
  deleteAllInYear('fixkosten', year, scope);
  saveAllData();
  renderFixkosten();
  renderInputs(); updateSummary();   // v5.2.0.2
  showSuccessMessage("✅ Alle Fixkosten von " + year + (scope === 'from' ? " und folgenden Jahren" : "") + " gelöscht!");
}

function executeDeleteAllSparkonten(year, scope) {
  deleteAllInYear('sparkonten', year, scope);
  saveAllData();
  renderSparkonten();
  renderInputs(); updateSummary();   // v5.2.0.2
  showSuccessMessage("✅ Alle Sparkonten von " + year + (scope === 'from' ? " und folgenden Jahren" : "") + " gelöscht!");
}

