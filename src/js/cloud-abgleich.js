// ===== v4.16.0: AUTOMATISCHER ABGLEICH =====
// - Änderungen werden ca. 10 s nach der letzten Änderung gesichert, aber nur, wenn die Cloud seit dem letzten Abgleich unverändert ist
// - Beim Start und beim Zurückkehren in die App wird geprüft, ob die Cloud neuer ist (seit v4.28.0: automatisch laden, siehe cloudAutoLoad)
let cloudDirty = false, cloudSyncRunning = false, cloudState = 'idle', cloudLastError = '';
let cloudAutoTimer = null, cloudChangeCounter = 0, cloudLastRemoteCheck = 0, cloudBannerDismissedFor = null, cloudBannerMode = null;
const CLOUD_AUTO_DELAY = 10000;
const CLOUD_AUTO_BACKUP_KEY = 'haushaltsbuch_multiuser_before_auto_load';

function cloudAutoEnabled() { try { return localStorage.getItem('gp_cloud_auto') !== '0'; } catch (e) { return true; } }
function cloudSetAuto(on) {
  try { localStorage.setItem('gp_cloud_auto', on ? '1' : '0'); } catch (e) {}
  if (on && cloudDirty) cloudScheduleAutoUpload();
  if (!on) clearTimeout(cloudAutoTimer);
  cloudRenderSyncStatus();
}
function cloudScheduleAutoUpload() {
  clearTimeout(cloudAutoTimer);
  if (!cloudAutoEnabled() || !cloudLoadSession() || !cloudLoadMeta() || cloudState === 'conflict' || cloudState === 'outdated') return;
  cloudAutoTimer = setTimeout(cloudAutoUploadRun, CLOUD_AUTO_DELAY);
}
function cloudOnLocalSaved(dataString) {
  const m = cloudLoadMeta();
  if (!m || !cloudLoadSession()) return;
  cloudChangeCounter++;
  if (m.rehash) { m.localHash = cloudHash(dataString); m.rehash = false; cloudWriteMeta(m); return; }
  if (cloudHash(dataString) === m.localHash) {
    cloudDirty = false; clearTimeout(cloudAutoTimer);
    cloudRenderSyncStatus();
    return;
  }
  cloudDirty = true;
  cloudRenderSyncStatus();
  cloudScheduleAutoUpload();
}
async function cloudAutoUploadRun() {
  clearTimeout(cloudAutoTimer);
  const meta = cloudLoadMeta();
  if (!meta || !cloudDirty || !cloudAutoEnabled() || !cloudLoadSession()) return;
  if (cloudSyncRunning) { cloudAutoTimer = setTimeout(cloudAutoUploadRun, 5000); return; }
  cloudSyncRunning = true; cloudRenderSyncStatus();
  try {
    await cloudRefreshIfNeeded();
    const s = cloudLoadSession();
    if (!s) { cloudSessionLost(); return; }
    const g = await cloudApi(CLOUD_STAMP_SELECT, 'GET', null, s.access_token);
    if (!g.ok || !Array.isArray(g.data)) { cloudState = 'error'; cloudLastError = cloudSyncErr(g); return; }
    const row = g.data[0] || null;
    if (cloudBlockIfTooNew(row)) return;
    const stand = cloudLoadMeta() || meta;   // v5.2.0.2: Ein zweites Fenster kann inzwischen gesichert haben
    if (row && row.updated_at !== stand.updated_at) { if (!(await cloudAdoptIfSame())) cloudEnterConflict(row.updated_at); return; }
    const r = await cloudUploadCore(row ? row.updated_at : null);
    if (r.conflict) { if ((cloudLoadMeta() || stand).updated_at === stand.updated_at && !(await cloudAdoptIfSame())) cloudEnterConflict(null); }
    else if (r.error) { cloudState = 'error'; cloudLastError = r.error; }
    else { cloudState = 'idle'; cloudLastError = ''; }
  } finally {
    cloudSyncRunning = false;
    cloudRenderSyncStatus();
    if (cloudDirty && cloudState === 'idle') cloudScheduleAutoUpload();
    if (buchungenWarten()) buchungenAbgleich();
  }
}
function cloudEnterConflict(remoteStamp) {
  if (cloudState === 'outdated') return;
  cloudState = 'conflict';
  cloudShowBanner('conflict', '⚠️ Konflikt: Cloud und dieses Gerät wurden beide geändert. Es wurde nichts überschrieben.', 'Öffnen', remoteStamp);
}
function cloudShowBanner(mode, text, btn, stamp) {
  const key = mode + ':' + (stamp || '');
  if (cloudBannerDismissedFor === key) return;
  cloudBannerMode = mode; cloudBannerKey = key;
  document.getElementById('cloudSyncBannerText').textContent = text;
  document.getElementById('cloudSyncBannerBtn').textContent = btn;
  document.getElementById('cloudSyncBanner').style.display = 'flex';
}
let cloudBannerKey = null;
function cloudHideBanner() { const b = document.getElementById('cloudSyncBanner'); if (b) b.style.display = 'none'; cloudBannerMode = null; showAppUpdateBanner(true); }
function cloudBannerDismiss() { cloudBannerDismissedFor = cloudBannerKey; cloudHideBanner(); }
function cloudBannerAction() {
  const mode = cloudBannerMode;
  cloudHideBanner();
  if (mode === 'remote') cloudDownloadStart();
  else openCloudModal();
}

// ===== v4.28.0: NEUERE CLOUD-DATEN AUTOMATISCH LADEN =====
// Nur ohne eigene, noch nicht gesicherte Änderungen; sonst Konflikt-Banner wie bisher.
let cloudWaitTimer = null, cloudLastInputAt = 0, cloudCheckRunning = false;
['input', 'change'].forEach(t => document.addEventListener(t, () => { cloudLastInputAt = Date.now(); }, true));

function cloudShowRemoteBanner(stamp) {
  if (cloudState === 'outdated') return;
  cloudState = 'remote';
  cloudShowBanner('remote', '☁️ Neuere Daten in der Cloud (Stand ' + cloudFmtDate(stamp) + ').', 'Jetzt laden', stamp);
}
function cloudHasLocalChanges() {
  flushPendingSave();
  const m = cloudLoadMeta();
  return !m || cloudDirty || cloudHash(localStorage.getItem(STORAGE_KEY) || '') !== m.localHash;
}
// Gerade eine Eingabe oder ein offenes Fenster? Dann nicht dazwischenfunken.
function cloudUserBusy() {
  if (Date.now() - cloudLastInputAt < 2000) return true;
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|file)$/.test(a.type)))) return true;
  return Array.from(document.querySelectorAll('[id*="Modal"]')).some(e => {
    const c = getComputedStyle(e);
    return c.position === 'fixed' && c.display !== 'none' && c.visibility !== 'hidden';
  });
}
async function cloudFetchRow() {
  const s = cloudLoadSession();
  if (!s) return null;
  const res = await cloudApi('/rest/v1/app_data?select=data,updated_at', 'GET', null, s.access_token);
  const row = res.ok && Array.isArray(res.data) ? res.data[0] : null;
  if (!row || cloudBlockIfTooNew(row)) return null;
  const d = row.data && row.data.data ? row.data.data : row.data;
  const valid = d && typeof d === 'object' && d.users && typeof d.users === 'object' && !Array.isArray(d.users);
  return { data: valid ? zuAktuellemFormat(d) : null, updated_at: row.updated_at };
}
// Vergleich unabhängig von der Reihenfolge der Felder (die Datenbank sortiert sie um)
function cloudCanonical(v) {
  if (Array.isArray(v)) return '[' + v.map(cloudCanonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + cloudCanonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
// Kein echter Konflikt: Der eigene Upload kam an, aber die Antwort ging verloren (z. B. App sofort geschlossen)
async function cloudAdoptIfSame() {
  const row = await cloudFetchRow();
  if (!row || !row.data) return false;
  flushPendingSave();
  const local = localStorage.getItem(STORAGE_KEY) || '{}';
  if (cloudCanonical(JSON.parse(local)) !== cloudCanonical(row.data)) return false;
  cloudSaveMeta(row.updated_at, local);
  cloudDirty = false; cloudState = 'idle'; clearTimeout(cloudAutoTimer); cloudHideBanner();
  return true;
}
function cloudWaitUntilFree() {
  clearTimeout(cloudWaitTimer);
  cloudWaitTimer = setTimeout(() => {
    if (cloudState !== 'remote' || document.visibilityState !== 'visible') return;   // beim Zurückkehren wird ohnehin neu geprüft
    if (cloudUserBusy()) cloudWaitUntilFree(); else cloudCheckRemote(true);
  }, 2000);
}
async function cloudAutoLoad(stamp) {
  let tried = null;
  try { tried = sessionStorage.getItem('gp_cloud_auto_tried'); } catch (e) {}
  if (!cloudAutoEnabled() || tried === stamp) { cloudShowRemoteBanner(stamp); return; }
  if (cloudUserBusy()) { cloudShowRemoteBanner(stamp); cloudWaitUntilFree(); return; }
  const row = await cloudFetchRow();
  if (!row) { cloudShowRemoteBanner(stamp); return; }
  // Während des Ladens kann sich etwas geändert haben: alles direkt vor dem Ersetzen noch einmal prüfen
  if (cloudSyncRunning) return;
  if (cloudHasLocalChanges()) { cloudEnterConflict(row.updated_at); return; }
  if (!row.data || cloudProfileCount(row.data) === 0) { cloudShowRemoteBanner(row.updated_at); return; }
  if (cloudUserBusy()) { cloudShowRemoteBanner(row.updated_at); cloudWaitUntilFree(); return; }
  if (document.visibilityState !== 'visible') { cloudLastRemoteCheck = 0; return; }
  try { sessionStorage.setItem('gp_cloud_auto_tried', row.updated_at); } catch (e) { cloudShowRemoteBanner(row.updated_at); return; }   // Schutz vor Neulade-Schleife
  cloudDownloadExecute(row.data, row.updated_at, true);
}
// Nach dem automatischen Laden wieder an derselben Stelle weitermachen
function cloudRememberPlace() {
  try {
    if (!currentUser) return;
    sessionStorage.setItem('gp_cloud_place', JSON.stringify({ user: currentUser, year: currentYear, month: currentMonth, tab: lastActiveTab, budgetTab: lastBudgetTab, sz: szOpenId, y: window.scrollY }));
  } catch (e) {}
}
function cloudRestorePlace() {
  try {
    const p = JSON.parse(sessionStorage.getItem('gp_cloud_place') || 'null');
    sessionStorage.removeItem('gp_cloud_place');
    if (!p || !allData.users[p.user]) return;
    currentUser = p.user; currentYear = p.year; currentMonth = p.month;
    renderUserUI(); renderInputs(); renderFixkosten(); renderSparkonten(); updateSummary(); updateYearDisplay();
    szOpenId = p.sz;
    switchTab(p.budgetTab);
    if (p.tab >= 0) switchTab(p.tab);
    window.scrollTo(0, p.y || 0);
  } catch (e) { console.warn('cloudRestorePlace:', e); }
}

async function cloudCheckRemote(force) {
  if (cloudCheckRunning) return;
  cloudCheckRunning = true;
  const letztePruefung = cloudLastRemoteCheck;
  try { await cloudCheckRemoteRun(force); } finally { cloudCheckRunning = false; }
  if (cloudLastRemoteCheck !== letztePruefung || buchungenWarten()) buchungenAbgleich();
}
async function cloudCheckRemoteRun(force) {
  if (!cloudAvailable()) return;
  const s0 = cloudLoadSession();
  if (!s0 || cloudSyncRunning) return;
  if (!force && Date.now() - cloudLastRemoteCheck < 10000) return;
  cloudLastRemoteCheck = Date.now();
  await cloudRefreshIfNeeded();
  const s = cloudLoadSession();
  if (!s) { cloudSessionLost(); return; }
  const g = await cloudApi(CLOUD_STAMP_SELECT, 'GET', null, s.access_token);
  if (!g.ok || !Array.isArray(g.data)) return;
  const row = g.data[0];
  if (cloudBlockIfTooNew(row)) return;
  const meta = cloudLoadMeta();
  if (!row) return;
  if (!meta) { cloudShowBanner('unknown', '☁️ In deinem Cloud-Konto liegen Daten (Stand ' + cloudFmtDate(row.updated_at) + '). Dieses Gerät wurde noch nicht abgeglichen.', 'Öffnen', row.updated_at); return; }
  if (row.updated_at === meta.updated_at) {
    if (cloudState === 'remote' || cloudState === 'conflict') { cloudState = 'idle'; cloudHideBanner(); }
    if (cloudHasLocalChanges()) cloudScheduleAutoUpload();   // v4.28.0: abgebrochenes Sichern nachholen
    cloudRenderSyncStatus();
    return;
  }
  if (cloudHasLocalChanges()) { if (!(await cloudAdoptIfSame())) cloudEnterConflict(row.updated_at); }
  else await cloudAutoLoad(row.updated_at);
  cloudRenderSyncStatus();
}
function cloudInitSync() {
  const m = cloudLoadMeta();
  if (m && m.rehash) { m.localHash = cloudHash(JSON.stringify(allData)); m.rehash = false; cloudWriteMeta(m); }
  cloudRenderSyncStatus();
  if (!cloudAvailable()) return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') cloudCheckRemote(false);
    else if (cloudDirty && cloudAutoEnabled() && cloudLoadMeta() && cloudState !== 'conflict' && cloudState !== 'outdated') cloudAutoUploadRun();
    else if (buchungenWarten()) buchungenAbgleich();
  });
  window.addEventListener('focus', () => cloudCheckRemote(false));   // v4.28.0: am Mac zurück ins Fenster
  window.addEventListener('online', () => { if (cloudDirty) cloudScheduleAutoUpload(); cloudCheckRemote(true); });
}

