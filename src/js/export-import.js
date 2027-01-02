// ============================================================
// v4.8.3: DATEN-EXPORT / -IMPORT (JSON)
// ============================================================
const BACKUP_APP_NAME = 'Gehaltsplaner Pro';
// v4.21.0.1: Einzige Quelle der Versionsnummer ist der <title> (wird bei jedem Release ohnehin gesetzt).
// Vorher stand hier eine feste Zahl, die bei v4.20.1 und v4.21.0 nicht mitgezogen wurde.
const BACKUP_APP_VERSION = (/^Gehaltsplaner Pro v([0-9]+(?:\.[0-9]+)*)/.exec(document.title) || [])[1] || '0';

// Meldung nach dem Schließen des Menüs zeigen (alert() wird von offenen Modals blockiert)
function dataBackupAlert(message) {
  closeUserMenu();
  setTimeout(() => alert(message), 100);
}

function exportDataJSON() {
  try {
    const userCount = allData && allData.users ? Object.keys(allData.users).length : 0;
    if (userCount === 0) {
      dataBackupAlert('Es sind noch keine Benutzer oder Daten zum Exportieren vorhanden.');
      return;
    }

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const dateStr = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());

    const payload = {
      app: BACKUP_APP_NAME,
      appVersion: BACKUP_APP_VERSION,
      dataFormat: DATA_FORMAT,   // v4.30.0
      exportedAt: now.toISOString(),
      data: JSON.parse(aktuellerStand()),
      buchungen: buchungenExport()   // v5.0.1
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Gehaltsplaner-Backup-' + dateStr + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showSuccessMessage('✅ Export erstellt (' + userCount + ' Benutzer)');
  } catch (err) {
    console.error('❌ exportDataJSON error:', err);
    dataBackupAlert('Export fehlgeschlagen: ' + err.message);
  }
}

function importDataJSON(inputEl) {
  const file = inputEl && inputEl.files ? inputEl.files[0] : null;
  if (!file) return;

  const reader = new FileReader();
  reader.onerror = () => {
    inputEl.value = '';
    dataBackupAlert('Die Datei konnte nicht gelesen werden.');
  };
  reader.onload = () => {
    inputEl.value = ''; // gleiche Datei später erneut wählbar
    let parsed;
    try {
      parsed = JSON.parse(reader.result);
    } catch (err) {
      dataBackupAlert('Import abgebrochen: Die Datei ist kein gültiges JSON.');
      return;
    }

    // v4.30.0: Datei aus einer neueren App mit anderem Datenaufbau nicht übernehmen
    if (parsed && dataFormatTooNew(parsed.dataFormat || parsed.format)) {
      closeUserMenu();
      openCloudConfirm('Update nötig',
        'Diese Datei stammt aus einer neueren App-Version' + (parsed.appVersion ? ' (v' + parsed.appVersion + ')' : '') + '. Diese App kann sie noch nicht lesen.\n\n' +
        'Es wurde nichts verändert. Installiere zuerst das Update und importiere die Datei dann erneut.',
        'Update suchen', false, findRequiredUpdate);
      return;
    }

    // Export-Format { app, data } oder rohes allData-Objekt akzeptieren
    const data = parsed && parsed.data ? parsed.data : parsed;
    const valid = data && typeof data === 'object' && data.users &&
                  typeof data.users === 'object' && !Array.isArray(data.users);
    if (!valid) {
      dataBackupAlert('Import abgebrochen: Die Datei enthält keine Gehaltsplaner-Daten.');
      return;
    }

    // v5.0.1: Ältere Dateien kennen noch keine Buchungen, dann bleiben die vorhandenen stehen
    const neueBuchungen = parsed.data && Array.isArray(parsed.buchungen) ? parsed.buchungen : null;
    const defekt = (neueBuchungen || []).map(buchungFehler).find(Boolean);
    if (defekt) { dataBackupAlert('Import abgebrochen: Die Datei enthält eine ungültige Buchung (' + defekt + ').'); return; }
    const alteBuchungen = buchungenExport().length;
    const buchungenHinweis = !alteBuchungen && !(neueBuchungen || []).length ? '' : neueBuchungen
      ? 'Buchungen: ' + alteBuchungen + ' auf diesem Gerät werden durch ' + neueBuchungen.length + ' aus der Datei ersetzt, mit Cloud auch auf deinen anderen Geräten.\n'
      : 'Die Datei enthält keine Buchungen. Deine ' + alteBuchungen + ' vorhandenen bleiben erhalten.\n';

    const importCount = Object.keys(data.users).length;
    const currentCount = allData && allData.users ? Object.keys(allData.users).length : 0;

    // v4.27.0: eigenes Bestaetigungs-Modal statt confirm()
    closeUserMenu();
    openCloudConfirm('Daten importieren?',
      'Import: ' + importCount + ' Benutzer aus der Datei.\n\n' +
      'Achtung: Die aktuellen Daten auf diesem Gerät (' + currentCount + ' Benutzer) werden ersetzt.\n' + buchungenHinweis +
      'Tipp: Exportiere vorher, wenn du sie noch brauchst.',
      'Ersetzen', true, () => {
      const previousSerialized = aktuellerStand(), vorherBuchungen = localStorage.getItem(BUCHUNGEN_KEY);
      try {
        // Sicherheitskopie der bisherigen Daten (Notfall-Rückweg über die Browser-Konsole)
        try {
          localStorage.setItem('haushaltsbuch_multiuser_before_import', previousSerialized);
        } catch (e) {
          console.warn('Sicherheitskopie vor Import nicht möglich:', e);
        }

        clearTimeout(saveTimeout); savePending = false; // ausstehendes Speichern darf den Import nicht überschreiben (v5.0.0: auch nicht beim Neuladen)
        const serialized = JSON.stringify(zuAktuellemFormat(data));
        localStorage.setItem(STORAGE_KEY, serialized);

        // v4.8.3.1: Kontrolle — hat der Browser die Daten wirklich übernommen?
        if (localStorage.getItem(STORAGE_KEY) !== serialized) {
          throw new Error('Der Browser hat die Daten nicht übernommen.');
        }
        if (neueBuchungen) buchungenErsetzen(neueBuchungen);

        // Marker überlebt das Neuladen (window.name) → Prüfung, ob die Daten danach noch da sind
        window.name = 'gp_import:' + importCount;
        alert('✅ Import erfolgreich (' + importCount + ' Benutzer). Die Seite wird neu geladen.');
        location.reload();
      } catch (err) {
        console.error('❌ importDataJSON error:', err);
        // Best effort: bisherigen Stand wiederherstellen
        try { localStorage.setItem(STORAGE_KEY, previousSerialized); } catch (e) { /* ignorieren */ }
        try { if (vorherBuchungen) localStorage.setItem(BUCHUNGEN_KEY, vorherBuchungen); else localStorage.removeItem(BUCHUNGEN_KEY); } catch (e) { /* ignorieren */ }
        alert('⚠️ Import NICHT gespeichert: ' + err.message + '\n\n' +
              'Dein Browser lässt hier keine dauerhafte Speicherung zu (z. B. eingebettete Ansicht, Dateien-App oder privater Tab). ' +
              'Öffne die App in einem normalen Safari-Tab und importiere dort erneut. Deine bisherigen Daten wurden nicht verändert.');
      }
    });
  };
  reader.readAsText(file);
}

// v4.8.3.1: Nach dem Neuladen prüfen, ob die importierten Daten wirklich noch da sind
function checkImportAfterReload() {
  try {
    const match = /^gp_import:(\d+)$/.exec(window.name || '');
    if (!match) return;
    window.name = ''; // Marker nur einmal auswerten
    const expected = parseInt(match[1], 10);
    const actual = allData && allData.users ? Object.keys(allData.users).length : 0;
    if (expected > 0 && actual === expected) {
      setTimeout(() => showSuccessMessage('✅ Import geladen: ' + actual + ' Benutzer'), 300);
    } else {
      setTimeout(() => alert(
        '⚠️ Der Import wurde nicht dauerhaft gespeichert: Nach dem Neuladen sind keine Daten vorhanden.\n\n' +
        'Dein Browser verwirft die Daten hier (z. B. eingebettete Ansicht, Dateien-App oder privater Tab). ' +
        'Öffne die App in einem normalen Safari-Tab und importiere dort erneut.'
      ), 300);
    }
  } catch (err) {
    console.warn('checkImportAfterReload:', err);
  }
}

