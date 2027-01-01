// ===== v4.13.0: CLOUD-KONTO (NUR LOGIN, KEIN DATENSYNC) =====
// Auth direkt gegen Supabase (GoTrue REST), ohne externe Bibliothek. Der Schlüssel ist der öffentliche (publishable) Schlüssel und darf im Code stehen.
const CLOUD_URL = 'https://bvaqoladcaysmimhbyed.supabase.co';
const CLOUD_KEY = 'sb_publishable_H4XHMDt6SuDHwnTYqoWPeQ_N5EQtb_p';
const CLOUD_SESSION_KEY = 'gp_cloud_session';
let cloudMode = 'login';
let cloudRecovery = null; // v4.17.0
let cloudBusy = false;

function cloudAvailable() { return location.protocol === 'http:' || location.protocol === 'https:'; }
function cloudLoadSession() {
  try { const s = JSON.parse(localStorage.getItem(CLOUD_SESSION_KEY) || 'null'); return s && s.access_token ? s : null; } catch (e) { return null; }
}
function cloudSaveSession(s) { try { localStorage.setItem(CLOUD_SESSION_KEY, JSON.stringify(s)); } catch (e) {} }
function cloudClearSession() { try { localStorage.removeItem(CLOUD_SESSION_KEY); } catch (e) {} }
function cloudSessionFrom(d, fallbackEmail) {
  if (!d || !d.access_token) return null;
  return {
    access_token: d.access_token,
    refresh_token: d.refresh_token || '',
    expires_at: d.expires_at || (Math.floor(Date.now() / 1000) + (d.expires_in || 3600)),
    email: (d.user && d.user.email) || fallbackEmail || ''
  };
}
async function cloudApi(path, method, body, token, extra) {
  try {
    const res = await fetch(CLOUD_URL + path, {
      method: method,
      headers: Object.assign({ 'apikey': CLOUD_KEY, 'Authorization': 'Bearer ' + (token || CLOUD_KEY), 'Content-Type': 'application/json' }, extra || {}),
      body: body ? JSON.stringify(body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { ok: res.ok, status: res.status, data: data };
  } catch (e) {
    return { ok: false, status: 0, data: null, network: true };
  }
}
function cloudErrText(res) {
  if (res.network) return 'Keine Verbindung zum Cloud-Server. Bitte Internet prüfen.';
  const d = res.data || {};
  const msg = String(d.error_description || d.msg || d.message || d.error || '');
  const code = String(d.error_code || d.code || '');
  if (res.status === 429 || /rate.?limit/i.test(msg + code)) return 'Zu viele Versuche. Bitte kurz warten und erneut probieren.';
  if (/invalid login credentials/i.test(msg)) return 'E-Mail oder Passwort ist falsch.';
  if (/email not confirmed/i.test(msg + code)) return 'Bitte zuerst die E-Mail-Adresse über den Link in der Bestätigungs-Mail bestätigen.';
  if (/weak_password|password/i.test(code) || /weak|at least/i.test(msg)) return 'Das Passwort ist zu schwach oder zu kurz.';
  if (/invalid.*email|email_address_invalid/i.test(msg + code)) return 'Diese E-Mail-Adresse wird nicht akzeptiert.';
  return 'Fehler (' + res.status + '): ' + (msg || 'unbekannt');
}
async function cloudSignUp(email, pw) {
  const res = await cloudApi('/auth/v1/signup', 'POST', { email: email, password: pw });
  if (!res.ok) return { error: cloudErrText(res) };
  const sess = cloudSessionFrom(res.data, email);
  if (sess) { cloudSaveSession(sess); return { loggedIn: true }; }
  return { confirm: true };
}
async function cloudSignIn(email, pw) {
  const res = await cloudApi('/auth/v1/token?grant_type=password', 'POST', { email: email, password: pw });
  if (!res.ok) return { error: cloudErrText(res) };
  const sess = cloudSessionFrom(res.data, email);
  if (!sess) return { error: 'Anmeldung fehlgeschlagen.' };
  cloudSaveSession(sess);
  return { loggedIn: true };
}
let cloudLastValidate = 0;
async function cloudRefreshIfNeeded() {
  const s = cloudLoadSession();
  if (!s || !s.refresh_token) return;
  if (s.expires_at <= Math.floor(Date.now() / 1000) + 60) {
    const res = await cloudApi('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: s.refresh_token });
    if (res.ok) {
      const n = cloudSessionFrom(res.data, s.email);
      if (n) { if (!n.email) n.email = s.email; cloudSaveSession(n); }
    } else if (!res.network && res.status >= 400 && res.status < 500) {
      cloudClearSession(); cloudSessionLost();
    }
    cloudLastValidate = Date.now();
    return;
  }
  // v4.17.2: Sitzung beim Server pruefen (hoechstens einmal pro Minute). Wurde sie z.B. mit "Auf allen Geraeten abmelden" beendet,
  // lehnt der Server den Token ab und der Refresh-Token ist ungueltig -> dieses Geraet wird abgemeldet.
  if (Date.now() - cloudLastValidate < 60000) return;
  cloudLastValidate = Date.now();
  const u = await cloudApi('/auth/v1/user', 'GET', null, s.access_token);
  if (u.ok || u.network || u.status >= 500) return;
  if (u.status === 401 || u.status === 403) {
    const r = await cloudApi('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: s.refresh_token });
    if (r.ok) {
      const n = cloudSessionFrom(r.data, s.email);
      if (n) { if (!n.email) n.email = s.email; cloudSaveSession(n); }
    } else if (!r.network && r.status >= 400 && r.status < 500) {
      cloudClearSession(); cloudSessionLost();
    }
  }
}
let cloudSessionLostAt = 0;
function cloudSessionLost() {
  if (Date.now() - cloudSessionLostAt < 5000) return;
  cloudSessionLostAt = Date.now();
  cloudState = 'idle'; clearTimeout(cloudAutoTimer); cloudHideBanner();
  renderCloudUi();
  try { if (document.getElementById('cloudModal').classList.contains('active')) closeCloudModal(); } catch (e) {}
  showSuccessMessage('Du wurdest von diesem Gerät abgemeldet (Sitzung beendet). Deine Daten sind unverändert.');
}
async function cloudSignOutClick() {
  const s = cloudLoadSession();
  cloudClearSession();
  cloudDirty = false; cloudState = 'idle'; clearTimeout(cloudAutoTimer); cloudHideBanner();
  renderCloudUi();
  closeCloudModal();
  if (s && s.access_token) cloudApi('/auth/v1/logout?scope=local', 'POST', null, s.access_token);
  showSuccessMessage('Abgemeldet');
}
function cloudSignOutAllAsk() {
  openCloudConfirm('Auf allen Geräten abmelden?', 'Alle Geräte, auch dieses, werden von deinem Cloud-Konto abgemeldet (Mac, iPhone, Browser). Deine Daten bleiben auf den Geräten und in der Cloud erhalten. Zum erneuten Anmelden brauchst du E-Mail und Passwort.\n\nAndere Geräte merken die Abmeldung spätestens nach etwa einer Stunde.', 'Überall abmelden', true, cloudSignOutAll);
}
async function cloudSignOutAll() {
  await cloudRefreshIfNeeded();
  const s = cloudLoadSession();
  if (!s || !s.access_token) { renderCloudUi(); closeCloudModal(); return; }
  const res = await cloudApi('/auth/v1/logout?scope=global', 'POST', null, s.access_token);
  if (res.network) { cloudSetSyncResult('Keine Verbindung. Es wurde nichts abgemeldet. Bitte später erneut versuchen.', true); return; }
  if (!res.ok && res.status !== 401 && res.status !== 403) { cloudSetSyncResult('Abmelden auf allen Geräten ist fehlgeschlagen (Fehler ' + res.status + '). Es wurde nichts abgemeldet.', true); return; }
  // 401/403: Sitzung war serverseitig schon beendet -> lokal trotzdem abmelden
  cloudClearSession();
  cloudDirty = false; cloudState = 'idle'; clearTimeout(cloudAutoTimer); cloudHideBanner();
  renderCloudUi();
  closeCloudModal();
  showSuccessMessage('Auf allen Geräten abgemeldet');
}
async function cloudHandleRedirect() {
  // Bestätigungs-Link aus der E-Mail landet mit #access_token=... auf der App
  const h = (location.hash || '').replace(/^#/, '');
  if (!h || (h.indexOf('access_token=') < 0 && h.indexOf('error=') < 0)) return;
  const params = new URLSearchParams(h);
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  if (params.get('error')) {
    if (params.get('error_code') === 'otp_expired' || /recovery|reset/i.test(h)) { showSuccessMessage('Der Link ist abgelaufen oder wurde schon benutzt. Bitte "Passwort vergessen?" erneut anfordern.'); return; }
    showSuccessMessage('Bestätigung fehlgeschlagen oder Link abgelaufen. Bitte neu registrieren.');
    return;
  }
  const token = params.get('access_token');
  if (!token) return;
  const res = await cloudApi('/auth/v1/user', 'GET', null, token);
  if (params.get('type') === 'recovery') {
    // v4.17.0: Link zum Zuruecksetzen -> Token nur im Speicher halten, Session erst nach neuem Passwort speichern
    cloudRecovery = {
      access_token: token,
      refresh_token: params.get('refresh_token') || '',
      expires_at: parseInt(params.get('expires_at') || '0', 10) || (Math.floor(Date.now() / 1000) + (parseInt(params.get('expires_in') || '3600', 10))),
      email: (res.ok && res.data && res.data.email) || ''
    };
    cloudShowNewPw();
    return;
  }
  const sess = {
    access_token: token,
    refresh_token: params.get('refresh_token') || '',
    expires_at: parseInt(params.get('expires_at') || '0', 10) || (Math.floor(Date.now() / 1000) + (parseInt(params.get('expires_in') || '3600', 10))),
    email: (res.ok && res.data && res.data.email) || ''
  };
  cloudSaveSession(sess);
  renderCloudUi();
  showSuccessMessage('E-Mail bestätigt. Du bist angemeldet.');
}
