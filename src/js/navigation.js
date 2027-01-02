// ============================================================

function openNewUserModal() { document.getElementById('newUserModal').classList.add('active'); document.getElementById('newUserName').focus(); }
function closeNewUserModal() { document.getElementById('newUserModal').classList.remove('active'); }

// v4.23.0: Hauptmenue (Seitenmenue) mit Benutzerverwaltung, Budgetplaner, Einstellungen, Release Notes
let lastBudgetTab = 0;
// v4.23.0.1: angemeldeten Benutzer in Kopfzeile und Menue anzeigen
function updateCurrentUserLabels() {
  const u = (currentUser && allData && allData.users) ? allData.users[currentUser] : null;
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('topBarUserAvatar', u ? (u.avatar || '?') : '?'); set('topBarUserName', u ? (u.name || 'Unbekannt') : '');
  set('mmUserAvatar', u ? (u.avatar || '?') : '?'); set('mmUserName', u ? (u.name || 'Unbekannt') : '');
  const d = u ? 'flex' : 'none';
  ['topBarUser', 'mmUser'].forEach(id => { const e = document.getElementById(id); if (e) e.style.display = d; });
}
function mmCurrentSection() {
  const t = lastActiveTab;
  if (t === 4) return 'notes';
  if (t === 5) return 'users';
  if (t === 6) return 'settings';
  if (t === 7) return 'calc';
  return 'budget';
}
function openMainMenu() {
  const m = document.getElementById('mainMenu');
  if (!m) return;
  const cur = mmCurrentSection();
  [['users', 'mmItemUsers'], ['budget', 'mmItemBudget'], ['calc', 'mmItemCalc'], ['settings', 'mmItemSettings'], ['notes', 'mmItemNotes']].forEach(p => {
    const el = document.getElementById(p[1]);
    if (el) el.classList.toggle('active', p[0] === cur);
  });
  m.style.display = 'block';
}
function closeMainMenu() {
  const m = document.getElementById('mainMenu');
  if (m) m.style.display = 'none';
}
function goSection(name) {
  closeMainMenu();
  if (name === 'users') { renderUserMenuGrid(); switchTab(5); }
  else if (name === 'settings') { switchTab(6); }
  else if (name === 'calc') {
    if (!currentUser || !allData.users[currentUser]) { showWelcomeScreen(); lastActiveTab = -1; const bt = document.getElementById('budgetTabs'); if (bt) bt.style.display = ''; return; }
    switchTab(7);
  }
  else if (name === 'notes') { switchTab(4); }
  else {
    if (!currentUser || !allData.users[currentUser]) { showWelcomeScreen(); lastActiveTab = -1; const bt = document.getElementById('budgetTabs'); if (bt) bt.style.display = ''; return; }
    switchTab(lastBudgetTab);
  }
  window.scrollTo(0, 0);
}
// Alt-Name bleibt erhalten (wird an mehreren Stellen nach Aktionen aufgerufen): schliesst nur das Menue
function openUserMenu() { goSection('users'); }
function closeUserMenu() { closeMainMenu(); }
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMainMenu(); });

function showWelcomeScreen() {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  const welcomeTab = document.getElementById('welcomeTab');
  if (welcomeTab) welcomeTab.classList.add('active');
  
  // v4.5.4 BUGFIX: User-Menü Header zurücksetzen
  const avatarEl = document.getElementById('menuUserAvatar');
  const nameEl = document.getElementById('menuUserName');
  if (avatarEl) avatarEl.textContent = '?';
  if (nameEl) nameEl.textContent = '–';
  updateCurrentUserLabels();   // v4.23.0.1
  ['topBarUser', 'mmUser'].forEach(id => { const e = document.getElementById(id); if (e) e.style.display = 'none'; });   // Willkommen = niemand angemeldet

  // v4.5.5 BUGFIX: Bestehende User direkt auf Welcome Screen anzeigen
  const existingSection = document.getElementById('welcomeExistingUsers');
  const noUsersSection = document.getElementById('welcomeNoUsers');
  const userButtons = document.getElementById('welcomeUserButtons');
  
  const userList = Object.entries(allData.users || {});
  
  if (userList.length > 0 && existingSection && noUsersSection && userButtons) {
    // User vorhanden → Anmelden-Buttons anzeigen
    existingSection.style.display = 'block';
    noUsersSection.style.display = 'none';
    userButtons.innerHTML = userList.map(([id, u]) => `
      <button onclick="switchToUser('${id}')" style="
        background: #f0fdf4; border: 2px solid #10B981; border-radius: 10px;
        padding: 1rem; cursor: pointer; width: 100%; text-align: left;
        display: flex; align-items: center; gap: 1rem; transition: all 0.2s;"
        onmouseover="this.style.background='#dcfce7'"
        onmouseout="this.style.background='#f0fdf4'">
        <div style="width: 44px; height: 44px; border-radius: 50%; background: #10B981;
          color: white; display: flex; align-items: center; justify-content: center;
          font-size: 18px; font-weight: 700; flex-shrink: 0;">${esc(u.avatar || '?')}</div>
        <div style="flex: 1;">
          <div style="font-size: 15px; font-weight: 600; color: #065f46;">${esc(u.name || 'Unbekannt')}</div>
        </div>
        <div style="font-size: 13px; color: #10B981; font-weight: 600;">Anmelden →</div>
      </button>
    `).join('');
  } else if (existingSection && noUsersSection) {
    // Keine User → normaler Welcome Screen
    existingSection.style.display = 'none';
    noUsersSection.style.display = 'block';
  }
}

function startFirstUser() {
  openNewUserModal();
}

function createUser() {
  const name = document.getElementById('newUserName').value.trim();
  if (!name) { alert('Name erforderlich!'); return; }
  createNewUser(name);
  currentUser = Object.keys(allData.users)[Object.keys(allData.users).length - 1];
  localStorage.setItem('lastActiveUser', currentUser); // v4.5.3 BUGFIX
  document.getElementById('newUserName').value = '';
  closeNewUserModal();
  
  // Render user data
  renderUserUI();
  renderInputs();
  renderFixkosten();
  
  // Switch to tab 0 (Eingabe) - auch welcomeTab wird deaktiviert
  switchTab(0);
  
  // Show success message
  const msg = document.createElement('div');
  msg.style.cssText = 'position: fixed; top: 60px; left: 50%; transform: translateX(-50%); background: #10B981; color: white; padding: 0.75rem 1.5rem; border-radius: 6px; z-index: 99999; font-size: 14px; font-weight: 600;';
  msg.textContent = `✅ "${name}" erstellt! 🎉`;
  document.body.appendChild(msg);
  setTimeout(() => msg.remove(), 2000);
}

// ✅ Success Message Toast
function showSuccessMessage(message = '✅ Erfolgreich gespeichert!') {
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: #10B981;
    color: white;
    padding: 12px 24px;
    border-radius: 8px;
    z-index: 99999;
    font-size: 14px;
    font-weight: 600;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    animation: slideDown 0.3s ease-out;
  `;
  toast.textContent = message;
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease-out';
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}

function switchYear() {
  jahrOeffnen(parseInt(document.getElementById('yearSelect4a').value));
}

function switchMonth() {
  // v4.4.4: Support both old (monthSelect) and new (monthSelect4a, monthSelect4b) IDs
  let monthSelect = document.getElementById('monthSelect') || 
                    document.getElementById('monthSelect4a') || 
                    document.getElementById('monthSelect4b');
  
  if (monthSelect) {
    currentMonth = parseInt(monthSelect.value);
    renderInputs();
  }
}

// v4.19.0: Zeitleiste (Monat vor/zurück, auch über Jahresgrenzen) und Einkommen-Fenster
function updateIncomeHint() {
  const h = document.getElementById('incomeHint');
  const note = document.getElementById('standardInheritNote');
  const info = getStandardInfo(currentYear);
  if (h) {
    const weitere = weitereEinnahmen(currentYear, currentMonth);   // v5.2.0
    if (gehaltAbweichend(currentYear, currentMonth)) h.textContent = weitere ? 'Gehalt abweichend' : 'abweichend in diesem Monat';
    else if (!info.value) h.textContent = 'Standard festlegen';
    else if (info.legacy) h.textContent = 'Standard (bisheriger Wert)';
    else if (info.from !== currentYear) h.textContent = 'Standard (aus ' + info.from + ')';
    else h.textContent = 'Standard ' + currentYear;
    if (weitere) h.textContent += ', dazu €' + formatNum(weitere);
    const notiz = planMonat(currentYear, currentMonth).notiz;   // v5.2.2
    if (notiz) { const s = document.createElement('span'); s.className = 'kpi-notiz'; s.textContent = '📝 ' + notiz; h.appendChild(s); }
  }
  updateEinnahmenSummen();
  if (note) {
    if (!info.value) note.textContent = 'Noch kein Standard festgelegt. Gib hier dein monatliches Gehalt ein.';
    else if (info.legacy) note.textContent = 'Bisheriger Wert aus dem Profil. Gib einen Betrag ein, um ' + currentYear + ' festzulegen.';
    else if (info.from !== currentYear) note.textContent = 'Übernommen aus ' + info.from + '. Gib einen Betrag ein, um ' + currentYear + ' festzulegen.';
    else note.textContent = '';
  }
}
function stepMonth(delta) {
  const ms = document.getElementById('monthSelect4a');
  const ys = document.getElementById('yearSelect4a');
  if (!ms || !ys) return;
  let m = currentMonth + delta, y = currentYear;
  if (m < 0) { m = 11; y -= 1; }
  if (m > 11) { m = 0; y += 1; }
  if (y !== currentYear) {
    if (!jahreListe().includes(y)) { openJahrModal(y, m); return; }   // v5.1.0: Jahr gibt es noch nicht, Anlegen anbieten
    ys.value = y; ms.value = m; currentMonth = m;
    switchYear();
  } else {
    ms.value = m;
    switchMonth();
  }
}
function openIncomeModal() {
  const names = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  document.getElementById('incomeModalMonth').textContent = names[currentMonth] + ' ' + currentYear;
  renderEinnahmen();
  document.getElementById('incomeModal').classList.add('active');
}
function closeIncomeModal() {
  if (document.activeElement && document.activeElement.closest('#incomeModal')) document.activeElement.blur();   // v5.2.0: offene Eingabe noch übernehmen
  document.getElementById('incomeModal').classList.remove('active');
  try { updateSummary(); } catch (e) {}
}
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && document.getElementById('incomeModal') && document.getElementById('incomeModal').classList.contains('active')) closeIncomeModal();
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('kpi-click')) { e.preventDefault(); openIncomeModal(); }
});
function switchTab(i) {
  // v4.7.2: Guard — gleicher Tab = kein Re-Render
  if (i === lastActiveTab) return;
  lastActiveTab = i;

  // v4.7.2: Cached Tab-Contents statt querySelectorAll
  DOM_CACHE.tabContents.forEach(el => el.classList.remove('active'));
  if (DOM_CACHE.welcomeTab) DOM_CACHE.welcomeTab.classList.remove('active');
  
  // v4.7.2: Cached Tab-Buttons statt querySelectorAll
  DOM_CACHE.tabButtons.forEach(el => el.classList.remove('active'));
  // v4.23.0: Unterleiste nur im Budgetplaner (Tabs 0-3); merkt sich den zuletzt genutzten Budget-Tab
  const budgetTabsBar = document.getElementById('budgetTabs');
  if (budgetTabsBar) budgetTabsBar.style.display = (i >= 0 && i <= 3) ? '' : 'none';
  if (i >= 0 && i <= 3) lastBudgetTab = i;
  
  // Aktiviere nur das neue Tab
  document.getElementById('tab' + i).classList.add('active');
  if (DOM_CACHE.tabButtons[i]) DOM_CACHE.tabButtons[i].classList.add('active');
  
  // Tab-spezifische Handler
  if (i === 0) {
    if (inputsDirty) renderInputs();  // v4.7.3: Nur rendern wenn Daten geändert
    // v4.5.2 BUGFIX: Removed populateYearStandardSelect calls
    // These are now only called when modal opens!
  }
  if (i === 1) {
    renderFixkosten();
  }
  if (i === 2) {
    renderSparkonten();
  }
  if (i === 3) {
    renderKategorienTab();
  }
  if (i === 4) {
    ensureReleaseNotes();   // v4.20.1: Release Notes erst beim ersten Oeffnen aufbauen
  }
  if (i === 7) {
    renderSzenarien();      // v4.26.0: Budget-Schnellrechner
  }
}

// v4.20.1: Release Notes liegen als Text im Dokument und werden einmalig in den Tab eingesetzt
function ensureReleaseNotes() {
  const host = document.getElementById('releaseNotesHost');
  const src = document.getElementById('releaseNotesSrc');
  if (!host || !src || host.dataset.loaded === '1') return;
  host.innerHTML = src.textContent;
  host.dataset.loaded = '1';
}

function updateYearDisplay() {
  // v4.4.4: Update year display in button if it exists
  let yearDisplay = document.getElementById('yearDisplay4a');
  if (yearDisplay) yearDisplay.textContent = currentYear;
}
