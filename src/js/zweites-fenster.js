// ===== v5.2.0.2: APP IN ZWEI FENSTERN =====
// Jedes Fenster hält die Daten im Speicher und schreibt sie als Ganzes. Deshalb:
// - Speichert ein anderes Fenster, übernimmt dieses den neuen Stand, sobald hier keine Eingabe und kein Fenster mehr offen ist.
// - Wird vorher hier gespeichert, werden beide Stände zusammengeführt (Vergleich mit dem gemeinsamen Ausgangsstand basisText).
let fremdTimer = null;
window.addEventListener('storage', e => { if (e.key === STORAGE_KEY || e.key === null) fremdenStandPruefen(); });
window.addEventListener('focus', () => fremdenStandPruefen());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fremdenStandPruefen(); });

// Je Feld gilt, wer es geändert hat. Haben beide dasselbe Feld geändert, gilt dieses Fenster. Listen mit IDs werden je Eintrag verglichen.
function staendeZusammenfuehren(basis, eigen, fremd) {
  const gleich = (a, b) => cloudCanonical(a) === cloudCanonical(b);
  if (gleich(eigen, basis)) return fremd;
  if (gleich(fremd, basis)) return eigen;
  const istObjekt = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const istListe = v => Array.isArray(v) && v.every(x => istObjekt(x) && x.id !== undefined) && new Set(v.map(x => x.id)).size === v.length;
  if (istObjekt(eigen) && istObjekt(fremd)) {
    const alt = istObjekt(basis) ? basis : {}, neu = {};
    new Set(Object.keys(fremd).concat(Object.keys(eigen))).forEach(k => {
      const wert = staendeZusammenfuehren(alt[k], eigen[k], fremd[k]);
      if (wert !== undefined) neu[k] = wert;
    });
    return neu;
  }
  if (istListe(eigen) && istListe(fremd)) {
    const nachId = l => new Map(l.map(x => [x.id, x])), b = nachId(istListe(basis) ? basis : []), e = nachId(eigen), f = nachId(fremd);
    return [...new Set([...f.keys(), ...e.keys()])].map(id => staendeZusammenfuehren(b.get(id), e.get(id), f.get(id))).filter(x => x !== undefined);
  }
  return eigen;
}
function mitAnderemFenster(eigen, gespeichert) {
  let fremd;
  try { fremd = zuAktuellemFormat(JSON.parse(gespeichert)); } catch (e) { return eigen; }   // unlesbar: nichts zu retten
  return JSON.stringify(staendeZusammenfuehren(JSON.parse(basisText || '{}'), JSON.parse(eigen), fremd));
}
function fremdenStandPruefen() {
  clearTimeout(fremdTimer);
  const text = localStorage.getItem(STORAGE_KEY);
  if (text === null || text === basisText) return;
  if (savePending || cloudUserBusy()) { fremdTimer = setTimeout(fremdenStandPruefen, 1000); return; }
  let neu;
  try { neu = zuAktuellemFormat(JSON.parse(text)); } catch (e) { console.warn('Stand des anderen Fensters:', e); return; }
  if (!neu || !neu.users) return;
  allData = neu;
  basisText = text;
  jahreGesehen = {};   // sonst kämen dort entfernte Jahre zurück
  inputCache = {};
  const angemeldet = !!currentUser, willkommen = document.getElementById('welcomeTab').classList.contains('active');
  if (angemeldet && !allData.users[currentUser]) currentUser = null;
  if (angemeldet && currentUser) {
    const inhalt = document.querySelector('.content'), hoehe = inhalt ? inhalt.scrollTop : 0, tab = lastActiveTab;
    renderUserUI(); renderInputs(); renderFixkosten(); renderSparkonten(); updateSummary();
    if (tab > 2) { lastActiveTab = -1; switchTab(tab); }
    if (inhalt) inhalt.scrollTop = hoehe;
  } else if (angemeldet || willkommen) { lastActiveTab = -1; showWelcomeScreen(); }
  cloudRenderSyncStatus();
  if (angemeldet && document.visibilityState === 'visible') showSuccessMessage('🔄 Änderungen aus einem anderen Fenster übernommen');
}

