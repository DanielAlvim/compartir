/* pinn. – The back button of the phone and of the browser (js/returnkey.js, since 1.184.0)
   Taken over into the core from the add-on "Zurück-Taste" that a user of pinn. built and shared (thank you).
   Order of one press: 1. close the popup that lies on top, 2. one level back inside the page
   (the settings and every add-on that offers levels), 3. the previous page. On the start page with nothing open the
   button does what it always did (it leaves pinn.).
   Every level has one entry in the history of the browser; pinn. keeps nothing else there.
   Levels inside a page:
   - core: ztAddLevels({ depth: () => number of open levels, step: () => go one of them back })
   - add-ons: the services "back.depth" and "back.step" (interface version 7, see addons/README.md); window.pinnBack.isOn()
     tells an add-on that the core manages the history, so it must not push own entries.
   Not on the family dashboard and not before the sign-in. Screens that must not be closed (lock screen, the gate of
   "kids' page only", anything with data-no-back) count as no popup. */

const ZT_MARK = 'pinnBack';
const ZT_MAX_PAGES = 20;
const ZT_CLOSERS = '[data-tk="common.cancel"], [data-tk="common.close"], [aria-label="Close"], [aria-label="Schließen"]';
const ZT_CLOSE_TEXTS = ['✕', '×', '✖'];
const ZT_NOT_POPUP = '#kidGate, #bioLockScreen, [data-no-back]';

let ztHere = '';           // the page shown
let ztTrail = [];          // the pages before it, the oldest first
let ztGoing = false;       // the back button is just changing the page
let ztReturning = false;   // history.go() of this file is on its way
let ztAt = 0;              // own history entries above the start entry
let ztTimer = 0;
const ztSources = [];      // levels of the core (settings …)

function ztAddLevels(src) {
  if (src && typeof src.depth === 'function' && typeof src.step === 'function') ztSources.push(src);
}

// not on the family dashboard and not before the sign-in
function ztActive() {
  try { return !!currentUser() && !isDashboardSession(); } catch (e) { return false; }
}
function ztHome() {
  try { return isViewAllowed('overview') ? 'overview' : firstAllowedView(); } catch (e) { return 'overview'; }
}
// the position stored in the entry shown; a page that replaced its entry (cleaning up a link) loses it - then the own count stays
function ztPosition() {
  try { const n = history.state && history.state[ZT_MARK]; return typeof n === 'number' && n >= 0 ? n : -1; } catch (e) { return -1; }
}

/* ---------- popups ---------- */
function ztIsOpen(el) {
  if (!el.isConnected || el.matches(ZT_NOT_POPUP) || el.closest(ZT_NOT_POPUP)) return false;
  const popup = (typeof isPopupOverlay === 'function' && isPopupOverlay(el)) || el.matches('.hp-overlay:not(.hidden)');
  if (!popup || !el.getClientRects().length) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.pointerEvents !== 'none' && Number(s.opacity) > 0.01;
}
// the open popups, the one on top last
function ztPopups() {
  try {
    const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
    // .hp-overlay: sheets without "fixed inset-0", e.g. the quick windows of the shortcuts
    return Array.from(document.querySelectorAll('.fixed.inset-0, .hp-overlay')).filter(ztIsOpen).sort((a, b) => z(a) - z(b));
  } catch (e) { return []; }
}
function ztCloseButton(popup) {
  return Array.from(popup.querySelectorAll('button')).find(b => b.getClientRects().length && !b.disabled
    && (b.matches(ZT_CLOSERS) || ZT_CLOSE_TEXTS.includes(b.textContent.trim()))) || null;
}
// Closes like a tap beside the popup. If pinn. asks ("really cancel?"), the answer counts and nothing else is tried.
function ztClosePopup(popup) {
  let asked = false;
  const confirmOfBrowser = window.confirm;
  window.confirm = (...args) => { asked = true; return confirmOfBrowser.apply(window, args); };
  try {
    popup.click();
    if (!asked && ztIsOpen(popup)) { const b = ztCloseButton(popup); if (b) b.click(); }
    if (!asked && ztIsOpen(popup)) popup.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  } finally { window.confirm = confirmOfBrowser; }
}

/* ---------- keyboard and screen readers (Compartir) ----------
   Every popup is announced as a window with its title, Tab stays inside the popup on top, Escape closes it like a tap beside it (with the
   question if something was changed) and afterwards the focus is back where it was. One place for all popups, those of add-ons included. */
const ZT_FOCUS = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const ztReturn = new Map();   // open popup -> element that had the focus before
let ztLastFocus = null;       // last element focused outside of popups
function ztDialogs() {
  const open = ztPopups();
  open.forEach(p => {
    if (ztReturn.has(p)) return;
    ztReturn.set(p, ztLastFocus);
    if (!p.getAttribute('role')) {
      const h = p.querySelector('h1, h2, h3, h4');
      p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true');
      if (h && !p.getAttribute('aria-label')) { if (!h.id) h.id = 'ztTitle' + ztReturn.size + Date.now(); p.setAttribute('aria-labelledby', h.id); }
    }
    // a label that stands directly before its field belongs to it, also for a screen reader
    p.querySelectorAll('label:not([for])').forEach(l => { const f = l.nextElementSibling; if (f && f.id && f.matches('input, select, textarea') && !l.querySelector('input, select, textarea')) l.htmlFor = f.id; });
  });
  ztReturn.forEach((from, p) => {
    if (open.includes(p)) return;
    ztReturn.delete(p);
    const now = document.activeElement;
    if (from && from.isConnected && from.getClientRects().length && (!now || now === document.body || p.contains(now))) from.focus({ preventScroll: true });
  });
}
document.addEventListener('focusin', (e) => { if (!ztPopups().some(p => p.contains(e.target))) ztLastFocus = e.target; });
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button, a[href], [role=button]'); if (b && !ztPopups().some(p => p.contains(b))) ztLastFocus = b; }, true);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
  const top = ztPopups().pop(); if (!top) return;
  const all = Array.from(top.querySelectorAll(ZT_FOCUS)).filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  if (!all.length) return;
  const now = document.activeElement, first = all[0], last = all[all.length - 1];
  if (!top.contains(now) || now === (e.shiftKey ? first : last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
}, true);
// after the handlers of the popups themselves: only what is still open then is closed here; never a popup below one that has just closed.
let ztEscTop = null;
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.isTrusted) ztEscTop = ztPopups().pop() || null; }, true);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !e.isTrusted || e.defaultPrevented) return;
  const top = ztEscTop; ztEscTop = null;
  if (top && ztIsOpen(top)) ztClosePopup(top);
});

/* ---------- levels ---------- */
function ztCount(n) { n = Number(n); return n > 0 ? Math.floor(n) : 0; }
function ztInside() {
  let sum = 0;
  ztSources.forEach(s => { try { sum += ztCount(s.depth()); } catch (e) { /* ignore */ } });
  try { if (typeof paCallAll === 'function') paCallAll('back.depth').forEach(n => { sum += ztCount(n); }); } catch (e) { /* ignore */ }
  return sum;
}
function ztLevels() {
  return ztActive() ? ztTrail.length + ztInside() + ztPopups().length : 0;
}

function ztStep() {
  const open = ztPopups();
  if (open.length) { ztClosePopup(open[open.length - 1]); return; }
  for (const s of ztSources) {
    try { if (ztCount(s.depth())) { s.step(); return; } } catch (e) { /* ignore */ }
  }
  try {
    if (typeof paCallAll === 'function' && paCallAll('back.depth').some(n => ztCount(n))) { paCallAll('back.step'); return; }
  } catch (e) { /* ignore */ }
  if (!ztTrail.length) return;
  const to = ztTrail.pop();
  ztGoing = true;
  try { setView(to); } finally { ztGoing = false; }
}

// as many history entries as there are levels
function ztSync() {
  ztTimer = 0;
  try { ztDialogs(); } catch (e) { /* keyboard help only */ }
  try { menuDoorLabel(); } catch (e) { /* Menu not built yet */ }
  if (ztReturning) return; // goes on in the popstate
  try {
    const want = ztLevels();
    for (let n = ztAt + 1; n <= want; n++) history.pushState({ [ZT_MARK]: n }, '');
    if (want > ztAt) ztAt = want;
    else if (want < ztAt) ztGoBack(ztAt - want);
    else if (ztAt && ztPosition() < 0) history.replaceState({ [ZT_MARK]: ztAt }, ''); // the entry was replaced by a page: mark it again
  } catch (e) { console.warn('[back]', e); }
}
function ztGoBack(n) {
  ztReturning = true;
  ztAt = Math.max(0, ztAt - n);
  history.go(-n);
  setTimeout(() => { if (ztReturning) { ztReturning = false; ztLater(); } }, 1000); // in case no popstate comes
}
function ztLater(ms) { if (!ztTimer) ztTimer = setTimeout(ztSync, ms || 60); }

window.addEventListener('popstate', () => {
  const pos = ztPosition();
  if (ztReturning) { ztReturning = false; if (pos >= 0) ztAt = pos; ztLater(); return; }
  const was = ztAt;
  ztAt = pos >= 0 ? pos : Math.max(0, ztAt - 1);
  if (!ztActive()) return;
  try { if (ztAt < was && ztAt < ztLevels()) ztStep(); } catch (e) { console.warn('[back]', e); }
  clearTimeout(ztTimer); ztTimer = 0;
  ztLater(120); // a popup needs a moment to disappear
});

/* ---------- the pages (called by setView in js/views.js) ---------- */
function ztOnView(name) {
  const home = ztHome();
  if (name === home) ztTrail = [];
  else if (!ztHere) ztTrail = [home];
  else if (name !== ztHere && !ztGoing) {
    const i = ztTrail.indexOf(name);
    if (i >= 0) ztTrail = ztTrail.slice(0, i); // back on a page of the way: no circles
    else ztTrail.push(ztHere);
    if (ztTrail[0] !== home) ztTrail.unshift(home);
    if (ztTrail.length > ZT_MAX_PAGES) ztTrail.splice(1, ztTrail.length - ZT_MAX_PAGES);
  }
  ztHere = name;
  ztLater();
}
// a change somewhere inside a page (e.g. the settings opened a card): count the levels anew
function ztRefresh() { ztLater(); }

ztAddLevels({ depth: () => (menuBackButton() ? 1 : 0), step: () => menuBackButton().click() }); // pages with a "Back" button of their own (js/menu.js)
ztAddLevels({ depth: shoppingDepth, step: shoppingBack });

window.pinnBack = Object.freeze({ isOn: () => ztActive(), refresh: ztRefresh });

(function ztStart() {
  // entries left over from before a reload (also of the former add-ons "Zurück-Taste" and "Einstellungen+")
  try {
    const s = history.state || {};
    const n = s[ZT_MARK] || s.zurueckTaste || s.meEinstellungen || 0;
    if (n > 0) { ztReturning = true; history.go(-n); setTimeout(() => { ztReturning = false; ztLater(); }, 1000); }
  } catch (e) { /* ignore */ }
  const watch = () => {
    // popups appear and disappear without a message: look after every change of the page (at most every 60 ms)
    new MutationObserver(() => ztLater()).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    window.addEventListener('resize', () => ztLater());
  };
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('returnkey');
