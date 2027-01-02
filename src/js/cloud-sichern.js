// ===== v4.15.0: CLOUD SICHERN / LADEN (MANUELL) =====
// Pro Konto eine Zeile in app_data. Upload ersetzt die Cloud-Zeile, Download ersetzt die Daten dieses Geräts.
// Konfliktschutz: Der Upload klappt nur, wenn die Cloud-Zeile noch den Stand hat, den dieses Gerät zuletzt gesehen hat (updated_at).
let cloudConfirmAction = null;

function cloudUserId() {
  const s = cloudLoadSession();
  if (!s || !s.access_token) return null;
  try {
    const part = s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(part + '='.repeat((4 - part.length % 4) % 4))));
    return JSON.parse(json).sub || null;
  } catch (e) { return null; }
}
function cloudLoadMeta() {
  try {
    const m = JSON.parse(localStorage.getItem(CLOUD_META_KEY) || 'null');
    return m && m.user_id === cloudUserId() ? m : null;
  } catch (e) { return null; }
}
function cloudHash(str) { let h = 5381; for (let i = 0; i < str.length; i++) { h = ((h << 5) + h + str.charCodeAt(i)) | 0; } return h + ':' + str.length; }
function cloudWriteMeta(m) { try { localStorage.setItem(CLOUD_META_KEY, JSON.stringify(m)); } catch (e) {} }
// localString = Stand der lokalen Daten zum Zeitpunkt des Abgleichs; null = nach dem Neuladen neu bestimmen
function cloudSaveMeta(updatedAt, localString) {
  cloudWriteMeta({ user_id: cloudUserId(), updated_at: updatedAt, synced_at: new Date().toISOString(), localHash: localString ? cloudHash(localString) : null, rehash: !localString });
}
function cloudFmtDate(iso) { try { return new Date(iso).toLocaleString('de-DE'); } catch (e) { return String(iso); } }
function cloudProfileCount(d) { return d && d.users && typeof d.users === 'object' ? Object.keys(d.users).length : 0; }
function cloudToast(text, isError) {
  const msg = document.createElement('div');
  msg.style.cssText = 'position: fixed; top: 70px; left: 50%; transform: translateX(-50%); max-width: 90vw; background: ' + (isError ? '#DC2626' : '#10B981') + '; color: white; padding: 0.75rem 1.25rem; border-radius: 6px; z-index: 100002; font-size: 13px; font-weight: 600; box-shadow: 0 2px 8px rgba(0,0,0,0.2);';
  if (isError) msg.className = 'toast-fehler';   // v5.2.0.2: auch im dunklen Modus rot
  msg.textContent = text;
  document.body.appendChild(msg);
  setTimeout(() => msg.remove(), 4000);
}
function cloudSetSyncResult(text, isError) {
  const el = document.getElementById('cloudSyncResult');
  const modalOpen = document.getElementById('cloudModal') && document.getElementById('cloudModal').classList.contains('active');
  if (!modalOpen && text && isError) cloudToast(text, true);
  if (!el) return;
  el.textContent = text;
  el.style.color = isError ? '#b91c1c' : '#166534';
}
function cloudShortState() {
  if (cloudState === 'outdated') return '⚠️ Update nötig, Abgleich pausiert.';
  const m = cloudLoadMeta();
  if (!m) return 'Noch nicht abgeglichen.';
  if (cloudState === 'conflict') return '⚠️ Konflikt: Cloud und Gerät geändert.';
  if (cloudState === 'remote') return '☁️ Neuere Daten in der Cloud.';
  if (cloudState === 'error') return '⚠️ Nicht gesichert.';
  if (cloudSyncRunning) return '⏳ Sichere …';
  if (cloudDirty) return cloudAutoEnabled() ? '⏳ Änderungen werden gleich gesichert.' : 'Änderungen nicht gesichert (Automatik aus).';
  if (buchungenOffene().length) return '⏳ ' + buchungenOffenText();
  return '✓ Synchron.';
}
function cloudRenderSyncStatus() {
  const m = cloudLoadMeta();
  const el = document.getElementById('cloudSyncStatus');
  if (el) {
    let t;
    if (cloudState === 'outdated') t = '⚠️ ' + CLOUD_OUTDATED_TEXT;
    else if (!m) t = 'Dieses Gerät wurde noch nicht mit der Cloud abgeglichen. Sichere oder lade einmal manuell, danach läuft es automatisch.';
    else if (cloudState === 'conflict') t = '⚠️ Konflikt: Cloud und dieses Gerät wurden beide geändert. Entscheide bewusst: "In Cloud sichern" (Cloud wird überschrieben) oder "Aus Cloud laden" (Gerät wird überschrieben). Tipp: vorher exportieren.';
    else if (cloudState === 'remote') t = '☁️ In der Cloud liegen neuere Daten. Tippe auf "Aus Cloud laden".';
    else if (cloudState === 'error') t = '⚠️ Nicht gesichert: ' + cloudLastError + ' Die App versucht es bei der nächsten Änderung erneut.';
    else if (cloudSyncRunning) t = '⏳ Sichere …';
    else if (cloudDirty) t = cloudAutoEnabled() ? '⏳ Änderungen werden gleich gesichert …' : 'Änderungen sind noch nicht gesichert (Automatik ist aus).';
    else if (buchungenOffene().length) t = '⏳ ' + buchungenOffenText();
    else t = '✓ Synchron. Zuletzt abgeglichen: ' + cloudFmtDate(m.synced_at);
    el.textContent = t;
  }
  const menu = document.getElementById('cloudMenuStatus');
  const s = cloudLoadSession();
  if (menu && s) menu.textContent = 'Angemeldet als ' + (s.email || 'Cloud-Konto') + '. ' + cloudShortState();
}
// ===== v4.30.0: DATENVERSION (DATA_FORMAT steht oben beim Datenaufbau) =====
const CLOUD_STAMP_SELECT = '/rest/v1/app_data?select=updated_at,dataFormat:data-%3EdataFormat';
const CLOUD_OUTDATED_TEXT = 'Update nötig: Die Daten in der Cloud sind neuer als diese App. Der Abgleich pausiert, deine Änderungen bleiben auf diesem Gerät.';
function dataFormatTooNew(format) { return format !== undefined && format !== null && !(Number(format) <= DATA_FORMAT); }
// true = App ist zu alt für diese Cloud-Zeile: nichts laden, nichts sichern. Den Abgleich-Stand (Meta) nicht anfassen,
// damit die neue Version noch erkennt, dass dieses Gerät eigene Änderungen hat.
function cloudBlockIfTooNew(row) {
  const blocked = !!row && dataFormatTooNew(row.data ? row.data.dataFormat : row.dataFormat);
  const was = cloudState === 'outdated';
  if (blocked) {
    cloudState = 'outdated';
    clearTimeout(cloudAutoTimer); clearTimeout(cloudWaitTimer);
    if (!was) checkForAppUpdate(false);
  } else if (was) cloudState = 'idle';
  if (blocked || was) { cloudHideBanner(); cloudRenderSyncStatus(); }
  return blocked;
}
function cloudSyncErr(res) {
  if (res.network) return 'Keine Verbindung zum Cloud-Server. Bitte Internet prüfen.';
  const d = res.data || {};
  const code = String(d.code || d.error_code || '');
  if (res.status === 401 || res.status === 403) return 'Sitzung abgelaufen oder Zugriff verweigert. Bitte ab- und wieder anmelden.';
  if (res.status === 404 || code === 'PGRST205' || code === '42P01') return 'Die Tabelle "app_data" fehlt in Supabase (SQL-Skript nicht ausgeführt).';
  if (res.status === 413) return 'Das Datenpaket ist zu groß für die Cloud.';
  return 'Fehler (' + res.status + '): ' + String(d.message || d.msg || 'unbekannt');
}
function openCloudConfirm(title, body, okLabel, danger, action) {
  document.getElementById('cloudConfirmTitle').textContent = title;
  document.getElementById('cloudConfirmBody').textContent = body;
  const ok = document.getElementById('cloudConfirmOk');
  ok.textContent = okLabel;
  ok.style.background = danger ? '#EF4444' : '';
  cloudConfirmAction = action;
  document.getElementById('cloudConfirmModal').classList.add('active');
}
function closeCloudConfirm() {
  cloudConfirmAction = null;
  document.getElementById('cloudConfirmModal').classList.remove('active');
}
function runCloudConfirm() {
  const a = cloudConfirmAction;
  closeCloudConfirm();
  if (a) a();
}
function cloudSyncBusy(on) {
  ['cloudUploadBtn', 'cloudDownloadBtn'].forEach(id => { const b = document.getElementById(id); if (b) b.disabled = on; });
}

async function cloudUploadStart() {
  cloudSetSyncResult('', false);
  await cloudRefreshIfNeeded();
  const s = cloudLoadSession(), uid = cloudUserId();
  if (!s || !uid) { cloudSetSyncResult('Du bist nicht angemeldet. Bitte neu anmelden.', true); return; }
  const local = cloudProfileCount(allData);
  if (local === 0) { cloudSetSyncResult('Auf diesem Gerät gibt es noch keine Daten zum Sichern.', true); return; }
  cloudSyncBusy(true); cloudSetSyncResult('Prüfe Cloud-Stand …', false);
  const res = await cloudApi(CLOUD_STAMP_SELECT, 'GET', null, s.access_token);
  cloudSyncBusy(false);
  if (!res.ok || !Array.isArray(res.data)) { cloudSetSyncResult(cloudSyncErr(res), true); return; }
  cloudSetSyncResult('', false);
  const row = res.data[0] || null;
  if (cloudBlockIfTooNew(row)) { cloudSetSyncResult('Es wurde nichts gesichert. Schließe dieses Fenster und tippe oben auf "Installieren".', true); return; }
  const meta = cloudLoadMeta();
  if (!row) {
    openCloudConfirm('In Cloud sichern', 'In der Cloud liegt noch nichts.\n\nDer Stand dieses Geräts (' + local + ' Profil(e)) wird als erster Cloud-Stand gesichert.', 'Jetzt sichern', false, () => cloudUploadExecute(null));
  } else if (meta && meta.updated_at === row.updated_at) {
    openCloudConfirm('In Cloud sichern', 'Der Cloud-Stand vom ' + cloudFmtDate(row.updated_at) + ' wird durch den Stand dieses Geräts (' + local + ' Profil(e)) ersetzt.', 'Jetzt sichern', false, () => cloudUploadExecute(row.updated_at));
  } else {
    openCloudConfirm('⚠️ Cloud wurde anderswo geändert', 'In der Cloud liegt ein Stand vom ' + cloudFmtDate(row.updated_at) + ', den dieses Gerät noch nicht kennt (z. B. von einem anderen Gerät).\n\nWenn du jetzt sicherst, geht dieser Cloud-Stand verloren.\n\nTipp: Erst "Aus Cloud laden" und dann prüfen, oder vorher exportieren.', 'Cloud überschreiben', true, () => cloudUploadExecute(row.updated_at));
  }
}
// Kern: sichert den lokalen Stand; Rückgabe { updated_at } | { conflict: true } | { error: Text }
async function cloudUploadCore(expectedUpdatedAt) {
  await cloudRefreshIfNeeded();
  const s = cloudLoadSession(), uid = cloudUserId();
  if (!s || !uid) return { error: 'Du bist nicht angemeldet. Bitte neu anmelden.' };
  const snapshot = writeAllDataNow();   // v4.28.0: Gerät und Cloud halten exakt denselben Stand (Vergleich über localHash)
  if (snapshot === null) return { error: 'Dieses Gerät kann gerade nicht speichern. Bitte exportiere deine Daten.' };   // v5.2.0.2: sonst überschreibt nach dem Neustart der alte Stand die Cloud
  const counterBefore = cloudChangeCounter;
  const payload = { app: BACKUP_APP_NAME, appVersion: BACKUP_APP_VERSION, dataFormat: DATA_FORMAT, uploadedAt: new Date().toISOString(), data: JSON.parse(snapshot) };
  const extra = { 'Prefer': 'return=representation' };
  let res;
  if (expectedUpdatedAt) {
    res = await cloudApi('/rest/v1/app_data?user_id=eq.' + encodeURIComponent(uid) + '&updated_at=eq.' + encodeURIComponent(expectedUpdatedAt), 'PATCH', { data: payload }, s.access_token, extra);
  } else {
    res = await cloudApi('/rest/v1/app_data', 'POST', { user_id: uid, data: payload }, s.access_token, extra);
  }
  if (res.status === 409) return { conflict: true };
  if (!res.ok) return { error: cloudSyncErr(res) };
  if (!Array.isArray(res.data) || res.data.length === 0) return { conflict: true };
  cloudSaveMeta(res.data[0].updated_at, snapshot);
  if (cloudChangeCounter === counterBefore) cloudDirty = false;
  cloudState = 'idle';
  cloudHideBanner();
  return { updated_at: res.data[0].updated_at };
}
async function cloudUploadExecute(expectedUpdatedAt) {
  cloudSyncBusy(true); cloudSetSyncResult('Sichere …', false);
  cloudSyncRunning = true;
  const r = await cloudUploadCore(expectedUpdatedAt);
  cloudSyncRunning = false;
  cloudSyncBusy(false);
  if (r.conflict) { cloudSetSyncResult('Die Cloud wurde in der Zwischenzeit geändert. Nichts wurde überschrieben. Bitte erneut versuchen.', true); }
  else if (r.error) { cloudSetSyncResult(r.error, true); }
  else { cloudSetSyncResult('✓ Gesichert (' + cloudProfileCount(allData) + ' Profil(e)) am ' + cloudFmtDate(r.updated_at) + '.', false); buchungenAbgleich(true); }
  cloudRenderSyncStatus();
}

async function cloudDownloadStart() {
  cloudSetSyncResult('', false);
  await cloudRefreshIfNeeded();
  const s = cloudLoadSession();
  if (!s) { cloudSetSyncResult('Du bist nicht angemeldet. Bitte neu anmelden.', true); return; }
  cloudSyncBusy(true); cloudSetSyncResult('Lade Cloud-Stand …', false);
  const res = await cloudApi('/rest/v1/app_data?select=data,updated_at', 'GET', null, s.access_token);
  cloudSyncBusy(false);
  if (!res.ok || !Array.isArray(res.data)) { cloudSetSyncResult(cloudSyncErr(res), true); return; }
  const row = res.data[0];
  if (!row) { cloudSetSyncResult('In der Cloud liegt noch nichts. Sichere zuerst auf dem Gerät mit deinen Daten.', true); return; }
  if (cloudBlockIfTooNew(row)) { cloudSetSyncResult('Es wurde nichts geladen. Schließe dieses Fenster und tippe oben auf "Installieren".', true); return; }
  const cloudData = row.data && row.data.data ? row.data.data : row.data;
  if (!cloudData || typeof cloudData !== 'object' || !cloudData.users || typeof cloudData.users !== 'object' || Array.isArray(cloudData.users)) {
    cloudSetSyncResult('Der Cloud-Stand enthält keine gültigen Gehaltsplaner-Daten. Es wurde nichts verändert.', true);
    return;
  }
  cloudSetSyncResult('', false);
  const cloudCount = cloudProfileCount(cloudData), local = cloudProfileCount(allData);
  openCloudConfirm('Aus Cloud laden', 'Cloud-Stand vom ' + cloudFmtDate(row.updated_at) + ' (' + cloudCount + ' Profil(e)).\n\nDer aktuelle Stand dieses Geräts (' + local + ' Profil(e)) wird ersetzt. Vorher legt die App automatisch eine Sicherheitskopie auf diesem Gerät an.\n\nÄnderungen auf diesem Gerät, die nicht in der Cloud sind, gehen sonst verloren. Tipp: vorher exportieren.', 'Jetzt laden', true, () => cloudDownloadExecute(zuAktuellemFormat(cloudData), row.updated_at));
}
// auto = true (v4.28.0): ohne Rückfrage; nur mit gelungener Sicherheitskopie, danach zurück zur selben Stelle
function cloudDownloadExecute(cloudData, updatedAt, auto) {
  const previousSerialized = aktuellerStand();
  try {
    if (auto) {
      // Eigener Platz, damit die Kopie vom bewussten Laden (z. B. nach einem Konflikt) erhalten bleibt
      localStorage.setItem(CLOUD_AUTO_BACKUP_KEY, previousSerialized);
      if (localStorage.getItem(CLOUD_AUTO_BACKUP_KEY) !== previousSerialized) throw new Error('Sicherheitskopie nicht möglich.');
    } else {
      try { localStorage.setItem('haushaltsbuch_multiuser_before_cloud_load', previousSerialized); } catch (e) { console.warn('Sicherheitskopie vor Cloud-Laden nicht möglich:', e); }
    }
    clearTimeout(saveTimeout); savePending = false;   // v4.28.0: sonst schreibt pagehide den alten Stand zurück
    const serialized = JSON.stringify(cloudData);
    localStorage.setItem(STORAGE_KEY, serialized);
    if (localStorage.getItem(STORAGE_KEY) !== serialized) throw new Error('Der Browser hat die Daten nicht übernommen.');
    cloudSaveMeta(updatedAt, null);
    if (auto) {
      if ((cloudLoadMeta() || {}).updated_at !== updatedAt) throw new Error('Abgleich-Stand nicht gespeichert.');
      cloudRememberPlace();
    }
    window.name = 'gp_cloud:' + cloudProfileCount(cloudData);
    location.reload();
  } catch (err) {
    console.error('cloudDownloadExecute:', err);
    try { localStorage.setItem(STORAGE_KEY, previousSerialized); } catch (e) {}
    if (auto) { cloudShowRemoteBanner(updatedAt); return; }
    cloudSetSyncResult('Laden NICHT gespeichert: ' + err.message + ' Deine bisherigen Daten wurden nicht verändert.', true);
  }
}
function cloudCheckAfterReload() {
  cloudRestorePlace();
  try {
    const m = /^gp_cloud:(\d+)$/.exec(window.name || '');
    if (!m) return;
    window.name = '';
    buchungenHolen = true;   // v5.0.1: bewusst geladen, also auch bei ausgeschalteter Automatik die Buchungen holen
    const expected = parseInt(m[1], 10), actual = cloudProfileCount(allData);
    if (expected > 0 && actual === expected) setTimeout(() => showSuccessMessage('☁️ Cloud-Stand geladen: ' + actual + ' Profil(e)'), 300);
    else setTimeout(() => alert('Der Cloud-Stand wurde nicht dauerhaft gespeichert (Browser verwirft die Daten, z. B. privater Tab). Bitte in einem normalen Safari-Tab erneut laden.'), 300);
  } catch (e) {}
}

