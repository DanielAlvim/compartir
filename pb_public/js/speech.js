/* pinn. – Adding by voice: the microphone, the listening screen and the confirmation (js/speech.js, since 2.3.0; look css/speech.css)
   One button in the header (#vzBtn), the same on every page. It knows the page that is open: "milk and eggs" on Shopping goes to the
   shopping list; with the destination said ("new task …") a sentence works from any page.
   - Listening is done by the speech recognition of the browser (Portuguese); it starts only after a tap. pinn. keeps no recording.
   - js/speechparse.js reads the sentence. Nothing is saved or sent before the person taps "Confirm".
   - Saving goes through the normal form of the page (filled and saved in its own code), so its checks, rights, offline queue and events are
     the same as by hand. If a form objects, it stays open with its message and the rest waits.
   - Shown with the app in Portuguese and not for guests. Without speech recognition the sentence is typed. */
const VZ_INFO_KEY = 'pinn.voiceInfo';
const VZ_KINDS = {   // page the kind belongs to, name in the confirmation
  task: { view: 'tasks', label: 'say.kind.task' }, event: { view: 'calendar', label: 'say.kind.event' }, reminder: { view: 'board', label: 'say.kind.reminder' },
  shopping: { view: 'lists', label: 'say.kind.shopping' }, pantry: { view: 'pantry', label: 'say.kind.pantry' }, glucose: { view: 'family', label: 'say.kind.glucose' },
  appointment: { view: 'family', label: 'say.kind.appointment' }, med: { view: 'family', label: 'say.kind.med' },
  maint: { view: 'home', label: 'say.kind.maint' }, recipe: { view: 'recipes', label: 'say.kind.recipe' }, expense: { view: 'finance', label: 'say.kind.expense' },
  vehicle: { view: 'vehicles', label: 'say.kind.vehicle' }, chat: { view: 'chat', label: 'say.kind.chat' },
  habit: { view: 'habits', label: 'say.kind.habit' }, win: { view: 'wins', label: 'say.kind.win' }, book: { view: 'library', label: 'say.kind.book' }, alarm: { view: 'alarm', label: 'say.kind.alarm' }, diary: { view: 'diary', label: 'diary.title' },
};
const VZ_EXAMPLES = { tasks: ['say.ex.task', 'say.ex.task2'], calendar: ['say.ex.event', 'say.ex.event2'], lists: ['say.ex.shopping', 'say.ex.shopping2'], board: ['say.ex.reminder'], pantry: ['say.ex.pantry'], health: ['say.ex.glucose', 'say.ex.appointment', 'say.ex.med'], habits: ['say.ex.habit', 'say.ex.habit2'],
  home: ['say.ex.maint'], recipes: ['say.ex.recipe'], finance: ['say.ex.expense'], vehicles: ['say.ex.vehicle', 'say.ex.vehicle2'], chat: ['say.ex.chat'], wins: ['say.ex.win'], library: ['say.ex.book'], alarm: ['say.ex.alarm'], diary: ['say.ex.diary'], mental: ['say.ex.diary'], '': ['say.ex.task2', 'say.ex.shopping', 'say.ex.event'] };
let vz = null;   // { page, heard, items, rec, run }

function vzLang() { const c = pinnLangCode(); return c === 'pt' ? 'pt-BR' : c === 'pt-PT' ? 'pt-PT' : ''; }
function vzSync() { document.body.classList.toggle('vz-on', !!vzLang() && !!currentUser() && !isCurrentUserGuest()); }
function vzCars() { return typeof fzActiveVehicles === 'function' ? fzActiveVehicles().map(v => ({ id: v.id, name: fzShortName(v) })) : []; }
function vzCan(kind) {
  const v = VZ_KINDS[kind].view;
  if (!isViewAllowed(v) || (typeof mlsHidden === 'function' && mlsHidden(v))) return false;
  return kind === 'glucose' ? typeof hgOpenForm === 'function' : kind === 'appointment' || kind === 'med' ? typeof ghVoice === 'function' && !!famMyMemberId() : kind === 'habit' ? typeof hbVoice === 'function' : kind === 'win' ? typeof winsVoice === 'function' : kind === 'book' ? typeof libVoice === 'function' : kind === 'alarm' ? typeof alarmVoice === 'function' : kind === 'vehicle' ? vzCars().length > 0 : kind === 'expense' ? !(fundsServer === true && !activeFund()) : kind === 'maint' ? typeof hsCanEdit === 'function' && hsCanEdit() : true;
}

/* ---------- Window ---------- */
function vzBox() {
  let el = document.getElementById('vzModal');
  if (!el) {
    el = document.createElement('div'); el.id = 'vzModal'; el.className = 'hidden fixed inset-0';
    document.body.appendChild(el);
    el.addEventListener('click', vzClick);
    el.addEventListener('submit', (e) => { e.preventDefault(); vzRead(el.querySelector('#vzType').value); });
    el.addEventListener('change', (e) => { const i = e.target.closest('[data-vzf]'); if (i) vzTakeInputs(); });
  }
  return el;
}
function vzShow(html, full) {
  const el = vzBox();
  el.className = 'fixed inset-0 ' + (full ? 'vz-full' : 'vz-sheet');
  el.innerHTML = full ? html : `<div class="vz-card">${html}</div>`;
  const f = el.querySelector('[data-focus]'); if (f) f.focus({ preventScroll: true });
}
function vzClose() { vzStop(); vz = null; const el = document.getElementById('vzModal'); if (el) { el.className = 'hidden fixed inset-0'; el.innerHTML = ''; } }
function vzButtons(main, act, plain) {
  return `<div class="vz-btns"><button type="button" data-vz="close" data-tk="common.cancel">${escapeHtml(tk('common.cancel'))}</button><button type="${plain || 'button'}" class="vz-main" data-vz="${act}" data-focus>${escapeHtml(main)}</button></div>`;
}
// The page a sentence without a destination belongs to ('' = none, e.g. Menu and settings)
function vzPage() { return currentView === 'family' ? (famTab === 'health' ? 'health' : '') : VZ_KIND_OF_PAGE[currentView] ? currentView : ''; }
function vzOpen() {
  vzClose();
  vz = { page: vzPage(), heard: '', items: [] };
  let known = false; try { known = !!localStorage.getItem(VZ_INFO_KEY); } catch (e) { /* storage blocked: shown every time */ }
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) return vzWrite(tk('say.unsupported'));
  if (known) return vzListen();
  vzShow(`<h2>${escapeHtml(tk('say.info.title'))}</h2><p>${escapeHtml(tk('say.info.how'))}</p><p>${escapeHtml(tk('say.info.privacy'))}</p>
    ${vzButtons(tk('say.info.start'), 'start')}<button type="button" class="vz-link" data-vz="write">${escapeHtml(tk('say.type'))}</button>`);
}

/* ---------- Listening ---------- */
function vzStop() { const r = vz && vz.rec; if (r) { vz.rec = null; try { r.abort(); } catch (e) { /* not running */ } } }
function vzListen() {
  vzStop();
  vz.heard = '';
  const bars = [26, 36, 34, 76, 48, 80, 42, 72, 28, 62, 84, 70, 76].map(h => `<i style="height:${h}px"></i>`).join('');
  vzShow(`<button type="button" class="vz-x" data-vz="close" aria-label="${escapeHtml(tk('common.close'))}">×</button>
    <div class="vz-mid"><h2 class="vz-live">${escapeHtml(tk('say.listening'))}</h2><div class="vz-bars" aria-hidden="true">${bars}</div>
      <div class="vz-heard" id="vzHeard" aria-live="polite"><span class="vz-hint">${escapeHtml(tk('say.for', { example: tk(VZ_EXAMPLES[vz.page] ? VZ_EXAMPLES[vz.page][0] : VZ_EXAMPLES[''][0]) }))}</span></div></div>
    <button type="button" class="vz-done" data-vz="done" data-focus>${escapeHtml(tk('say.done'))}</button><button type="button" class="vz-link" data-vz="write">${escapeHtml(tk('say.type'))}</button>`, true);
  const R = window.SpeechRecognition || window.webkitSpeechRecognition, rec = new R(), me = vz;
  let failed = '';
  me.rec = rec;
  rec.lang = vzLang() || 'pt-PT'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  const on = () => vz === me && me.rec === rec, loud = yes => { const b = document.querySelector('#vzModal .vz-bars'); if (b && on()) b.classList.toggle('on', yes); };
  rec.onspeechstart = () => loud(true); rec.onspeechend = () => loud(false);
  rec.onresult = (e) => {
    if (!on()) return;
    me.heard = Array.from(e.results).map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
    const box = document.getElementById('vzHeard'); if (box && me.heard) box.textContent = '“' + me.heard + '”';
    loud(true);
  };
  rec.onerror = (e) => { failed = e.error || 'error'; };
  rec.onend = () => {
    if (!on()) return;
    me.rec = null;
    if (me.heard) return vzRead(me.heard);
    vzWrite(tk(/not-allowed/.test(failed) && failed !== 'service-not-allowed' ? 'say.err.denied' : failed === 'network' ? 'say.err.network' : failed === 'audio-capture' ? 'say.err.noMic' : /service|language/.test(failed) ? 'say.unsupported' : 'say.err.silence'), !/allowed|language|capture/.test(failed));
  };
  try { rec.start(); } catch (e) { me.rec = null; vzWrite(tk('say.unsupported')); }
}
// "Done": the recognition still gives its last words; if it does not end by itself, take what is on the screen
function vzDone() {
  const me = vz, rec = vz.rec;
  if (!rec) return;
  try { rec.stop(); } catch (e) { /* ended already */ }
  setTimeout(() => { if (vz === me && me.rec === rec) { vzStop(); if (me.heard) vzRead(me.heard); else vzWrite(tk('say.err.silence'), true); } }, 2000);
}
function vzWrite(msg, again) {
  vzStop();
  const ex = [...new Set((VZ_EXAMPLES[vz.page] || []).concat(VZ_EXAMPLES['']))].slice(0, 3).map(k => `<button type="button" class="vz-ex" data-vz="example">“${escapeHtml(tk(k))}”</button>`).join('');
  vzShow(`<h2>${escapeHtml(tk('say.type.title'))}</h2>${msg ? `<p role="alert">${escapeHtml(msg)}</p>` : ''}<form><label class="vz-lab" for="vzType">${escapeHtml(tk('say.type.label'))}</label>
      <input id="vzType" type="text" maxlength="500" autocomplete="off" enterkeyhint="done" value="${escapeHtml(vz.heard)}" data-focus>
      <p class="vz-lab">${escapeHtml(tk('say.examples'))}</p>${ex}${again ? `<button type="button" class="vz-link" data-vz="listen">${escapeHtml(tk('say.again'))}</button>` : ''}
      ${vzButtons(tk('say.go'), 'read', 'submit').replace(' data-focus', '')}</form>`);
}

/* ---------- Understood? ---------- */
function vzRead(text) {
  if (!vz) return;
  vz.heard = String(text || '').trim();
  const items = vzParse(vz.heard, { page: vz.page, members: members.flatMap(m => [...new Set([m.name, memberShortName(m)])].map(name => ({ id: m.id, name }))), vehicles: vzCars() });
  if (items.length === 1 && items[0].kind === 'open') {   // only opens a page, there is nothing to confirm
    const v = items[0].view;
    if (v !== 'health' && !isViewAllowed(v)) return vzWrite(tk('say.notUnderstood', { text: vz.heard }), true);
    vzClose();
    if (v === 'health') { setView('family'); if (currentView === 'family') famSetTab('health'); } else setView(v);
    return;
  }
  const list = items.filter(i => i.kind !== 'open');
  if (!list.length) return vzWrite(vz.heard ? tk('say.notUnderstood', { text: vz.heard }) : tk('say.err.silence'), true);
  list.forEach(i => { if (i.kind === 'appointment' && !vzCan(i.kind)) Object.assign(i, { kind: 'event', title: [tk('say.kind.appointment'), i.who].join(' ').trim() }); });   // without the page Health
  const off = list.find(i => !vzCan(i.kind));
  if (off) return vzWrite(tk(off.kind === 'vehicle' && isViewAllowed('vehicles') ? 'say.noVehicle' : off.kind === 'expense' && isViewAllowed('finance') ? 'say.noFund' : 'say.notHere', { what: tk(VZ_KINDS[off.kind].label) }), true);
  vz.items = list.map(i => ({ kind: i.kind, fields: vzFields(i) }));
  vzConfirm();
}
// The lines of one entry: k key, l label, type, v value, opts for a choice, need = must not be empty
function vzFields(i) {
  const f = (k, l, type, v, more) => Object.assign({ k, l, type, v: v == null ? '' : String(v) }, more), num = n => (n == null ? '' : String(n).replace('.', ',')), name = v => f('title', 'say.f.title', 'text', v, { need: true });
  const who = v => f('who', 'say.f.who', 'choice', v, { opts: [['', tk('say.everyone')]].concat(members.map(m => [m.id, memberShortName(m)])) });
  const date = v => f('date', 'say.f.when', 'date', v, { need: true }), when = (more) => f('date', 'say.f.when', 'when', i.date, Object.assign({ time: i.time || '' }, more));
  switch (i.kind) {
    case 'task': return [name(i.title), when({ need: true, end: i.end || '' }), who(i.who)];
    case 'event': return [name(i.title), when({ need: true, end: i.end || '', allDay: true }), who(vz.page === 'calendar' ? calPerson : '')];
    case 'reminder': return [f('text', 'say.f.text', 'text', i.text, { need: true }), when({ none: tk('say.noAlert') })];
    case 'shopping': { const lists = allShoppingLists(); return [f('text', 'say.f.items', 'text', i.text, { need: true })].concat(lists.length > 1 ? [f('list', 'say.f.list', 'choice', activeShoppingListId(), { opts: lists.map(l => [l.id, l.name || '']) })] : []); }
    case 'pantry': return [f('name', 'say.f.item', 'text', i.name, { need: true }), f('qty', 'say.f.qty', 'num', num(i.qty), { need: true }), f('unit', 'say.f.unit', 'text', i.unit)];
    case 'glucose': { const d = new Date(); return [f('value', 'say.f.value', 'num', i.value, { need: true, unit: 'mg/dL' }), f('date', 'say.f.when', 'when', i.date, { need: true, time: i.time || vzPad(d.getHours()) + ':' + vzPad(d.getMinutes()) }), f('note', 'say.f.note', 'text', i.note)]; }
    case 'appointment': return [f('who', 'say.f.doctor', 'text', i.who, { need: true }), f('place', 'say.f.place', 'text', i.place), when({ need: true, allDay: true }), f('note', 'say.f.note', 'text', '')];
    // name, dose and hours in large letters: this is what has to be checked
    case 'med': return [f('name', 'say.f.med', 'text', i.name, { need: true, big: true }), f('dose', 'say.f.dose', 'text', i.dose, { big: true })].concat((i.times.length ? i.times : ['']).map((t, n) => f('t' + n, 'say.f.time', 'time', t, { need: true, big: true })),
      [f('days', 'say.f.days', 'choice', i.days, { opts: [...new Set(['1234567', '12345', '67', i.days])].map(d => [d, vzDays(d)]) })]);
    case 'maint': return [name(i.title), f('months', 'say.f.every', 'num', i.months, { need: true, unit: tk('say.months') }), date(i.date)];
    case 'habit': return [name(i.title), f('days', 'say.f.days', 'choice', i.days, { opts: [...new Set(['1234567', '12345', '67', i.days])].map(d => [d, vzDays(d)]) })];
    case 'win': return [f('text', 'say.f.text', 'text', i.text, { need: true }), date(i.date)];
    case 'diary': return [f('text', 'say.f.text', 'text', i.text, { need: true })];
    case 'book': return [name(i.title)];
    case 'alarm': return [f('time', 'say.f.time', 'time', i.time, { need: true }), i.days ? f('days', 'say.f.days', 'choice', i.days, { opts: [...new Set(['1234567', '12345', '67', i.days])].map(d => [d, vzDays(d)]) }) : date(i.date), f('title', 'say.f.title', 'text', i.title)];
    case 'recipe': return [name(i.title)];
    case 'expense': return [f('title', 'say.f.title', 'text', i.title), f('amount', i.income ? 'say.f.income' : 'say.f.amount', 'num', num(i.amount), { need: true, unit: curSym(), income: i.income }), date(i.date)];
    case 'vehicle': {
      const cars = vzCars(), out = [f('vehicle', 'say.f.vehicle', 'choice', i.vehicle || cars[0].id, { opts: cars.map(c => [c.id, c.name]) }), f('type', 'say.f.type', 'choice', i.type, { opts: ['refuel', 'km', 'service', 'repair'].map(t => [t, tk('say.type.' + t)]) })];
      if (i.desc) out.push(f('desc', 'say.f.text', 'text', i.desc));
      if (i.type === 'refuel') out.push(f('qty', 'say.f.litres', 'num', num(i.qty)));
      if (i.type !== 'km') out.push(f('amount', 'say.f.amount', 'num', num(i.amount), { unit: curSym() }));
      return out.concat([f('odo', 'say.f.odo', 'num', num(i.odo)), date(i.date)]);
    }
    default: { const r = typeof chatS !== 'undefined' && chatS && currentView === 'chat' && chatS.room ? chatRoomById(chatS.room) : null; vz.room = r ? r.id : 'familie'; return [f('text', 'say.f.text', 'text', i.text, { need: true }), f('to', 'say.f.to', 'fixed', r ? r.title : tk('say.family'))]; }
  }
}
// "135" -> Mon, Wed, Fri
function vzDays(days) {
  if (days === '1234567') return tk('say.everyDay');
  return [...days].map(n => new Date(2024, 0, Number(n)).toLocaleDateString(sysLocale(), { weekday: 'short' }).replace('.', '')).join(', ');   // 1 January 2024 was a Monday
}
function vzDay(iso) {
  const d = new Date(iso + 'T12:00:00'); if (isNaN(d)) return '';
  const n = Math.round((d - new Date(isoDate(new Date()) + 'T12:00:00')) / 864e5), short = d.toLocaleDateString(sysLocale(), { day: 'numeric', month: 'short' }).replace(' de ', ' ') + (d.getFullYear() !== new Date().getFullYear() && Math.abs(n) > 300 ? ' ' + d.getFullYear() : '');
  return (n === 0 ? tk('common.today') : n === 1 ? tk('say.tomorrow') : vzUp(d.toLocaleDateString(sysLocale(), { weekday: 'long' }).replace('-feira', ''))) + ', ' + short;
}
function vzText4(f) {   // how a value reads in the confirmation
  if (f.type === 'choice') return (f.opts.find(o => o[0] === f.v) || ['', '–'])[1];
  if (f.type === 'date') return vzDay(f.v);
  if (f.type === 'when') return f.v ? vzDay(f.v) + (f.time ? ', ' + f.time + (f.end ? '–' + f.end : '') : f.allDay ? ', ' + tk('say.allDay') : '') : f.none || '–';
  return f.v ? f.v + (f.unit ? ' ' + f.unit : '') : '–';
}
function vzInput(f, n, j) {
  const id = `vzf${n}-${j}`, at = `id="${id}" data-vzf="${n}-${j}"`, bad = f.bad ? ' aria-invalid="true"' : '';
  if (f.type === 'choice') return `<select ${at}>${f.opts.map(o => `<option value="${escapeHtml(o[0])}"${o[0] === f.v ? ' selected' : ''}>${escapeHtml(o[1])}</option>`).join('')}</select>`;
  if (f.type === 'date' || f.type === 'when') return `<span class="vz-dt"><input ${at}${bad} type="date" value="${escapeHtml(f.v)}">${f.type === 'when' ? `<input type="time" data-vzt="${n}-${j}" value="${escapeHtml(f.time)}" aria-label="${escapeHtml(tk('say.f.time'))}">` : ''}</span>`;
  return `<input ${at}${bad} type="${f.type === 'time' ? 'time' : 'text'}"${f.type === 'num' ? ' inputmode="decimal"' : ''} maxlength="${f.k === 'text' ? 500 : 120}" autocomplete="off" value="${escapeHtml(f.v)}">`;
}
function vzConfirm(msg) {
  const many = vz.items.length > 1, only = many ? null : vz.items[0], opens = only && only.kind === 'recipe', sends = only && only.kind === 'chat';
  const row = (f, n, j) => `<div class="vz-row${f.big ? ' vz-big' : ''}"><${f.edit ? `label for="vzf${n}-${j}"` : 'span'} class="vz-lab">${escapeHtml(tk(f.l))}</${f.edit ? 'label' : 'span'}>${f.edit ? vzInput(f, n, j) : `<b>${escapeHtml(vzText4(f))}</b>${f.type === 'fixed' ? '' : `<button type="button" data-vz="edit" data-at="${n}-${j}" aria-label="${escapeHtml(tk('say.change') + ': ' + tk(f.l))}">${escapeHtml(tk('say.change'))}</button>`}`}</div>`;
  vzShow(`<h2>${escapeHtml(many ? tk('say.confirm.many', { n: vz.items.length }) : tk('say.confirm.one'))}</h2><p${msg ? ' role="alert" class="vz-bad"' : ''}>${escapeHtml(msg || tk(opens ? 'say.confirm.recipe' : 'say.confirm.notYet'))}</p>
    <div class="vz-said"><span>“${escapeHtml(vz.heard)}”</span><button type="button" data-vz="listen"><span class="vz-ico" aria-hidden="true"></span>${escapeHtml(tk('say.again'))}</button></div>
    ${vz.items.map((it, n) => `<div class="vz-item"><div class="vz-kind">${escapeHtml(tk(VZ_KINDS[it.kind].label))}${many ? `<button type="button" data-vz="drop" data-at="${n}">${escapeHtml(tk('say.drop'))}</button>` : ''}</div>${it.fields.map((f, j) => row(f, n, j)).join('')}</div>`).join('')}
    ${vzButtons(tk(opens ? 'say.openForm' : sends ? 'chat.send' : 'say.confirm'), 'save')}`);
}
function vzTakeInputs() {
  document.querySelectorAll('#vzModal [data-vzf]').forEach(i => { const [n, j] = i.dataset.vzf.split('-').map(Number), f = vz.items[n].fields[j]; f.v = i.value.trim(); });
  document.querySelectorAll('#vzModal [data-vzt]').forEach(i => { const [n, j] = i.dataset.vzt.split('-').map(Number), f = vz.items[n].fields[j]; if (f.time !== i.value) { f.time = i.value; f.end = ''; } });
}

/* ---------- Saving ---------- */
function vzSet(id, value) { const e = document.getElementById(id); if (!e) return; if (e.type === 'checkbox') e.checked = !!value; else e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }
function vzLater(date, time) { const d = new Date(date + 'T' + time); d.setHours(d.getHours() + 1); return { date: isoDate(d), time: vzPad(d.getHours()) + ':' + vzPad(d.getMinutes()) }; }
// Fills and saves the form of the page; returns the id of its window ('' = nothing left open)
const VZ_SAVE = {
  task(v) {
    openTaskModal(); vzSet('taskTitleInput', v.title); vzSet('taskDueDate', v.date);
    if (v.time) { const e = vzLater(v.date, v.time); vzSet('taskTimeWindowCheckbox', true); vzSet('taskFromTime', v.time); vzSet('taskToTime', v.end || (e.date === v.date ? e.time : '23:59')); }
    if (v.who) { pendingTaskAssignees = [v.who]; renderTaskAssigneeOptions(); }
    document.getElementById('saveTask').click(); return 'taskModal';
  },
  event(v) {
    const e = v.time ? vzLater(v.date, v.time) : { date: v.date, time: '' };
    openAddEventModal(); pendingEventAssignees = v.who ? [v.who] : []; renderEventAssigneeChips(); vzSet('eventTitleInput', v.title); vzSet('eventAllDay', !v.time); vzSet('eventStartDate', v.date);
    if (v.time) { vzSet('eventStartTime', v.time); vzSet('eventEndTime', v.end || e.time); }
    vzSet('eventEndDate', v.end && v.end > v.time ? v.date : e.date);
    document.getElementById('saveAddEvent').click(); return 'addEventModal';
  },
  shopping(v) { openShopPaste(v.text); if (v.list) vzSet('shopPasteListSelect', v.list); confirmShopPaste(); return 'shopPasteModal'; },
  reminder(v) {
    openPinboardEditor(null, 'note', v.text);
    if (v.date) { vzSet('pwRemindToggle', true); vzSet('pwRemindInput', v.date + 'T' + (v.time || '09:00')); }
    savePinboardFromEditor(); return 'pinboardEditModal';
  },
  pantry(v) {
    const have = pantryItems.find(x => pantryNameKey(x.name) === pantryNameKey(v.name)), n = pantryNum(v.qty) || 0;
    if (have && (!v.unit || (have.unit || '') === v.unit)) { pantryItems = pantryItems.map(x => (x.id === have.id ? { ...x, qty: (pantryNum(x.qty) || 0) + n, updatedAt: Date.now() } : x)); pantryCommit(); return ''; }
    openPantryItemModal(); vzSet('pantryNameInput', v.name); vzSet('pantryQtyInput', v.qty); vzSet('pantryUnitInput', v.unit); savePantryItemFromModal(); return 'pantryItemModal';
  },
  async glucose(v) {
    setView('family'); famSetTab('health'); hgOpenForm(null); const form = hgForm;
    vzSet('hgValue', v.value); vzSet('hgDate', v.date); vzSet('hgTime', v.time); vzSet('hgNote', v.note); await hgSave(form); return hgForm === form ? 'hgValue' : '';
  },
  async appointment(v) { await ghVoice('appointment', v); return ''; },
  async med(v) { await ghVoice('med', Object.assign(v, { times: [...new Set(Object.keys(v).filter(k => /^t\d$/.test(k)).map(k => v[k]))].sort() })); return ''; },
  maint(v) {
    hsOpenMaintModal(null); const s = document.getElementById('hswMonths'), m = String(Math.max(1, Math.round(parseFloat(v.months)) || 12));
    if (![...s.options].some(o => o.value === m)) s.add(new Option(m + ' ' + tk('say.months'), m));
    vzSet('hswTitle', v.title); vzSet('hswMonths', m); vzSet('hswNext', v.date); hsSaveMaint(); return 'fzModal';
  },
  async habit(v) { return await hbVoice(v) ? '' : 'fzModal2'; },
  // the add-ons save on the server themselves and throw with their own message
  async win(v) { await winsVoice(v); return ''; },
  // an entry that is already being written only gets the words and stays open; otherwise it is saved by the page (which asks the first time)
  async diary(v) {
    setView('diary'); const fresh = !dyEdit && dyEmpty(dyNew);
    dyForm().text = dyInsert(dyForm().text, v.text, ''); dyStage = 'form'; dyMsg = ''; dyKeepDraft(); dyDraw();
    if (fresh) await dySave(); return '';
  },
  async book(v) { await libVoice(v); return ''; },
  async alarm(v) { await alarmVoice(v); return ''; },
  recipe(v) { setView('recipes'); openRecipeModal(null); setRecipeInputMode('structured'); vzSet('rTitle', v.title); return ''; },
  expense(v, fields) {
    const income = fields.some(f => f.income) && !/^-/.test(v.amount);
    openExpenseModal({ preset: { title: v.title, amountText: (income ? '-' : '') + v.amount } }); vzSet('expenseDateInput', v.date); saveExpenseFromModal(); return 'expenseModal';
  },
  vehicle(v) {
    const car = fzVehicle(v.vehicle), type = v.type === 'refuel' && !fzCanFuel(car) ? 'charge' : v.type;
    fzOpenLogModal({ vehicleId: v.vehicle, type }); vzSet('fzlDate', v.date); if (v.odo) vzSet('fzlOdo', v.odo); if (v.desc) vzSet('fzlDesc', v.desc); if (v.qty) vzSet('fzlQty', v.qty); if (v.amount) vzSet('fzlAmount', v.amount);
    fzSaveLog(); return 'fzModal';
  },
  async chat(v) {
    const room = vz.room || 'familie', ready = () => chatS && chatS.phase === 'ready' && chatS.room === room && document.getElementById('chatInput');
    await chatOpenRoom(room);
    for (let i = 0; i < 80 && !ready(); i++) await new Promise(r => setTimeout(r, 100));
    if (!ready()) throw new Error(tk('say.err.chat'));
    const input = document.getElementById('chatInput'), draft = input.value;
    input.value = v.text; chatSend();   // the message shows its own state: on its way, sent, failed with "repeat"
    if (input.value === v.text) throw new Error(tk('say.err.chat'));   // not taken: the text is still in the line
    if (draft && draft !== v.text) { input.value = draft; chatGrow(input); }
    return '';
  },
};
function vzFormOpen(id) { const e = id && document.getElementById(id); return !!e && !e.classList.contains('hidden') && e.getClientRects().length > 0; }
async function vzSave() {
  const me = vz;
  if (!me || me.run) return;
  vzTakeInputs();
  let bad = false;
  me.items.forEach(it => it.fields.forEach(f => { f.bad = (f.need && !f.v) || (f.type === 'num' && !!f.v && !/^-?[\d. ]*\d(?:,\d+)?$|^\d+\.\d+$/.test(f.v)); if (f.bad) { f.edit = true; bad = true; } }));
  if (bad) { vzConfirm(tk('say.err.missing')); const e = document.querySelector('#vzModal [aria-invalid]'); if (e) e.focus(); return; }
  me.run = true;
  document.querySelector('#vzModal .vz-main').disabled = true;
  const total = me.items.length, only = me.items[0].kind; let view = '';
  while (me.items.length) {
    const it = me.items[0], v = {};
    it.fields.forEach(f => { v[f.k] = f.v; if (f.type === 'when') { v.time = f.v ? f.time : ''; v.end = f.end || ''; } });
    let form = '';
    try { form = await VZ_SAVE[it.kind](v, it.fields); } catch (e) { me.run = false; if (vz === me) vzConfirm(e.message || tk('common.actionFailed')); return; }
    me.items.shift(); view = VZ_KINDS[it.kind].view;
    if (it.kind === 'recipe' && me.items.length) form = 'recipeModal';
    // a form that saves on the server closes a moment later (tasks: the button is off meanwhile)
    const saving = () => form === 'taskModal' && document.getElementById('saveTask').disabled, until = Date.now() + (form === 'addEventModal' ? 4000 : 1200);
    while (vzFormOpen(form) && (Date.now() < until || (saving() && Date.now() < until + 20000))) await new Promise(r => setTimeout(r, 100));
    if (vzFormOpen(form)) {   // the form has a question or an objection: it is shown, the rest comes back afterwards
      vzBox().classList.add('hidden');
      while (vzFormOpen(form)) await new Promise(r => setTimeout(r, 300));
      if (vz !== me) return;
      me.run = false;
      if (me.items.length) vzConfirm(); else vzClose();
      return;
    }
  }
  if (vz === me) vzClose();
  if ((only === 'recipe' || only === 'diary') && total === 1) return;
  if (total === 1 && view !== currentView) setView(view);   // show where it went
  if (total > 1 || only !== 'chat') finShowToast(tk(total > 1 ? 'say.savedMany' : 'say.saved', { n: total }));
}

/* ---------- Taps ---------- */
function vzClick(e) {
  const b = e.target.closest('[data-vz]');
  if (!b || !vz) return;
  switch (b.dataset.vz) {
    case 'close': if (!vz.run) vzClose(); break;
    case 'start': try { localStorage.setItem(VZ_INFO_KEY, '1'); } catch (err) { /* asked again next time */ } vzListen(); break;
    case 'listen': if (window.SpeechRecognition || window.webkitSpeechRecognition) vzListen(); else vzWrite(tk('say.unsupported')); break;
    case 'done': vzDone(); break;
    case 'write': vzWrite(''); break;
    case 'example': { const i = document.getElementById('vzType'); i.value = b.textContent.replace(/[“”]/g, ''); i.focus(); break; }
    case 'edit': { vzTakeInputs(); const [n, j] = b.dataset.at.split('-').map(Number); vz.items[n].fields[j].edit = true; vzConfirm(); const i = document.getElementById(`vzf${n}-${j}`); if (i) i.focus(); break; }
    case 'drop': vzTakeInputs(); vz.items.splice(Number(b.dataset.at), 1); vzConfirm(); break;
    case 'save': vzSave(); break;
  }
}
document.getElementById('vzBtn').addEventListener('click', () => vzOpen());
document.addEventListener('visibilitychange', () => { if (document.hidden && vz && vz.rec) vzClose(); });   // never listens in the background

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('speech');
