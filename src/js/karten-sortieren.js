// ===== v4.11.0: DRAG & DROP SORTIERUNG DER BUDGET-CARDS =====
function katKey(kat, idx) { return kat && kat.id ? String(kat.id) : 'idx' + idx; }
function getKategorieBudgetOrder(kategorien) {
  const user = allData.users[currentUser];
  const saved = (user && Array.isArray(user.budgetOrder)) ? user.budgetOrder : [];
  const result = [];
  saved.forEach(key => {
    const i = kategorien.findIndex((k, n) => katKey(k, n) === key);
    if (i >= 0 && result.indexOf(i) < 0) result.push(i);
  });
  kategorien.forEach((k, n) => { if (result.indexOf(n) < 0) result.push(n); });
  return result;
}
function saveKategorieBudgetOrder() {
  const kategorien = getKategorien();
  const cards = document.querySelectorAll('#categoriesContainer .kat-card');
  const order = [];
  cards.forEach(c => { const i = parseInt(c.getAttribute('data-kat'), 10); if (kategorien[i]) order.push(katKey(kategorien[i], i)); });
  const user = allData.users[currentUser];
  const old = JSON.stringify(user.budgetOrder || []);
  if (JSON.stringify(order) === old) return false;
  user.budgetOrder = order;
  saveAllData();
  return true;
}
const katDrag = { pending: null, active: null, suppressClickUntil: 0, raf: null, scrollSpeed: 0, lastY: 0, timer: null, startX: 0, startY: 0, kind: null };
function katDragBegin(card, x, y) {
  const r = card.getBoundingClientRect();
  const ph = document.createElement('div');
  ph.className = 'kat-placeholder';
  ph.style.height = r.height + 'px';
  card.parentNode.insertBefore(ph, card);
  katDrag.active = { card, ph, grabDy: y - r.top, left: r.left, width: r.width, startOrder: Array.from(document.querySelectorAll('#categoriesContainer .kat-card')).map(c => c.getAttribute('data-kat')).join(',') };
  card.classList.add('kat-dragging');
  card.style.left = r.left + 'px'; card.style.width = r.width + 'px'; card.style.top = r.top + 'px';
  document.body.classList.add('kat-drag-active');
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
  katDrag.lastY = y;
}
function katDragReposition(y) {
  const a = katDrag.active; if (!a) return;
  const others = Array.from(document.querySelectorAll('#categoriesContainer .kat-card:not(.kat-dragging)'));
  let before = null;
  for (const c of others) { const r = c.getBoundingClientRect(); if (y < r.top + r.height / 2) { before = c; break; } }
  if (before) { if (a.ph.nextSibling !== before) before.parentNode.insertBefore(a.ph, before); }
  else { const last = others[others.length - 1]; if (last && last.nextSibling !== a.ph) last.parentNode.insertBefore(a.ph, last.nextSibling); }
}
function katDragMove(y) {
  const a = katDrag.active; if (!a) return;
  katDrag.lastY = y;
  a.card.style.top = (y - a.grabDy) + 'px';
  katDragReposition(y);
  const vh = window.innerHeight, edge = 70;
  katDrag.scrollSpeed = y < edge ? -Math.ceil((edge - y) / 5) : (y > vh - edge ? Math.ceil((y - (vh - edge)) / 5) : 0);
  if (katDrag.scrollSpeed && !katDrag.raf) katDrag.raf = requestAnimationFrame(katAutoScroll);
}
function katAutoScroll() {
  katDrag.raf = null;
  if (!katDrag.active || !katDrag.scrollSpeed) return;
  const sc = document.querySelector('.content') || document.scrollingElement;
  const useWin = !sc || sc.scrollHeight <= sc.clientHeight;
  if (useWin) window.scrollBy(0, katDrag.scrollSpeed); else sc.scrollTop += katDrag.scrollSpeed;
  katDragReposition(katDrag.lastY);
  katDrag.raf = requestAnimationFrame(katAutoScroll);
}
function katDragEnd() {
  clearTimeout(katDrag.timer); katDrag.timer = null;
  katDrag.pending = null;
  const a = katDrag.active;
  if (!a) return;
  katDrag.active = null; katDrag.scrollSpeed = 0;
  if (katDrag.raf) { cancelAnimationFrame(katDrag.raf); katDrag.raf = null; }
  a.ph.parentNode.insertBefore(a.card, a.ph);
  a.ph.remove();
  a.card.classList.remove('kat-dragging');
  a.card.style.left = a.card.style.top = a.card.style.width = '';
  document.body.classList.remove('kat-drag-active');
  katDrag.suppressClickUntil = Date.now() + 400;
  if (saveKategorieBudgetOrder()) showSuccessMessage('Reihenfolge gespeichert');
}
function initKatDragDrop() {
  const cont = document.getElementById('categoriesContainer');
  if (!cont || cont._katDnd) return;
  cont._katDnd = true;
  const cardOf = t => t && t.closest ? t.closest('.kat-card') : null;
  // Touch: Langdruck
  cont.addEventListener('touchstart', e => {
    const card = cardOf(e.target); if (!card || e.touches.length !== 1) return;
    const t = e.touches[0];
    katDrag.startX = t.clientX; katDrag.startY = t.clientY; katDrag.kind = 'touch'; katDrag.pending = card;
    clearTimeout(katDrag.timer);
    katDrag.timer = setTimeout(() => { if (katDrag.pending === card) { katDrag.pending = null; katDragBegin(card, katDrag.startX, katDrag.startY); } }, 400);
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (katDrag.active) { e.preventDefault(); katDragMove(t.clientY); return; }
    if (katDrag.pending && Math.hypot(t.clientX - katDrag.startX, t.clientY - katDrag.startY) > 10) { clearTimeout(katDrag.timer); katDrag.pending = null; }
  }, { passive: false });
  const touchEnd = e => {
    clearTimeout(katDrag.timer); katDrag.pending = null;
    if (katDrag.active) { if (e.cancelable) e.preventDefault(); katDragEnd(); }
  };
  document.addEventListener('touchend', touchEnd, { passive: false });
  document.addEventListener('touchcancel', touchEnd, { passive: false });
  // Maus
  cont.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    const card = cardOf(e.target); if (!card) return;
    katDrag.startX = e.clientX; katDrag.startY = e.clientY; katDrag.kind = 'mouse'; katDrag.pending = card;
  });
  document.addEventListener('mousemove', e => {
    if (katDrag.kind !== 'mouse') return;
    if (katDrag.active) { katDragMove(e.clientY); return; }
    if (katDrag.pending && Math.hypot(e.clientX - katDrag.startX, e.clientY - katDrag.startY) > 6) {
      const c = katDrag.pending; katDrag.pending = null; katDragBegin(c, katDrag.startX, katDrag.startY); katDragMove(e.clientY);
    }
  });
  document.addEventListener('mouseup', () => { if (katDrag.kind === 'mouse') { katDrag.pending = null; katDragEnd(); } });
  cont.addEventListener('contextmenu', e => { if (katDrag.pending || katDrag.active) e.preventDefault(); });
  cont.addEventListener('dragstart', e => e.preventDefault());
}

