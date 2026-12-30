/* pinn. add-on "habits" (js/habits.js, Compartir 2.3) – daily habits: a week per person, one star per habit and day.
   Classic script, loaded by pinn. after its texts (i18n/habits.<language>.js), shares the global scope with pinn.
   - page "habits": persons (own first, adults also the children), the week with a star per day, former weeks to look at
   - days of the current week can be corrected, days to come cannot be ticked; a day the habit is not meant for shows a dash
   - a habit can be put aside (its stars stay) or deleted with its stars
   - adding by voice: js/speech.js opens hbEdit() and saves it
   Data: /api/pinn/habits/… (pb_hooks/pinn-habits.js). */
const HB_STAR = 'M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z';
const HB_COLORS = 5, HB_IDEAS = 6;
const hbApi = window.pinnAddon.api('habits');
let hbData = null;        // answer of the server for the week on display
let hbFailed = false;
let hbWeek = '';          // first day of the week on display, '' = this week
let hbPerson = '';        // member ID, '' = the first one
let hbForm = null;        // habit in the form
const hbBusy = new Set(); // stars on their way: "<habit> <day>"

function hbSvg() { return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HB_STAR}"/></svg>`; }
function hbDate(iso) { return new Date(iso + 'T12:00:00'); }
function hbAdd(iso, n) { const d = hbDate(iso); d.setDate(d.getDate() + n); return isoDate(d); }
function hbThisWeek() { return isoDate(startOfWeek(new Date())); }
function hbFmt(iso, opts) { return hbDate(iso).toLocaleDateString(sysLocale(), opts); }
function hbUp(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function hbWho() { const l = (hbData && hbData.people) || []; return l.find(p => p.member === hbPerson) || l[0] || null; }
function hbName(id) { return memberLabel(memberById(id) || {}); }
// Habits in the week on display: this week the active ones, earlier those that existed then or have a star
function hbShown(p, week) {
  if (week === hbThisWeek()) return p.habits.filter(h => !h.ended);
  return p.habits.filter(h => p.stars[h.id].length || (h.since <= hbAdd(week, 6) && (!h.ended || h.ended >= week)));
}

async function hbLoad() {
  const week = hbWeek || hbThisWeek();
  try {
    const d = await hbApi.server.get('/list?week=' + week);
    if (week !== (hbWeek || hbThisWeek()) || hbBusy.size) return;   // turned the page or ticked a star meanwhile
    hbData = d; hbFailed = false;
  } catch (e) { hbFailed = true; }
  hbDraw();
}
function hbDraw() {
  const root = document.querySelector('#habitsSection .hb-root');
  if (!root || currentView !== 'habits') return;
  const at = root.contains(document.activeElement) ? document.activeElement.dataset.hb : '';
  hbRender(root);
  const el = at && [...root.querySelectorAll('[data-hb]')].find(b => b.dataset.hb === at);
  if (el) el.focus({ preventScroll: true });
}

/* ---------- Page ---------- */
function hbRender(root) {
  const page = html => { root.innerHTML = `<h2 class="sr-only">${escapeHtml(tk('habits.title'))}</h2><div class="hb-page">${html}</div>`; };
  const week = hbWeek || hbThisWeek(), p = hbWho();
  if (!hbData || hbData.week !== week) {
    return page(`<p role="status">${escapeHtml(tk(hbFailed ? 'habits.err.load' : 'habits.loading'))}</p>${hbFailed ? `<button type="button" class="hb-plain" data-hb="retry">${escapeHtml(tk('habits.retry'))}</button>` : ''}`);
  }
  if (!p) return page(`<p>${escapeHtml(tk('habits.noPerson'))}</p>`);
  const today = isoDate(new Date()), now = week === hbThisWeek(), days = [0, 1, 2, 3, 4, 5, 6].map(n => hbAdd(week, n)), list = hbShown(p, week);
  const has = (h, d) => p.stars[h.id].includes(d), due = list.filter(h => h.days.includes(String(days.indexOf(today) + 1)) || has(h, today));
  const chips = hbData.people.length < 2 ? '' : `<div class="hb-people">${hbData.people.map(x => `<button type="button" data-hb="person ${escapeHtml(x.member)}" aria-pressed="${x === p}">${escapeHtml(hbName(x.member))}</button>`).join('')}</div>`;
  const cell = (h, d, n) => {
    const on = has(h, d), cls = d === today ? ' is-today' : '';
    if (!on && !h.days.includes(String(n + 1))) return `<span class="hb-day${cls}"><span aria-hidden="true">–</span></span>`;
    if (!now || d > today) return `<span class="hb-day${cls}${on ? ' is-on' : d > today ? ' is-next' : ''}"${d > today ? '' : ` role="img" aria-label="${escapeHtml(hbFmt(d, { weekday: 'long' }) + ': ' + tk(on ? 'habits.done' : 'habits.notDone'))}"`}>${hbSvg()}</span>`;
    return `<button type="button" class="hb-day${cls}${on ? ' is-on' : ''}" data-hb="star ${h.id} ${d}" aria-pressed="${on}" aria-label="${escapeHtml(h.name + ', ' + hbFmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}">${hbSvg()}</button>`;
  };
  const rows = list.map(h => `<div class="hb-row hb-c${h.position % HB_COLORS}"><button type="button" class="hb-name" data-hb="edit ${h.id}" aria-label="${escapeHtml(tk('common.edit') + ': ' + h.name)}">${escapeHtml(h.name)}</button>${days.map((d, n) => cell(h, d, n)).join('')}</div>`).join('');
  const sum = days.map(d => { const n = list.filter(h => has(h, d)).length; return `<span class="hb-day${d === today ? ' is-today' : ''}">${d > today ? '' : n}</span>`; }).join('');
  const old = now ? p.habits.filter(h => h.ended) : [];
  page(`${chips}
    <div class="hb-head"><div><b>${escapeHtml(now ? tk('common.today') : tk('habits.week'))}</b><small>${escapeHtml(now ? hbUp(hbFmt(today, { weekday: 'long', day: 'numeric', month: 'long' })) : hbFmt(week, { day: 'numeric', month: 'short' }) + ' – ' + hbFmt(days[6], { day: 'numeric', month: 'short', year: 'numeric' }))}</small></div>
      ${now && list.length ? `<span class="hb-score" role="status">${escapeHtml(tk('habits.score', { n: due.filter(h => has(h, today)).length, all: due.length }))} ${hbSvg()}</span>` : ''}</div>
    <div class="hb-box"><div class="hb-row hb-top"><div class="hb-turn"><button type="button" data-hb="turn -7" aria-label="${escapeHtml(tk('habits.weekBefore'))}">‹</button><button type="button" data-hb="turn 7" aria-label="${escapeHtml(tk('habits.weekAfter'))}"${now ? ' disabled' : ''}>›</button></div>${days.map(d => `<span class="hb-day${d === today ? ' is-today' : ''}"><abbr title="${escapeHtml(hbFmt(d, { weekday: 'long' }))}">${escapeHtml(hbFmt(d, { weekday: 'narrow' }))}</abbr></span>`).join('')}</div>
      ${rows ? rows + `<div class="hb-row hb-sum"><span>${escapeHtml(tk('habits.stars'))}</span>${sum}</div>` : `<p class="hb-none">${escapeHtml(tk(now ? 'habits.empty' : 'habits.emptyWeek'))}</p>`}</div>
    ${rows ? `<p class="hb-hint">${escapeHtml(tk(now ? 'habits.hint' : 'habits.hintBefore'))}</p>` : ''}
    ${old.length ? `<h3 class="hb-old">${escapeHtml(tk('habits.old'))}</h3><div class="hb-olds">${old.map(h => `<button type="button" class="hb-plain" data-hb="edit ${h.id}">${escapeHtml(h.name)}</button>`).join('')}</div>` : ''}`);
}
async function hbStar(id, day) {
  const key = id + ' ' + day, p = hbWho(), stars = p.stars[id];
  if (hbBusy.has(key)) return;
  const on = !stars.includes(day), set = v => { const i = stars.indexOf(day); if (v && i < 0) stars.push(day); else if (!v && i >= 0) stars.splice(i, 1); };
  hbBusy.add(key); set(on); hbDraw();
  let gone = false;
  try { await hbApi.server.post('/star', { habit: id, day, on }); }
  catch (e) { set(!on); gone = !!(e.data && e.data.code === 'gone'); finShowToast(tk('habits.err.save'), true); }
  hbBusy.delete(key); hbDraw();
  if (gone) hbLoad();
}

/* ---------- Form ---------- */
function hbEdit(h) {
  const p = hbWho();
  hbForm = h ? { id: h.id } : { id: Array.from(crypto.getRandomValues(new Uint8Array(15)), x => 'abcdefghijklmnopqrstuvwxyz012345'[x % 32]).join(''), new: true };
  const on = h ? h.days : '1234567', mon = hbThisWeek(), form = hbForm;
  const ideas = h ? '' : `<p class="fz-lbl" id="hbIdeas">${escapeHtml(tk('habits.ideas'))}</p><div class="hb-pick" role="group" aria-labelledby="hbIdeas">${Array.from({ length: HB_IDEAS }, (_, i) => `<button type="button" data-hbidea>${escapeHtml(tk(`habits.idea.${i + 1}`))}</button>`).join('')}</div>`;
  const who = h || hbData.people.length < 2 ? '' : `<p class="fz-lbl" id="hbWhoLbl">${escapeHtml(tk('habits.who'))}</p><div class="hb-pick" role="group" aria-labelledby="hbWhoLbl">${hbData.people.map(x => `<button type="button" data-hbwho="${escapeHtml(x.member)}" aria-pressed="${x === p}">${escapeHtml(hbName(x.member))}</button>`).join('')}</div>`;
  fzOpenModal2(`<h3 class="font-head text-lg mb-4 pr-6">${escapeHtml(tk(h ? 'habits.edit' : 'habits.new'))}</h3><form id="hbForm" class="hb-form" novalidate>
    ${fzIn('hbName', tk('habits.name'), h ? h.name : '', { max: 60 })}${ideas}
    <p class="fz-lbl" id="hbDays">${escapeHtml(tk('habits.days'))}</p><div class="hb-pick hb-week" role="group" aria-labelledby="hbDays">${[1, 2, 3, 4, 5, 6, 7].map(n => `<button type="button" data-hbday="${n}" aria-pressed="${on.includes(String(n))}" aria-label="${escapeHtml(hbFmt(hbAdd(mon, n - 1), { weekday: 'long' }))}">${escapeHtml(hbFmt(hbAdd(mon, n - 1), { weekday: 'narrow' }))}</button>`).join('')}</div>${who}
    <p id="hbErr" class="hb-err hidden" role="alert"></p>
    <div class="hb-btns"><button type="button" class="hb-plain" data-hbdo="cancel">${escapeHtml(tk('common.cancel'))}</button><button type="submit" class="hb-main">${escapeHtml(tk('common.save'))}</button></div>
    ${h ? `<div class="hb-btns"><button type="button" class="hb-plain" data-hbdo="end">${escapeHtml(tk(h.ended ? 'habits.resume' : 'habits.stop'))}</button><button type="button" class="hb-plain hb-del" data-hbdo="delete">${escapeHtml(tk('common.delete'))}</button></div>` : ''}</form>`, (body) => {
    const el = body.querySelector('#hbForm'), name = el.querySelector('#hbName');
    el.addEventListener('submit', (e) => { e.preventDefault(); hbSave(); });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('hbidea' in b.dataset) name.value = b.textContent;
      else if (b.dataset.hbday) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      else if (b.dataset.hbwho) el.querySelectorAll('[data-hbwho]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      else if (b.dataset.hbdo === 'cancel') fzCloseModal2();
      else if (b.dataset.hbdo === 'end') hbSend('/end', { id: h.id, day: h.ended ? '' : isoDate(new Date()) }, form);
      else if (b.dataset.hbdo === 'delete' && await hbApi.ui.confirm({ title: tk('habits.deleteTitle'), text: tk('habits.deleteText', { name: h.name }), ok: tk('common.delete'), danger: true })) hbSend('/delete', { id: h.id }, form);
    });
    if (!h) setTimeout(() => name.focus({ preventScroll: true }), 50);
  });
}
function hbSave() {
  const el = document.getElementById('hbForm'), err = t => { fzShowErr('hbErr', tk(t)); };
  const name = fzVal('hbName'), days = [...el.querySelectorAll('[data-hbday][aria-pressed="true"]')].map(b => b.dataset.hbday).join(''), who = el.querySelector('[data-hbwho][aria-pressed="true"]');
  if (!name) { err('habits.err.name'); document.getElementById('hbName').focus(); return Promise.resolve(false); }
  if (!days) { err('habits.err.days'); return Promise.resolve(false); }
  const member = who ? who.dataset.hbwho : hbWho().member;
  return hbSend('/save', Object.assign({ name, days, member }, hbForm), hbForm, member);
}
// Sends the form; it stays open with a message when that did not work
async function hbSend(path, body, form, member) {
  if (form.busy) return false;
  form.busy = true;
  let bad = '';
  try { await hbApi.server.post(path, body); } catch (e) { bad = (e.data && e.data.code) || 'save'; }
  form.busy = false;
  if (bad && bad !== 'gone') { if (hbForm === form) fzShowErr('hbErr', tk(bad === 'many' ? 'habits.err.many' : 'habits.err.save')); return false; }
  if (bad) finShowToast(tk('habits.err.gone'), true);
  if (member) { hbPerson = member; if (body.new) hbWeek = ''; }
  if (hbForm === form && document.getElementById('hbForm')) fzCloseModal2();
  await hbLoad();
  return !bad;
}
// For js/speech.js: habit by voice. Returns true when it is saved, otherwise the form is open with its message
async function hbVoice(v) {
  setView('habits'); hbWeek = '';
  await hbLoad();
  if (!hbWho()) throw new Error(tk(hbFailed ? 'habits.err.load' : 'habits.noPerson'));
  hbEdit(null);
  document.getElementById('hbName').value = v.title;
  document.querySelectorAll('[data-hbday]').forEach(b => b.setAttribute('aria-pressed', String(v.days.includes(b.dataset.hbday))));
  return hbSave();
}

function hbWire(root) {
  root.parentElement.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hb]');
    if (!b) return;
    const [act, a, c] = b.dataset.hb.split(' ');
    if (act === 'star') hbStar(a, c);
    else if (act === 'person') { hbPerson = a; hbDraw(); }
    else if (act === 'edit') hbEdit(hbWho().habits.find(h => h.id === a));
    else if (act === 'new') { if (hbData && hbWho()) hbEdit(null); }
    else if (act === 'retry') hbLoad();
    else if (act === 'turn') { const w = hbAdd(hbWeek || hbThisWeek(), Number(a)); hbWeek = w >= hbThisWeek() ? '' : w; hbLoad(); }
  });
}

(function hbRegister() {
  if (!window.pinnAddon || typeof window.pinnAddon.register !== 'function') return;
  window.pinnAddon.register({
    id: 'habits',
    view: {
      label: () => tk('habits.title'),
      show: (sec) => {
        let root = sec.querySelector('.hb-root');
        if (!root) {
          root = document.createElement('div'); root.className = 'hb-root'; sec.appendChild(root);
          sec.insertAdjacentHTML('beforeend', `<button type="button" class="task-fab hb-add" data-hb="new" aria-label="${escapeHtml(tk('habits.new'))}"><span aria-hidden="true">+</span> <span class="hb-addtext">${escapeHtml(tk('habits.one'))}</span></button>`);
          hbWire(root);
        }
        hbWeek = '';
        hbDraw();
        hbLoad();
      },
    },
    ready: () => { hbApi.on('data.synced', () => { if (currentView === 'habits') hbLoad(); }); },
    help: { icon: '⭐', title: () => tk('habits.title'), quick: () => tk('habits.help.quick'), detail: () => tk('habits.help.detail') },
    exportLabels: { habits: () => tk('habits.title'), habit_stars: () => tk('habits.stars') },
  });
})();

// Marks this file as loaded
(window.PINN_PARTS = window.PINN_PARTS || []).push('habits');
