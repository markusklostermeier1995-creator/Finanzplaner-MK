// ============================================================
// v4.10.0: APP UPDATE (Version prüfen, Cache umgehen, neu laden)
// ============================================================
const APP_VERSION = BACKUP_APP_VERSION;
let appUpdateRemoteVersion = null;   // gefundene neuere Version (oder null)
let appUpdateLastCheck = 0;
let appUpdateBusy = false;
let appInstallBusy = false;   // v4.29.0: eigener Schalter, damit eine stille Prüfung das Installieren nicht blockiert
let appUpdateBannerDismissed = false;

function compareVersions(a, b) {
  const x = String(a).split('.').map(n => parseInt(n, 10) || 0);
  const y = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function setAppUpdateStatus(text) {
  const el = document.getElementById('appUpdateStatus');
  if (el) el.textContent = text || '';
}

function showAppUpdateBanner(show) {
  const banner = document.getElementById('appUpdateBanner');
  if (!banner) return;
  const required = cloudState === 'outdated';   // v4.30.0: Pflicht-Update, nicht wegklickbar
  document.getElementById('appUpdateBannerClose').style.display = required ? 'none' : '';
  if (required || (show && appUpdateRemoteVersion && !appUpdateBannerDismissed)) {
    const text = document.getElementById('appUpdateBannerText');
    if (text) text.textContent = required ? CLOUD_OUTDATED_TEXT : 'Neue Version v' + appUpdateRemoteVersion + ' verfügbar';
    banner.style.display = 'flex';
  } else {
    banner.style.display = 'none';
  }
}

function dismissAppUpdateBanner() {
  appUpdateBannerDismissed = true;
  showAppUpdateBanner(false);
}

// Holt die Seite am Cache vorbei (cache: 'reload' aktualisiert auch den Browser-Cache dieser Adresse)
// und liest die Versionsnummer aus dem <title>.
// v4.29.0: liefert auch die Seite selbst; abgebrochene Downloads werden am fehlenden </html> erkannt.
async function fetchAppPage(cacheMode) {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') {
    throw new Error('Nur bei der gehosteten Version möglich');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  let text;
  try {
    const res = await fetch(location.origin + location.pathname, { cache: cacheMode, signal: ctrl.signal });
    if (!res.ok) throw new Error('Server-Antwort ' + res.status);
    text = await res.text();
  } catch (e) {
    throw e.name === 'AbortError' ? new Error('Zeitüberschreitung') : e;
  } finally { clearTimeout(timer); }
  const match = /<title>Gehaltsplaner Pro v([0-9]+(?:\.[0-9]+)*)/.exec(text);
  if (!match) throw new Error('Versionsnummer nicht gefunden');
  if (!/<\/html>\s*$/.test(text)) throw new Error('Seite unvollständig geladen');
  return { version: match[1], text: text };
}

// ===== v4.29.0: APP AUF DEM GERÄT SPEICHERN =====
// sw.js startet die App aus diesem Speicher. Gefüllt wird er nur hier: mit der laufenden Version (storeRunningApp)
// oder mit einer neuen, nachdem der Benutzer zugestimmt hat (installAppUpdate).
const APP_CACHE = 'gehaltsplaner-app';   // gleicher Name in sw.js
const APP_CACHE_KEY = new URL('./', location.href).href;
function appCanStore() {
  return location.protocol.startsWith('http') && 'serviceWorker' in navigator && 'caches' in window;
}
async function putAppPage(page) {
  const cache = await caches.open(APP_CACHE);
  await cache.put(APP_CACHE_KEY, new Response(page.text, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-App-Version': page.version } }));
}
async function storeRunningApp() {
  const status = document.getElementById('appOfflineStatus');
  if (!appCanStore()) { if (status) status.textContent = 'Start ohne Internet ist hier nicht möglich.'; return; }
  try {
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const cache = await caches.open(APP_CACHE);
    const stored = await cache.match(APP_CACHE_KEY);
    if (!stored || compareVersions(stored.headers.get('X-App-Version'), APP_VERSION) < 0) {
      // Nur die laufende Version speichern, nie nebenbei eine neuere
      let page = await fetchAppPage('force-cache');
      if (page.version !== APP_VERSION) page = await fetchAppPage('reload');
      if (page.version !== APP_VERSION) throw new Error('Auf dem Server liegt schon v' + page.version);
      await putAppPage(page);
    }
    await navigator.serviceWorker.ready;
    if (status) status.textContent = '✓ Auf diesem Gerät gespeichert, startet auch ohne Internet.';
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
    // Diagramm-Bibliothek ebenfalls ablegen; fehlt sie, fehlen ohne Internet nur die Diagramme
    if (!(await cache.match(script.src, { ignoreVary: true }))) await cache.add(script.src);
  } catch (e) {
    console.warn('App auf dem Gerät speichern:', e);
    if (status && !status.textContent) status.textContent = 'Noch nicht für den Start ohne Internet gespeichert. Die App versucht es beim nächsten Öffnen erneut.';
  }
}

async function checkForAppUpdate(manual) {
  if (appUpdateBusy || appInstallBusy) return;
  appUpdateBusy = true;
  if (manual) setAppUpdateStatus('🔍 Suche nach Update …');
  try {
    const remote = (await fetchAppPage('reload')).version;
    appUpdateLastCheck = Date.now();
    if (compareVersions(remote, APP_VERSION) > 0) {
      appUpdateRemoteVersion = remote;
      appUpdateBannerDismissed = false;
      showAppUpdateBanner(true);
      if (manual) {
        setAppUpdateStatus('⬇️ Neue Version v' + remote + ' gefunden');
        appUpdateBusy = false;
        applyAppUpdate();
        return;
      }
    } else {
      appUpdateRemoteVersion = null;
      showAppUpdateBanner(false);
      if (manual) setAppUpdateStatus('✅ Du hast die aktuelle Version (v' + APP_VERSION + ').');
    }
  } catch (err) {
    console.warn('App-Update-Prüfung:', err);
    if (manual) setAppUpdateStatus('⚠️ Prüfung nicht möglich: ' + err.message + '. Bitte Internetverbindung prüfen.');
  }
  appUpdateBusy = false;
}

// v4.30.0: Update wird gebraucht, die neue Version ist hier aber noch nicht bekannt
async function findRequiredUpdate() {
  await checkForAppUpdate(true);   // fragt selbst nach, sobald eine neue Version gefunden ist
  if (!appUpdateRemoteVersion) cloudToast('Das Update ist noch nicht abrufbar. Bitte prüfe das Internet und versuche es in ein paar Minuten erneut.', true);
}

function applyAppUpdate() {
  const target = appUpdateRemoteVersion;
  if (!target) { if (cloudState === 'outdated') findRequiredUpdate(); return; }
  closeUserMenu();
  // v4.27.0: eigenes Bestaetigungs-Modal statt confirm()
  openCloudConfirm('App Update auf v' + target + ' installieren?',
    'Die App wird neu geladen. Deine gespeicherten Daten bleiben erhalten. ' +
    'Eingaben in der Budgetplanung werden automatisch gespeichert.',
    'Installieren', false, () => installAppUpdate(target));
}

// v4.29.0: erst vollständig laden, dann austauschen, dann neu starten. Geht etwas schief, läuft die bisherige Version weiter.
async function installAppUpdate(target) {
  if (appInstallBusy) return;
  appInstallBusy = true;
  const btn = document.getElementById('appUpdateBannerBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Wird geladen …'; }
  setAppUpdateStatus('⬇️ v' + target + ' wird geladen …');
  let installed = target;
  try {
    const page = await fetchAppPage('reload');
    if (compareVersions(page.version, target) < 0) throw new Error('Der Server liefert noch v' + page.version);
    installed = page.version;
    if (appCanStore()) {
      // Kein Platz: gespeicherte Fassung entfernen, dann kommt die neue beim Neuladen direkt vom Server
      try { await putAppPage(page); } catch (e) { console.warn('Update speichern:', e); await caches.delete(APP_CACHE); }
    }
  } catch (err) {
    console.warn('App-Update:', err);
    appInstallBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Installieren'; }
    setAppUpdateStatus('⚠️ Update nicht geladen: ' + err.message + '. Deine bisherige Version läuft weiter.');
    const text = document.getElementById('appUpdateBannerText');
    if (text) text.textContent = 'Update nicht geladen, bisherige Version läuft weiter. Bitte Internet prüfen und erneut versuchen.';
    return;
  }
  try {
    // ausstehendes Speichern direkt ausführen. v5.2.0.2: Klappt das nicht, nicht neu laden, sonst wären die letzten Änderungen weg
    if (allData && allData.users && Object.keys(allData.users).length > 0 && writeAllDataNow() === null) {
      appInstallBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Installieren'; }
      setAppUpdateStatus('⚠️ Update angehalten: Deine letzten Änderungen sind nicht gespeichert. Bitte zuerst exportieren.');
      return;
    }
    sessionStorage.setItem('gp_update_expected', installed); // Marker für die Prüfung nach dem Neuladen
  } catch (e) {
    console.warn('Vor dem Update nicht möglich zu sichern:', e);
  }
  location.reload();
}

// Nach dem Neuladen: hat das Update geklappt?
function checkAppUpdateAfterReload() {
  try {
    const expected = sessionStorage.getItem('gp_update_expected');
    if (!expected) return;
    sessionStorage.removeItem('gp_update_expected');
    if (compareVersions(APP_VERSION, expected) >= 0) {
      setTimeout(() => showSuccessMessage('✅ App aktualisiert auf v' + APP_VERSION), 400);
    } else {
      setTimeout(() => alert(
        '⚠️ Das Update wurde noch nicht geladen (es läuft weiterhin v' + APP_VERSION + ').\n\n' +
        'Schließe die App vollständig (App-Fenster nach oben wischen) und öffne sie neu. Danach "App Update" erneut antippen.'
      ), 400);
    }
  } catch (e) {
    console.warn('checkAppUpdateAfterReload:', e);
  }
}

function initAppUpdate() {
  const versionEl = document.getElementById('appUpdateVersion');
  if (versionEl) versionEl.textContent = 'v' + APP_VERSION;
  checkAppUpdateAfterReload();
  storeRunningApp();   // v4.29.0
  umstellungAnzeigen();   // v5.0.0
  // Automatische, stille Prüfung: kurz nach dem Start und beim Zurückkehren in die App
  setTimeout(() => checkForAppUpdate(false), 2500);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - appUpdateLastCheck > 5 * 60 * 1000) {
      checkForAppUpdate(false);
    }
  });
}

