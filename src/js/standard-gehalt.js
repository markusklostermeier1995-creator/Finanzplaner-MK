// ============================================================
// v4.4.2: STANDARD GEHALT MODAL FUNCTIONS
// ============================================================


function closeStandardGehaltModal() {
  document.getElementById('standardGehaltModal').style.display = 'none';
}

function populateModalYearSelect() {
  const select = document.getElementById('modalYearStandardSelect');
  if (!select) return;
  
  select.innerHTML = '';
  
  // Zeige alle Jahre 2020-2030
  for (let year = 2020; year <= 2030; year++) {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    if (year === currentYear) {
      option.selected = true;
    }
    select.appendChild(option);
  }
  
  select.value = currentYear;
}

// v4.8.2.4: saveStandardGehaltInline — wird via onchange aufgerufen (kein Button mehr)
function saveStandardGehaltInline() {
  const incomeInput = document.getElementById('standardGehaltInput');
  const income = parseFloat(incomeInput.value);

  if (income && income > 0) {
    setStandardEinnahme(currentYear, income);
    saveAllData();
    updateYearDisplay();
    showSuccessMessage(`✅ Standard ${currentYear}: €${income.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} gespeichert!`);
  }
}

