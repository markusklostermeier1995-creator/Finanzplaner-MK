function initUsers() {
  try {
    // v4.0.9.6: Cache alle DOM Elemente
    initDOMCache();
    
    // Stelle sicher dass allData.users existiert
    if (!allData || !allData.users) {
      allData = { format: 2, users: {} };
    }
    
    // v4.6.1: Migration — initKategorien für alle bestehenden User aufrufen
    Object.values(allData.users).forEach(user => {
      initKategorien(user);
    });
    if (Object.keys(allData.users).length > 0) {
      saveAllData();
      console.log('✓ v4.6.1: Kategorien-Migration abgeschlossen');
    }
    
    // v4.5.6: IMMER Welcome Screen — kein Auto-Login!
    currentUser = null;
    showWelcomeScreen();
    console.log('✓ initUsers: Welcome Screen angezeigt (v4.5.6 - kein Auto-Login)');
    
  } catch (err) {
    console.error('❌ initUsers error:', err);
    alert('Fehler bei Initialisierung. Bitte Seite neu laden.');
    location.reload();
  }
}

function createNewUser(name) {
  try {
    if (!name || name.trim().length === 0) {
      alert('Name ist erforderlich');
      return false;
    }
    
    const userId = Date.now().toString();
    const newUser = {
      id: userId,
      name: name.trim(),
      avatar: name.trim().charAt(0).toUpperCase(),
      einnahmen: [{ id: EINNAHME_GEHALT, name: 'Gehalt' }],
      einnahmenStandard: {},
      fixkosten: {},
      sparkonten: {},
      plan: {}
    };
    
    allData.users[userId] = newUser;
    currentUser = userId;
    initKategorien(newUser, true); // v4.6.9: Neue User starten mit leeren Kategorien
    saveAllData();
    
    console.log('✓ createNewUser: Benutzer erstellt -', name);
    return true;
  } catch (err) {
    console.error('❌ createNewUser error:', err);
    alert('Fehler beim Erstellen des Benutzers');
    return false;
  }
}

function renderUserUI() {
  try {
    if (!currentUser || !allData.users[currentUser]) {
      console.warn('⚠ renderUserUI: Kein aktueller Benutzer');
      return;
    }
    
    const user = allData.users[currentUser];
    
    // Aktualisiere Avatar und Namen
    const avatarEl = document.getElementById('menuUserAvatar');
    const nameEl = document.getElementById('menuUserName');
    
    if (avatarEl) avatarEl.textContent = user.avatar || '?';
    if (nameEl) nameEl.textContent = user.name || 'Unbekannt';
    updateCurrentUserLabels();   // v4.23.0.1
    
    // Aktualisiere Benutzer-Menü
    renderUserMenuGrid();
    jahrAnzeigePruefen();   // v5.1.0
    updateYearDisplay();
    
  } catch (err) {
    console.error('❌ renderUserUI error:', err);
  }
}

function renderUserMenuGrid() {
  try {
    const grid = document.getElementById('userMenuSwitchGrid');
    if (!grid) return;
    
    // v4.5.4 BUGFIX: wenn kein currentUser → alle User als "Anmelden" zeigen
    if (!currentUser) {
      const allUsers = Object.entries(allData.users || {});
      if (allUsers.length === 0) {
        grid.innerHTML = '<p style="color: #999; font-size: 12px;">Keine Benutzer vorhanden</p>';
        return;
      }
      grid.innerHTML = allUsers.map(([id, u]) => `
        <button style="background: #f0fdf4; border: 1px solid #10B981; border-radius: 6px; padding: 0.75rem; cursor: pointer; font-size: 12px; width: 100%; transition: all 0.2s;"
             onclick="switchToUser('${id}')"
             onmouseover="this.style.background='#dcfce7';"
             onmouseout="this.style.background='#f0fdf4';">
          <div style="font-size: 20px; margin-bottom: 0.25rem;">${esc(u.avatar || '?')}</div>
          <div style="font-weight: 600; color: #065f46; margin-bottom: 0.1rem;">${esc(u.name || 'Unbekannt')}</div>
          <div style="font-size: 11px; color: #059669;">✅ Anmelden</div>
        </button>
      `).join('');
      return;
    }
    
    const otherUsers = Object.entries(allData.users || {})
      .filter(([id]) => id !== currentUser);
    
    if (otherUsers.length === 0) {
      grid.innerHTML = '<p style="color: #999; font-size: 12px;">Keine anderen Benutzer</p>';
      return;
    }
    
    grid.innerHTML = otherUsers.map(([id, u]) => `
      <button style="background: #f9f9f9; border: 1px solid #ddd; border-radius: 6px; padding: 0.75rem; cursor: pointer; font-size: 12px; width: 100%; transition: all 0.2s;" 
           onclick="switchToUser('${id}')"
           onmouseover="this.style.background='#efefef'; this.style.borderColor='#3B82F6';"
           onmouseout="this.style.background='#f9f9f9'; this.style.borderColor='#ddd';">
        <div style="font-size: 20px; margin-bottom: 0.25rem;">${esc(u.avatar || '?')}</div>
        <div style="font-weight: 600; color: #333; margin-bottom: 0.1rem;">${esc(u.name || 'Unbekannt')}</div>
      </button>
    `).join('');
    
  } catch (err) {
    console.error('❌ renderUserMenuGrid error:', err);
  }
}

function editCurrentUser() {
  try {
    if (!currentUser || !allData.users[currentUser]) {
      alert('Fehler: Benutzer nicht gefunden');
      return;
    }
    
    const user = allData.users[currentUser];
    
    // Fülle Modal mit aktuellen Daten
    document.getElementById('editUserName').value = user.name;
    
    // Öffne Modal
    document.getElementById('editUserModal').classList.add('active');
    document.getElementById('editUserName').focus();
    
    console.log('✓ editCurrentUser: Modal geöffnet für', user.name);
    
  } catch (err) {
    console.error('❌ editCurrentUser error:', err);
    alert('Fehler beim Öffnen: ' + err.message);
  }
}

function saveEditUser() {
  try {
    if (!currentUser || !allData.users[currentUser]) {
      alert('Fehler: Benutzer nicht gefunden');
      return;
    }
    
    const user = allData.users[currentUser];
    const newName = document.getElementById('editUserName').value.trim();
    
    if (!newName) {
      alert('Name ist erforderlich');
      return;
    }
    
    // Aktualisiere Benutzer
    user.name = newName;
    user.avatar = newName.charAt(0).toUpperCase();
    
    saveAllData();
    renderUserUI();
    renderInputs();
    
    closeEditUserModal();
    showSuccessMessage(`✅ ${user.name} aktualisiert!`);
    console.log('✓ saveEditUser: Benutzer aktualisiert -', newName);
    
  } catch (err) {
    console.error('❌ saveEditUser error:', err);
    alert('Fehler beim Speichern: ' + err.message);
  }
}

function closeEditUserModal() {
  document.getElementById('editUserModal').classList.remove('active');
}

function showDeleteUserWarning() {
  const userName = allData.users[currentUser].name;
  document.getElementById('deleteUserMessage').textContent = `Möchtest du den Benutzer "${userName}" wirklich löschen? Alle Daten gehen verloren!`;
  document.getElementById('deleteUserModal').classList.add('active');
}

function closeDeleteUserModal() {
  document.getElementById('deleteUserModal').classList.remove('active');
}

function confirmDeleteUser() {
  deleteCurrentUser();
  closeDeleteUserModal();
}

function deleteCurrentUser() {
  try {
    if (!currentUser || !allData.users[currentUser]) {
      alert('Fehler: Benutzer nicht gefunden');
      return;
    }
    
    const user = allData.users[currentUser];
    const userName = user.name;
    
    // DIREKT LÖSCHEN - confirm() funktioniert in Claude-Sandbox nicht
    delete allData.users[currentUser];
    saveAllData();
    buchungenProfilGeloescht(currentUser);
    
    // Bestimme neuen aktuellen Benutzer
    const remainingUsers = Object.keys(allData.users);
    
    if (remainingUsers.length > 0) {
      // Es gibt noch andere Benutzer
      currentUser = remainingUsers[0];
      renderUserUI();
      renderInputs();
      renderFixkosten();
      closeUserMenu();
      showSuccessMessage(`✅ ${userName} gelöscht!`);
    } else {
      // Keine Benutzer mehr
      currentUser = null;
      closeUserMenu();
      showWelcomeScreen();
      showSuccessMessage(`✅ ${userName} gelöscht!`);
    }
    
    console.log('✓ deleteCurrentUser: Benutzer gelöscht -', userName);
    
  } catch (err) {
    console.error('❌ deleteCurrentUser error:', err);
    alert('Fehler beim Löschen: ' + err.message);
  }
}

function switchToUser(userId) {
  try {
    if (!userId || !allData.users[userId]) {
      alert('Fehler: Benutzer nicht gefunden');
      return;
    }
    
    const user = allData.users[userId];
    currentUser = userId;
    localStorage.setItem('lastActiveUser', userId); // v4.5.3 BUGFIX
    
    renderUserUI();
    renderInputs();
    renderFixkosten();
    renderSparkonten();
    updateSummary();
    closeUserMenu();
    
    // v4.5.4 BUGFIX: Tab 0 öffnen (besonders wenn vom Welcome Screen kommend)
    switchTab(0);
    
    showSuccessMessage(`✅ ${user.name} angemeldet!`);
    console.log('✓ switchToUser: Benutzer gewechselt -', user.name);
    
  } catch (err) {
    console.error('❌ switchToUser error:', err);
    alert('Fehler beim Wechseln: ' + err.message);
  }
}

function showSuccessMessage(text) {
  const msg = document.createElement('div');
  msg.style.cssText = 'position: fixed; top: 70px; left: 50%; transform: translateX(-50%); background: #10B981; color: white; padding: 0.75rem 1.5rem; border-radius: 6px; z-index: 99999; font-size: 13px; font-weight: 600; box-shadow: 0 2px 8px rgba(0,0,0,0.2);';
  msg.textContent = text;
  document.body.appendChild(msg);
  setTimeout(() => msg.remove(), 2000);
}

