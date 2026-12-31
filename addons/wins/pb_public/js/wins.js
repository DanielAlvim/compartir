/* pinn. add-on "wins" (js/wins.js) – Little Wins: small everyday wins that add up over the year.
   Classic script, loaded by pinn. after its texts (i18n/wins.<language>.js), shares the global scope with pinn.
   - page "wins": quick form, totals (week, month, year), the garden of the year, "remember a win", history by month with a category filter
   - tile of the overview with the number of this week and a quick form, shortcut, search
   - after ticking off a task (event task.done) a bar offers "save as a little win"; other add-ons use the service "wins.offer"
   Nothing is ever saved without a tap. Data: /api/pinn/wins/… (pb_hooks/pinn-wins.js), private to the profile. */

const WINS_CATS = [
  { id: 'family', icon: '🏡', c: '#D9822B' }, { id: 'health', icon: '💪', c: '#C2477F' }, { id: 'work', icon: '💼', c: '#3E78B2' },
  { id: 'home', icon: '🧹', c: '#7A5CC0' }, { id: 'learning', icon: '📚', c: '#1F8A8A' }, { id: 'me', icon: '😊', c: '#B08A12' },
];
const WINS_PLAIN = { id: '', icon: '🌱', c: '#4E9A51' };
const WINS_MONTHS_STEP = 6;
const winsApi = window.pinnAddon.api('wins');
let winsAll = null;          // null = not loaded yet
let winsFailed = false;
let winsYear = new Date().getFullYear();
let winsFilter = '';         // category of the history, '' = all
let winsMonths = WINS_MONTHS_STEP;
let winsRemembered = '';     // ID of the win on display
let winsTileBody = null;
let winsOfferTimer = 0;

function winsCat(id) { return WINS_CATS.find(c => c.id === id) || WINS_PLAIN; }
function winsCatLabel(id) { return id ? tk(`wins.cat.${id}`) : tk('wins.cat.none'); }
function winsDay(iso, opts) { return new Date(iso + 'T00:00:00').toLocaleDateString(sysLocale(), opts || { day: 'numeric', month: 'long', year: 'numeric' }); }
function winsSort() { winsAll.sort((a, b) => b.date.localeCompare(a.date)); }
function winsTotals() {
  const now = new Date(), today = isoDate(now), week = isoDate(startOfWeek(now));
  const count = (from) => (winsAll || []).filter(w => w.date >= from && w.date <= today).length;
  return { week: count(week), month: count(today.slice(0, 8) + '01'), year: count(today.slice(0, 5) + '01-01') };
}

async function winsLoad() {
  try { winsAll = (await winsApi.server.get('/list')).wins || []; winsFailed = false; }
  catch (e) { winsFailed = true; }
  winsDraw();
}
async function winsStore(win) {
  const saved = (await winsApi.server.post('/save', win)).win;
  winsAll = (winsAll || []).filter(w => w.id !== saved.id).concat(saved);
  winsSort();
  winsDraw();
  return saved;
}
// Saves with a message; returns true when it worked (the text stays in the field otherwise)
async function winsTry(win) {
  try { await winsStore(win); finShowToast(tk('wins.saved')); return true; }
  catch (e) { finShowToast(tk(e.data && e.data.code === 'date' ? 'wins.err.date' : 'wins.err.save'), true); return false; }
}
// Called by the voice of pinn. (js/speech.js) after the person has confirmed
async function winsVoice(v) {
  try { await winsStore({ text: v.text, date: v.date, category: '' }); }
  catch (e) { throw new Error(tk(e.data && e.data.code === 'date' ? 'wins.err.date' : 'wins.err.save')); }
}
async function winsDelete(id) {
  if (!await winsApi.ui.confirm({ title: tk('wins.deleteTitle'), text: (winsAll.find(w => w.id === id) || {}).text, ok: tk('common.delete'), danger: true })) return false;
  try { await winsApi.server.post('/delete', { id }); } catch (e) { finShowToast(tk('wins.err.save'), true); return false; }
  winsAll = winsAll.filter(w => w.id !== id);
  if (winsRemembered === id) winsRemembered = '';
  winsDraw();
  return true;
}
function winsDraw() {
  const root = document.querySelector('#winsSection .wins-root');
  if (root && currentView === 'wins') winsRender(root);
  if (winsTileBody && winsTileBody.isConnected) winsTile(winsTileBody);
}

/* ---------- Forms ---------- */
function winsCatOptions(sel) {
  return [WINS_PLAIN].concat(WINS_CATS).map(c => `<option value="${c.id}"${c.id === (sel || '') ? ' selected' : ''}>${c.icon} ${escapeHtml(winsCatLabel(c.id))}</option>`).join('');
}
function winsQuickHtml(full) {
  return `<form class="wins-quick" data-wins-quick>
    <input name="text" class="fz-in" type="text" maxlength="280" required autocomplete="off" enterkeyhint="done" placeholder="${escapeHtml(tk('wins.placeholder'))}" aria-label="${escapeHtml(tk('wins.text'))}" />
    ${full ? `<input name="date" class="fz-in" type="date" required max="${isoDate(new Date())}" value="${isoDate(new Date())}" aria-label="${escapeHtml(tk('wins.date'))}" />
    <select name="category" class="fz-in" aria-label="${escapeHtml(tk('wins.category'))}">${winsCatOptions('')}</select>` : ''}
    <button type="submit" class="px-4 py-2 rounded-lg bg-pine text-white text-sm font-medium">${escapeHtml(tk('common.add'))}</button>
  </form>`;
}
async function winsQuickSubmit(form) {
  const btn = form.querySelector('button');
  btn.disabled = true;
  const v = (n) => (form.elements[n] ? form.elements[n].value : '');
  const place = form.parentElement.closest('.wins-root, .pa-tile-body') || form.parentElement;
  const ok = await winsTry({ text: v('text'), date: v('date') || isoDate(new Date()), category: v('category') });
  btn.disabled = false;
  if (!ok) return;
  // the page was drawn again with the typed text: empty the form that is there now, ready for the next win
  const f = place.querySelector('[data-wins-quick]') || form;
  f.reset();
  f.elements.text.focus({ preventScroll: true });
}
function winsEditor(win) {
  const w = win || { text: '', date: isoDate(new Date()), category: '' };
  fzOpenModal2(`<h3 class="font-head text-lg mb-4 pr-6">${escapeHtml(tk(win && win.id ? 'wins.edit' : 'wins.new'))}</h3>
    <form id="winsForm">${fzIn('winsText', tk('wins.text'), w.text, { max: 280, ph: tk('wins.placeholder') })}
    <div class="wins-two">${fzIn('winsDate', tk('wins.date'), w.date, { type: 'date' })}
    <div class="fz-field"><label class="fz-lbl" for="winsCategory">${escapeHtml(tk('wins.category'))}</label><select id="winsCategory" class="fz-in">${winsCatOptions(w.category)}</select></div></div>
    <div class="flex items-center gap-2 mt-4">${w.id ? `<button type="button" id="winsDel" class="px-3 py-2 rounded-lg border border-red-300 text-sm text-red-500">${escapeHtml(tk('common.delete'))}</button>` : ''}<span class="flex-1"></span>
    <button type="submit" id="winsSave" class="px-4 py-2 rounded-lg bg-pine text-white text-sm font-medium">${escapeHtml(tk('common.save'))}</button></div></form>`, (body) => {
    const text = body.querySelector('#winsText');
    text.required = true;
    body.querySelector('#winsDate').max = isoDate(new Date());
    body.querySelector('#winsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = body.querySelector('#winsSave');
      btn.disabled = true;
      if (await winsTry({ id: w.id || '', text: text.value, date: fzVal('winsDate'), category: fzVal('winsCategory') })) fzCloseModal2();
      btn.disabled = false;
    });
    const del = body.querySelector('#winsDel');
    if (del) del.addEventListener('click', async () => { if (await winsDelete(w.id)) fzCloseModal2(); });
    setTimeout(() => text.focus(), 50);
  });
}

/* ---------- The garden: twelve stems, a leaf for every day with a win ---------- */
function winsGarden(year) {
  const days = {};
  winsAll.forEach(w => { if (w.date.slice(0, 4) === String(year)) (days[w.date] = days[w.date] || []).push(w); });
  const total = Object.values(days).reduce((n, l) => n + l.length, 0);
  // one leaf per day with a win, the oldest at the bottom: the stem grows with every one, an empty month is only a sprout
  const months = [...Array(12)].map((_, m) => Object.keys(days).filter(d => Number(d.slice(5, 7)) === m + 1).sort());
  const most = Math.max(...months.map(l => l.length)), step = Math.min(20, 250 / (most + 1)), G = Math.max(70, 30 + (most + 1) * step);
  let out = '';
  months.forEach((list, m) => {
    const x = 30 + m * 60, high = 12 + list.length * step, top = G - high, bend = Math.min(5, high / 18);
    out += `<path class="wins-stem" d="M${x} ${G}C${x - bend} ${G - high / 3} ${x + bend} ${top + high / 3} ${x} ${top}"/>`;
    if (!list.length) out += `<circle class="wins-bud" cx="${x}" cy="${top}" r="3"/>`;
    list.forEach((iso, i) => {
      const l = days[iso], y = top + (list.length - 1 - i) * step + 4, t = (G - y) / high, u = 1 - t;
      const sx = x - 3 * bend * u * u * t + 3 * bend * u * t * t;      // the stem bends: the leaf starts on it
      const side = i % 2 ? 1 : -1, w = 23 + Math.min(l.length - 1, 3) * 3;
      out += `<path class="wins-leaf" style="fill:${winsCat(l[0].category).c}" d="M${sx.toFixed(1)} ${y.toFixed(1)}q${side * w * 0.35} ${-w * 0.62} ${side * w} ${-w * 0.42}q${-side * w * 0.3} ${w * 0.62} ${-side * w} ${w * 0.42}z"><title>${escapeHtml(winsDay(iso) + ': ' + l.map(q => q.text).join(' · '))}</title></path>`;
    });
    out += `<text class="wins-month" x="${x}" y="${G + 26}" text-anchor="middle">${escapeHtml(new Date(year, m, 1).toLocaleDateString(sysLocale(), { month: 'short' }).replace('.', ''))}</text>`;
  });
  return `<svg class="wins-garden" viewBox="0 0 720 ${G + 36}" role="img" aria-label="${escapeHtml(tk('wins.gardenLabel', { n: total, year }))}"><path class="wins-ground" d="M0 ${G}Q360 ${G - 8} 720 ${G}V${G + 5}H0z"/>${out}</svg>`;
}

/* ---------- Page ---------- */
function winsRow(w) {
  const c = winsCat(w.category);
  return `<li class="wins-row"><span class="wins-ico" style="background:${c.c}22" title="${escapeHtml(winsCatLabel(w.category))}">${c.icon}</span>
    <span class="wins-text">${escapeHtml(w.text)}<small>${escapeHtml(winsDay(w.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</small></span>
    <button type="button" class="wins-link" data-wins-edit="${w.id}" aria-label="${escapeHtml(tk('common.edit') + ': ' + w.text)}">${escapeHtml(tk('common.edit'))}</button></li>`;
}
function winsHistory() {
  const list = winsAll.filter(w => !winsFilter || w.category === winsFilter);
  const months = [];
  list.forEach(w => {
    const k = w.date.slice(0, 7);
    if (!months.length || months[months.length - 1].k !== k) months.push({ k, l: [] });
    months[months.length - 1].l.push(w);
  });
  if (!months.length) return `<p class="wins-hint">${escapeHtml(tk('wins.noneInCategory'))}</p>`;
  return months.slice(0, winsMonths).map(m => `<h4 class="wins-h">${escapeHtml(winsDay(m.k + '-01', { month: 'long', year: 'numeric' }))} · ${m.l.length}</h4><ul class="wins-list">${m.l.map(winsRow).join('')}</ul>`).join('')
    + (months.length > winsMonths ? `<button type="button" class="wins-link" data-wins-more>${escapeHtml(tk('wins.older'))}</button>` : '');
}
function winsRender(root) {
  if (!winsAll) {
    root.innerHTML = `<div class="wins-page"><p class="wins-hint">${escapeHtml(tk(winsFailed ? 'wins.err.load' : 'wins.loading'))}</p>${winsFailed ? `<button type="button" class="wins-link" data-wins-retry>${escapeHtml(tk('wins.retry'))}</button>` : ''}</div>`;
    return;
  }
  const t = winsTotals(), now = new Date().getFullYear();
  const first = winsAll.length ? Math.min(now, Number(winsAll[winsAll.length - 1].date.slice(0, 4))) : now;
  const mem = winsAll.find(w => w.id === winsRemembered);
  // what is being typed survives a redraw
  const old = root.querySelector('[data-wins-quick]'), typed = old && ['text', 'date', 'category'].map(n => old.elements[n].value);
  const card = (label, n) => `<div class="wins-total"><b>${n}</b><span>${escapeHtml(label)}</span></div>`;
  root.innerHTML = `<div class="px-4 sm:px-6 pt-4 pb-3 border-b border-ink/10 flex items-center justify-between gap-2"><h2 class="font-head text-lg">${escapeHtml(tk('wins.title'))}</h2></div><div class="wins-page">
    <p class="wins-hint">🔒 ${escapeHtml(tk('wins.intro'))}</p>
    ${winsQuickHtml(true)}
    ${winsAll.length ? '' : `<div class="wins-card wins-empty"><span aria-hidden="true">🌱</span><b>${escapeHtml(tk('wins.emptyTitle'))}</b><p>${escapeHtml(tk('wins.emptyText'))}</p></div>`}
    <div class="wins-totals">${card(tk('wins.week'), t.week)}${card(tk('wins.month'), t.month)}${card(tk('wins.year'), t.year)}</div>
    <div class="wins-card"><div class="wins-bar"><h3 class="font-head">${escapeHtml(tk('wins.garden'))}</h3><span class="flex-1"></span>
      <button type="button" class="wins-step" data-wins-year="-1" aria-label="${winsYear - 1}"${winsYear <= first ? ' disabled' : ''}>‹</button><b>${winsYear}</b>
      <button type="button" class="wins-step" data-wins-year="1" aria-label="${winsYear + 1}"${winsYear >= now ? ' disabled' : ''}>›</button></div>${winsGarden(winsYear)}</div>
    ${winsAll.length ? `<div class="wins-card"><div class="wins-bar"><h3 class="font-head">${escapeHtml(tk('wins.remember'))}</h3><span class="flex-1"></span>
      <button type="button" class="wins-link" data-wins-random>✨ ${escapeHtml(tk(mem ? 'wins.another' : 'wins.show'))}</button></div>
      <p class="wins-memory" aria-live="polite">${mem ? `${winsCat(mem.category).icon} ${escapeHtml(mem.text)}<small>${escapeHtml(winsDay(mem.date))}</small>` : ''}</p></div>
    <div class="wins-bar"><h3 class="font-head">${escapeHtml(tk('wins.history'))}</h3><span class="flex-1"></span>
      <select class="fz-in wins-filter" data-wins-filter aria-label="${escapeHtml(tk('wins.category'))}"><option value="">${escapeHtml(tk('wins.allCategories'))}</option>${WINS_CATS.map(c => `<option value="${c.id}"${c.id === winsFilter ? ' selected' : ''}>${c.icon} ${escapeHtml(winsCatLabel(c.id))}</option>`).join('')}</select></div>
    ${winsHistory()}` : ''}</div>`;
  if (typed) { const f = root.querySelector('[data-wins-quick]'); ['text', 'date', 'category'].forEach((n, i) => { f.elements[n].value = typed[i]; }); }
}
function winsRandom() {
  const pool = winsAll.filter(w => w.id !== winsRemembered);
  if (pool.length) winsRemembered = pool[Math.floor(Math.random() * pool.length)].id;
}
function winsWire(root) {
  root.addEventListener('submit', (e) => { if (e.target.matches('[data-wins-quick]')) { e.preventDefault(); winsQuickSubmit(e.target); } });
  // redraws replace the buttons: the keyboard goes back to the same one
  const redraw = (sel) => { winsRender(root); const el = root.querySelector(sel); if (el) el.focus(); };
  root.addEventListener('change', (e) => { if (e.target.matches('[data-wins-filter]')) { winsFilter = e.target.value; winsMonths = WINS_MONTHS_STEP; redraw('[data-wins-filter]'); } });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.winsEdit) winsEditor(winsAll.find(w => w.id === b.dataset.winsEdit));
    else if (b.dataset.winsYear) { winsYear += Number(b.dataset.winsYear); redraw(`[data-wins-year="${b.dataset.winsYear}"]`); }
    else if ('winsRandom' in b.dataset) { winsRandom(); redraw('[data-wins-random]'); }
    else if ('winsMore' in b.dataset) { winsMonths += WINS_MONTHS_STEP; winsRender(root); }
    else if ('winsRetry' in b.dataset) winsLoad();
  });
}
function winsTile(body) {
  winsTileBody = body;
  if (!body.dataset.winsWired) {
    body.dataset.winsWired = '1';
    body.addEventListener('submit', (e) => { if (e.target.matches('[data-wins-quick]')) { e.preventDefault(); winsQuickSubmit(e.target); } });
  }
  if (!body.querySelector('[data-wins-quick]')) body.innerHTML = '<p class="wins-hint" data-wins-week></p>' + winsQuickHtml(false);
  const n = winsAll ? winsTotals().week : 0;
  body.querySelector('[data-wins-week]').textContent = n ? '🌱 ' + tk('wins.tileWeek', { n }) : '🌱 ' + tk('wins.tileEmpty');
}

/* ---------- "Save as a little win" ---------- */
function winsOffer(o) {
  const text = String((o && o.text) || '').trim().slice(0, 280);
  if (!text || isCurrentUserGuest()) return false;
  winsOfferClose();
  const bar = document.createElement('div');
  bar.id = 'winsOffer';
  bar.className = 'wins-offer';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span class="wins-text">🌱 ${escapeHtml(text)}</span><button type="button" class="wins-offer-ok">${escapeHtml(tk('wins.offer'))}</button><button type="button" class="wins-step" aria-label="${escapeHtml(tk('common.close'))}">×</button>`;
  document.body.appendChild(bar);
  const [ok, no] = bar.querySelectorAll('button');
  ok.addEventListener('click', async () => { ok.disabled = true; clearTimeout(winsOfferTimer); if (await winsTry({ text, date: isoDate(new Date()), category: (o && o.category) || '' })) winsOfferClose(); else ok.disabled = false; });
  no.addEventListener('click', winsOfferClose);
  const later = () => { clearTimeout(winsOfferTimer); winsOfferTimer = setTimeout(winsOfferClose, 10000); };
  bar.addEventListener('focusin', () => clearTimeout(winsOfferTimer));
  bar.addEventListener('focusout', later);
  later();
  return true;
}
function winsOfferClose() { clearTimeout(winsOfferTimer); const b = document.getElementById('winsOffer'); if (b) b.remove(); }

(function winsRegister() {
  if (!window.pinnAddon || typeof window.pinnAddon.register !== 'function') return;
  window.pinnAddon.register({
    id: 'wins',
    view: {
      label: () => tk('wins.title'),
      show: (sec) => {
        let root = sec.querySelector('.wins-root');
        if (!root) { root = document.createElement('div'); root.className = 'wins-root'; sec.appendChild(root); winsWire(root); }
        winsRender(root);
        winsLoad();
      },
    },
    ready: () => {
      if (isCurrentUserGuest()) return;
      winsLoad();
      winsApi.on('task.done', (t) => { if (t && t.done) winsOffer({ text: t.title }); else winsOfferClose(); });
    },
    tiles: [{ id: 'wins', icon: '🌱', label: () => tk('wins.title'), hint: () => tk('wins.tileHint'), available: () => !isCurrentUserGuest(), render: winsTile }],
    shortcuts: [{ id: 'win', group: 'everyday', c: ['#7CC47F', '#3F8A43'], view: 'wins', guests: false,
      g: '<path d="M12 21v-9"/><path d="M12 13c0-5 3-8 8-8 0 5-3 8-8 8z"/><path d="M12 16c0-4-3-6-7-6 0 4 3 6 7 6z"/>', label: () => tk('wins.new'), run: () => winsEditor(null) }],
    search: (words) => (winsAll || []).filter(w => words.every(q => gsNorm(w.text).includes(q))).slice(0, 8)
      .map(w => ({ icon: winsCat(w.category).icon, title: w.text, sub: tk('wins.title') + ' · ' + winsDay(w.date), hay: w.text, run: () => { setView('wins'); winsEditor(w); } })),
    help: { icon: '🌱', title: () => tk('wins.title'), quick: () => tk('wins.help.quick'), detail: () => tk('wins.help.detail') },
    exportLabels: { wins: () => tk('wins.title') },
    provides: { 'wins.offer': winsOffer },
  });
})();

// Marks this file as loaded
(window.PINN_PARTS = window.PINN_PARTS || []).push('wins');
