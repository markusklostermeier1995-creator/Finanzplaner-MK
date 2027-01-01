
async function cloudCheckConnection() {
  const out = document.getElementById('cloudCheckResult');
  const btn = document.getElementById('cloudCheckBtn');
  const set = (t, err) => { out.textContent = t; out.style.color = err ? '#b91c1c' : '#166534'; };
  await cloudRefreshIfNeeded();
  const s = cloudLoadSession();
  if (!s) { set('Du bist nicht angemeldet. Bitte neu anmelden.', true); return; }
  btn.disabled = true; set('Prüfe …', false);
  const res = await cloudApi('/rest/v1/app_data?select=user_id,updated_at', 'GET', null, s.access_token);
  btn.disabled = false;
  if (res.network) { set('Keine Verbindung zum Cloud-Server. Bitte Internet prüfen.', true); return; }
  const code = String((res.data && (res.data.code || res.data.error_code)) || '');
  if (res.status === 404 || code === 'PGRST205' || code === '42P01') { set('Verbindung steht, aber die Tabelle "app_data" fehlt. Das SQL-Skript wurde noch nicht in Supabase ausgeführt.', true); return; }
  if (res.status === 401 || res.status === 403) { set('Zugriff verweigert (' + res.status + '). Bitte ab- und wieder anmelden.', true); return; }
  if (!res.ok || !Array.isArray(res.data)) { set('Unerwartete Antwort (' + res.status + ').', true); return; }
  const b = await cloudApi('/rest/v1/buchungen?select=id&limit=1', 'GET', null, s.access_token);   // v5.0.1
  const bText = b.ok && Array.isArray(b.data) ? ' Die Tabelle für Buchungen ist bereit.' : buchungenTabelleFehlt(b) ? ' Die Tabelle für Buchungen fehlt noch.' : ' Die Tabelle für Buchungen ließ sich nicht prüfen (' + b.status + ').';
  if (res.data.length === 0) set('✓ Cloud erreichbar, Tabelle für dein Konto freigeschaltet. Es liegen noch keine Daten in der Cloud (das ist jetzt richtig).' + bText, false);
  else set('✓ Cloud erreichbar. Letzter Stand in der Cloud: ' + new Date(res.data[0].updated_at).toLocaleString('de-DE') + '.' + bText, false);
}
function renderCloudUi() {
  const s = cloudLoadSession();
  const status = document.getElementById('cloudMenuStatus');
  const btn = document.getElementById('cloudMenuButton');
  if (!status || !btn) return;
  if (!cloudAvailable()) {
    status.textContent = 'Nur in der gehosteten Version (GitHub Pages) verfügbar.';
    btn.style.display = 'none';
    return;
  }
  btn.style.display = '';
  if (s) {
    status.textContent = 'Angemeldet als ' + (s.email || 'Cloud-Konto') + '. ' + cloudShortState();
    btn.textContent = '☁️ Konto verwalten';
  } else {
    status.textContent = 'Nicht angemeldet. Deine Daten bleiben auf diesem Gerät.';
    btn.textContent = '☁️ Anmelden / Registrieren';
  }
}
function setCloudMode(mode) {
  cloudMode = mode;
  const login = mode === 'login';
  const reset = mode === 'reset';
  document.getElementById('cloudTabLogin').style.opacity = login ? '1' : '0.5';
  document.getElementById('cloudTabSignup').style.opacity = mode === 'signup' ? '1' : '0.5';
  document.getElementById('cloudSubmit').textContent = reset ? 'Link senden' : (login ? 'Anmelden' : 'Registrieren');
  document.getElementById('cloudPwHint').style.display = mode === 'signup' ? 'block' : 'none';
  document.getElementById('cloudPwField').style.display = reset ? 'none' : '';
  document.getElementById('cloudForgotWrap').style.display = login ? '' : 'none';
  document.getElementById('cloudResetHint').style.display = reset ? 'block' : 'none';
  document.getElementById('cloudPassword').setAttribute('autocomplete', login ? 'current-password' : 'new-password');
  setCloudMessage('', false);
}
function setCloudMessage(text, isError) {
  const el = document.getElementById('cloudMessage');
  if (!el) return;
  el.textContent = text;
  el.style.color = isError ? '#b91c1c' : '#166534';
}
function openCloudModal() {
  if (!cloudAvailable()) { showSuccessMessage('Cloud-Konto nur in der gehosteten Version verfügbar.'); return; }
  try { closeUserMenu(); } catch (e) {}
  const s = cloudLoadSession();
  document.getElementById('cloudViewIn').style.display = s ? 'block' : 'none';
  document.getElementById('cloudViewOut').style.display = s ? 'none' : 'block';
  document.getElementById('cloudViewNewPw').style.display = 'none';
  if (s) { document.getElementById('cloudViewEmail').textContent = s.email || ''; document.getElementById('cloudCheckResult').textContent = ''; document.getElementById('cloudSyncResult').textContent = ''; cloudRenderSyncStatus(); const _t = document.getElementById('cloudAutoToggle'); if (_t) _t.checked = cloudAutoEnabled(); }
  else { setCloudMode('login'); document.getElementById('cloudPassword').value = ''; }
  document.getElementById('cloudModal').classList.add('active');
}
function closeCloudModal() {
  const pw = document.getElementById('cloudPassword');
  if (pw) pw.value = '';
  document.getElementById('cloudModal').classList.remove('active');
}
async function submitCloud() {
  if (cloudBusy) return;
  const email = document.getElementById('cloudEmail').value.trim();
  const pw = document.getElementById('cloudPassword').value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setCloudMessage('Bitte eine gültige E-Mail-Adresse eingeben.', true); return; }
  if (cloudMode === 'reset') {
    cloudBusy = true;
    const rb = document.getElementById('cloudSubmit');
    rb.disabled = true;
    setCloudMessage('Bitte warten …', false);
    const rr = await cloudApi('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), 'POST', { email: email });
    cloudBusy = false;
    rb.disabled = false;
    if (rr.network) { setCloudMessage(cloudErrText(rr), true); return; }
    if (rr.status === 429) { setCloudMessage('Zu viele Anfragen. Bitte etwa eine Stunde warten und dann erneut probieren.', true); return; }
    // Immer dieselbe Antwort, egal ob die Adresse existiert
    setCloudMessage('Falls ein Konto mit dieser Adresse existiert, haben wir einen Link zum Zurücksetzen geschickt. Bitte auch den Spam-Ordner prüfen.', false);
    return;
  }
  if (!pw) { setCloudMessage('Bitte ein Passwort eingeben.', true); return; }
  if (cloudMode === 'signup' && pw.length < 10) { setCloudMessage('Das Passwort braucht mindestens 10 Zeichen.', true); return; }
  cloudBusy = true;
  const btn = document.getElementById('cloudSubmit');
  btn.disabled = true;
  setCloudMessage('Bitte warten …', false);
  const r = cloudMode === 'signup' ? await cloudSignUp(email, pw) : await cloudSignIn(email, pw);
  cloudBusy = false;
  btn.disabled = false;
  if (r.error) { setCloudMessage(r.error, true); return; }
  document.getElementById('cloudPassword').value = '';
  if (r.confirm) {
    setCloudMessage('Fast fertig: Falls die Adresse gültig ist, haben wir eine Bestätigungs-Mail geschickt. Bitte den Link darin öffnen, danach hier anmelden.', false);
    setCloudMode('login');
    setCloudMessage('Fast fertig: Falls die Adresse gültig ist, haben wir eine Bestätigungs-Mail geschickt. Bitte den Link darin öffnen, danach hier anmelden.', false);
    return;
  }
  renderCloudUi();
  closeCloudModal();
  showSuccessMessage('Angemeldet');
}
function cloudShowNewPw() {
  if (!cloudRecovery) return;
  try { closeUserMenu(); } catch (e) {}
  document.getElementById('cloudViewIn').style.display = 'none';
  document.getElementById('cloudViewOut').style.display = 'none';
  document.getElementById('cloudViewNewPw').style.display = 'block';
  document.getElementById('cloudNewPwEmail').textContent = cloudRecovery.email ? ('Konto: ' + cloudRecovery.email) : '';
  document.getElementById('cloudNewPw1').value = '';
  document.getElementById('cloudNewPw2').value = '';
  document.getElementById('cloudNewPwMessage').textContent = '';
  document.getElementById('cloudModal').classList.add('active');
}
function cloudNewPwMessage(text, isError) {
  const el = document.getElementById('cloudNewPwMessage');
  el.textContent = text;
  el.style.color = isError ? '#b91c1c' : '#166534';
}
function cloudCancelRecovery() {
  cloudRecovery = null;
  document.getElementById('cloudNewPw1').value = '';
  document.getElementById('cloudNewPw2').value = '';
  document.getElementById('cloudViewNewPw').style.display = 'none';
  closeCloudModal();
}
async function submitNewPassword() {
  if (cloudBusy || !cloudRecovery) return;
  const p1 = document.getElementById('cloudNewPw1').value;
  const p2 = document.getElementById('cloudNewPw2').value;
  if (p1.length < 10) { cloudNewPwMessage('Das Passwort braucht mindestens 10 Zeichen.', true); return; }
  if (p1 !== p2) { cloudNewPwMessage('Die beiden Passwörter sind nicht gleich.', true); return; }
  cloudBusy = true;
  const btn = document.getElementById('cloudNewPwSubmit');
  btn.disabled = true;
  cloudNewPwMessage('Bitte warten …', false);
  const res = await cloudApi('/auth/v1/user', 'PUT', { password: p1 }, cloudRecovery.access_token);
  cloudBusy = false;
  btn.disabled = false;
  if (!res.ok) {
    const d = res.data || {};
    const m = String(d.error_description || d.msg || d.message || '');
    if (/different from the old/i.test(m) || d.error_code === 'same_password') cloudNewPwMessage('Das neue Passwort muss sich vom alten unterscheiden.', true);
    else if (res.status === 401 || res.status === 403) cloudNewPwMessage('Der Link ist abgelaufen. Bitte "Passwort vergessen?" erneut anfordern.', true);
    else cloudNewPwMessage(cloudErrText(res), true);
    return;
  }
  cloudSaveSession(cloudRecovery);
  cloudRecovery = null;
  document.getElementById('cloudNewPw1').value = '';
  document.getElementById('cloudNewPw2').value = '';
  document.getElementById('cloudViewNewPw').style.display = 'none';
  renderCloudUi();
  closeCloudModal();
  showSuccessMessage('Neues Passwort gespeichert. Du bist angemeldet.');
}
function initCloud() {
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && document.getElementById('cloudModal').classList.contains('active') && document.getElementById('cloudViewOut').style.display !== 'none') {
      const t = e.target;
      if (t && (t.id === 'cloudEmail' || t.id === 'cloudPassword')) { e.preventDefault(); submitCloud(); }
    }
    if (e.key === 'Enter' && document.getElementById('cloudModal').classList.contains('active') && document.getElementById('cloudViewNewPw').style.display !== 'none') {
      const t2 = e.target;
      if (t2 && (t2.id === 'cloudNewPw1' || t2.id === 'cloudNewPw2')) { e.preventDefault(); submitNewPassword(); }
    }
    if (e.key === 'Escape' && document.getElementById('cloudConfirmModal').classList.contains('active')) closeCloudConfirm();
    else if (e.key === 'Escape' && document.getElementById('cloudModal').classList.contains('active')) closeCloudModal();
  });
  renderCloudUi();
  cloudCheckAfterReload();
  cloudInitSync();
  if (!cloudAvailable()) return;
  cloudHandleRedirect().then(() => cloudRefreshIfNeeded()).then(renderCloudUi).then(() => cloudCheckRemote(true)).catch(() => {});   // v4.28.0: Prüfung direkt nach dem Start
}

