/* pinn. add-on "alarm" (js/alarm.js) – alarm clock.
   Classic script, loaded by pinn. after its texts (i18n/alarm.<language>.js), shares the global scope with pinn.
   - page "alarm": list with switches, editor (time, weekdays or a day, name, sound)
   - rings while the app is open (sound from Web Audio, full-screen card with "Stop" and "Snooze"); the Windows app comes to the front
     (message "alarm" to Compartir.cs). With the app closed the server sends a notification (pb_hooks/pinn-alarms.js).
   - Android: "Put into the phone's clock" hands the alarm to the clock of the phone through the Compartir app (SetAlarmActivity) – that one
     rings without the server and without internet. The clock only knows weekdays or the next 24 hours.
   Data: /api/pinn/alarm/…, private to the profile. */

const ALARM_SOUNDS = {
  soft: { notes: [523, 659, 784], len: 0.5, gap: 1.2, type: 'sine' },
  bell: { notes: [880, 1175, 880, 1175], len: 0.22, gap: 0.7, type: 'triangle' },
  loud: { notes: [988, 0, 988, 0, 988], len: 0.12, gap: 0.4, type: 'square' },
};
const ALARM_SNOOZE_MIN = 10;
const ALARM_LATE_MS = 5 * 60000;     // an alarm missed by more is not made up for
const ALARM_RING_MS = 5 * 60000;     // rings at most this long
const alarmApi = window.pinnAddon.api('alarm');
let alarmList = null;
let alarmFailed = false;
let alarmRinging = null;             // { id, stop }
let alarmCtx = null;
const alarmRung = {};                // "<id> <ms>" already rung on this device

/* ---------- When? ---------- */
// The last moment (ms) at or before "now" at which the alarm should have rung, 0 = none today
function alarmLastDue(a, now) {
  if (a.snooze) return a.snooze <= now ? a.snooze : 0;
  if (!a.on) return 0;
  const d = new Date(now), iso = isoDate(d);
  if (a.days.length ? !a.days.includes(d.getDay() || 7) : a.date !== iso) return 0;
  const t = new Date(iso + 'T' + a.time + ':00').getTime();
  return t <= now ? t : 0;
}
// The next ringing (ms), 0 = none
function alarmNext(a, now) {
  if (a.snooze > now) return a.snooze;
  if (!a.on) return 0;
  if (!a.days.length) { const t = new Date(a.date + 'T' + a.time + ':00').getTime(); return t > now ? t : 0; }
  for (let i = 0; i <= 7; i++) {
    const d = new Date(now); d.setDate(d.getDate() + i);
    const t = new Date(isoDate(d) + 'T' + a.time + ':00').getTime();
    if (t > now && a.days.includes(d.getDay() || 7)) return t;
  }
  return 0;
}
function alarmTick() {
  if (!alarmList || alarmRinging) return;
  const now = Date.now();
  const a = alarmList.find(x => { const t = alarmLastDue(x, now); return t && now - t < ALARM_LATE_MS && !alarmRung[x.id + ' ' + t]; });
  if (!a) return;
  alarmRung[a.id + ' ' + alarmLastDue(a, now)] = 1;
  alarmRing(a);
}

// Not setInterval: js/idlemode.js pauses intervals while the window is hidden or minimised, an alarm has to ring then as well.
// Alarms fall on full minutes, so the clock looks right after each one (and every 10 s for snooze).
function alarmClockRun() {
  try { alarmTick(); } finally { setTimeout(alarmClockRun, Math.min(10000, 60000 - Date.now() % 60000 + 50)); }
}

/* ---------- Ringing ---------- */
function alarmAudio() {
  try {
    alarmCtx = alarmCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (alarmCtx.state === 'suspended') alarmCtx.resume().catch(() => { /* needs a tap first */ });
  } catch (e) { alarmCtx = null; }
  return alarmCtx;
}
function alarmPlay(id) {   // one round of the sound, returns its length in seconds
  const s = ALARM_SOUNDS[id] || ALARM_SOUNDS.soft, ctx = alarmAudio();
  if (ctx && ctx.state === 'running') s.notes.forEach((f, i) => {
    if (!f) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * s.len;
    o.type = s.type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(s.type === 'square' ? 0.25 : 0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + s.len);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + s.len + 0.02);
  });
  return s.notes.length * s.len + s.gap;
}
function alarmRing(a) {
  const box = document.createElement('div');
  box.className = 'alarm-ring';
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'alarmRingTitle');
  box.innerHTML = `<div class="alarm-ring-card"><div class="alarm-ring-ico" aria-hidden="true">⏰</div><div class="alarm-ring-time">${escapeHtml(a.time)}</div><p id="alarmRingTitle">${escapeHtml(a.label || tk('alarm.title'))}</p>
    <button type="button" class="alarm-stop">${escapeHtml(tk('alarm.stop'))}</button><button type="button" class="alarm-snooze">${escapeHtml(tk('alarm.snooze', { n: ALARM_SNOOZE_MIN }))}</button></div>`;
  document.body.appendChild(box);
  const before = document.activeElement, [stop, snooze] = box.querySelectorAll('button');
  let timer = 0;
  const round = () => { const s = alarmPlay(a.sound); if (navigator.vibrate) navigator.vibrate([400, 200, 400]); timer = setTimeout(round, s * 1000); };
  const end = () => { clearTimeout(timer); clearTimeout(limit); if (navigator.vibrate) navigator.vibrate(0); box.remove(); alarmRinging = null; if (before && before.focus) before.focus(); };
  const limit = setTimeout(end, ALARM_RING_MS);
  const answer = async (minutes) => {
    // at once on this device, the server hears of it right after
    a.snooze = minutes ? Date.now() + minutes * 60000 : 0;
    if (!minutes && !a.days.length) a.on = false;
    end();
    alarmDraw();
    try { const r = (await alarmApi.server.post('/answer', { id: a.id, minutes })).alarm; if (minutes) r.snooze = a.snooze; alarmList = alarmList.map(x => (x.id === r.id ? r : x)); alarmDraw(); }
    catch (e) { /* offline: this device knows it, the server forgets the alarm by itself */ }
  };
  stop.addEventListener('click', () => answer(0));
  snooze.addEventListener('click', () => answer(ALARM_SNOOZE_MIN));
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();   // no shortcut of the app while it rings
    if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === stop ? snooze : stop).focus(); }
    if (e.key === 'Escape') answer(0);
  });
  alarmRinging = { id: a.id, stop: end };
  round();
  stop.focus();
  try { if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage('alarm'); } catch (e) { /* not the Windows app */ }
}

/* ---------- Data ---------- */
async function alarmLoad() {
  try { alarmList = (await alarmApi.server.get('/list')).alarms || []; alarmFailed = false; }
  catch (e) { alarmFailed = true; }
  alarmDraw();
  alarmTick();
}
async function alarmStore(a) {
  const saved = (await alarmApi.server.post('/save', a)).alarm;
  const i = (alarmList || []).findIndex(x => x.id === saved.id);
  if (i >= 0) alarmList[i] = saved; else alarmList = (alarmList || []).concat(saved);
  alarmDraw();
  alarmTick();
  return saved;
}
// Called by the voice of pinn. (js/speech.js) after the person has confirmed
async function alarmVoice(v) {
  const days = [...(v.days || '')].map(Number);
  if (!days.length && new Date(v.date + 'T' + v.time + ':00').getTime() <= Date.now()) throw new Error(tk('alarm.err.past'));
  alarmAudio();   // the tap on "Confirm" allows the sound later on
  try { await alarmStore({ id: '', time: v.time, days, date: days.length ? '' : v.date, label: v.title.slice(0, 80), sound: 'soft', on: true }); } catch (e) { throw new Error(tk('alarm.err.save')); }
}
function alarmDraw() {
  const root = document.querySelector('#alarmSection .alarm-root');
  if (root && currentView === 'alarm') alarmRender(root);
}
function alarmNextDate(time) {   // the next day this time comes: today or tomorrow
  const d = new Date();
  if (new Date(isoDate(d) + 'T' + time + ':00') <= d) d.setDate(d.getDate() + 1);
  return isoDate(d);
}

/* ---------- The clock of the phone (Android app of Compartir) ---------- */
function alarmIsAndroidApp() { return isAndroidDevice() && isStandaloneApp(); }
function alarmClockFits(a) { return a.days.length > 0 || alarmNext(Object.assign({}, a, { on: true, snooze: 0 }), Date.now()) - Date.now() < 86400000 - 60000; }
function alarmToClock(a) {
  if (!alarmClockFits(a)) { finShowToast(tk('alarm.clockOnly24'), true); return; }
  const back = location.origin + '/?alarm=noclock';
  location.href = 'intent://set?h=' + Number(a.time.slice(0, 2)) + '&m=' + Number(a.time.slice(3)) + '&days=' + a.days.join(',') + '&label=' + encodeURIComponent(a.label || 'Compartir')
    + '#Intent;scheme=compartir-alarm;package=com.compartir.familia;S.browser_fallback_url=' + encodeURIComponent(back) + ';end';
}

/* ---------- Page ---------- */
function alarmDayName(n, style) { return new Date(2024, 0, n).toLocaleDateString(sysLocale(), { weekday: style }).replace('.', ''); }   // 1 January 2024 was a Monday
function alarmWhen(a) {
  if (a.days.length === 7) return tk('alarm.everyDay');
  if (a.days.length) return a.days.map(d => alarmDayName(d, 'short')).join(', ');
  return new Date(a.date + 'T00:00:00').toLocaleDateString(sysLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
}
function alarmRender(root) {
  const list = (alarmList || []).slice().sort((a, b) => a.time.localeCompare(b.time)), now = Date.now();
  const next = list.map(a => alarmNext(a, now)).filter(Boolean).sort((x, y) => x - y)[0];
  root.innerHTML = `<div class="px-4 sm:px-6 pt-4 pb-3 border-b border-ink/10 flex items-center justify-between gap-2"><h2 class="font-head text-lg">${escapeHtml(tk('alarm.title'))}</h2><button type="button" class="px-3 py-1.5 rounded-lg bg-pine text-white text-xs font-medium hover:bg-pine/90 transition whitespace-nowrap" data-alarm-new>+ ${escapeHtml(tk('alarm.new'))}</button></div><div class="alarm-page">
    <p class="alarm-hint">${next ? '⏰ ' + escapeHtml(tk('alarm.next', { when: new Date(next).toLocaleString(sysLocale(), { weekday: 'long', hour: '2-digit', minute: '2-digit' }) })) : ''}</p>
    ${!alarmList ? `<p class="alarm-hint">${escapeHtml(tk(alarmFailed ? 'alarm.err.load' : 'alarm.loading'))}</p>` : list.length ? '' : `<div class="alarm-empty"><span aria-hidden="true">⏰</span><b>${escapeHtml(tk('alarm.empty'))}</b><p>${escapeHtml(tk('alarm.emptyHint'))}</p><button type="button" class="px-4 py-2 rounded-lg bg-pine text-white text-sm font-medium" data-alarm-new>${escapeHtml(tk('alarm.new'))}</button></div>`}
    <ul class="alarm-list">${list.map(a => `<li class="alarm-row${a.on || a.snooze ? '' : ' is-off'}"><button type="button" class="alarm-main" data-alarm-edit="${a.id}"><b>${escapeHtml(a.time)}</b><span>${escapeHtml(a.label || tk('alarm.title'))}<small>${escapeHtml(a.snooze > now ? tk('alarm.snoozed', { time: new Date(a.snooze).toLocaleTimeString(sysLocale(), { hour: '2-digit', minute: '2-digit' }) }) : alarmWhen(a))}</small></span></button>
      ${alarmIsAndroidApp() ? `<button type="button" class="alarm-clock" data-alarm-clock="${a.id}">${escapeHtml(tk('alarm.toClock'))}</button>` : ''}
      <input type="checkbox" role="switch" class="alarm-switch" data-alarm-on="${a.id}"${a.on ? ' checked' : ''} aria-label="${escapeHtml(a.time + ' ' + (a.label || tk('alarm.title')))}" /></li>`).join('')}</ul>
    <p class="alarm-hint">${escapeHtml(tk(alarmIsAndroidApp() ? 'alarm.noteAndroid' : 'alarm.note'))}</p></div>`;
}
function alarmEditor(a) {
  const now = new Date(Date.now() + 3600000);
  const v = a || { time: pad2(now.getHours()) + ':00', days: [], date: '', label: '', sound: 'soft' };
  const days = new Set(v.days);
  fzOpenModal2(`<h3 class="font-head text-lg mb-4 pr-6">${escapeHtml(tk(a ? 'alarm.edit' : 'alarm.new'))}</h3><form id="alarmForm" novalidate>
    ${fzIn('alarmTime', tk('alarm.time'), v.time, { type: 'time' })}
    <div class="fz-field"><span class="fz-lbl" id="alarmDaysLbl">${escapeHtml(tk('alarm.repeat'))}</span><div class="alarm-days" role="group" aria-labelledby="alarmDaysLbl">${[1, 2, 3, 4, 5, 6, 7].map(d => `<button type="button" data-alarm-day="${d}" aria-pressed="${days.has(d)}" aria-label="${escapeHtml(alarmDayName(d, 'long'))}">${escapeHtml(alarmDayName(d, 'short').slice(0, 3))}</button>`).join('')}</div></div>
    ${fzIn('alarmDate', tk('alarm.date'), v.date || alarmNextDate(v.time), { type: 'date', wrapId: 'alarmDateWrap' })}
    ${fzIn('alarmLabel', tk('alarm.label') + ' (' + tk('common.optional') + ')', v.label, { max: 80 })}
    <div class="alarm-soundrow">${fzSel('alarmSound', tk('alarm.sound'), Object.keys(ALARM_SOUNDS).map(s => [s, tk(`alarm.sound.${s}`)]), v.sound)}<button type="button" id="alarmTry" class="alarm-clock">▶ ${escapeHtml(tk('alarm.try'))}</button></div>
    <p id="alarmError" class="hidden text-xs text-red-500 mb-2" role="alert"></p>
    <div class="flex items-center gap-2 mt-4">${a ? `<button type="button" id="alarmDel" class="px-3 py-2 rounded-lg border border-red-300 text-sm text-red-500">${escapeHtml(tk('common.delete'))}</button>` : ''}<span class="flex-1"></span><button type="submit" id="alarmSave" class="px-4 py-2 rounded-lg bg-pine text-white text-sm font-medium">${escapeHtml(tk('common.save'))}</button></div></form>`, (body) => {
    const wrap = body.querySelector('#alarmDateWrap'), date = body.querySelector('#alarmDate'), time = body.querySelector('#alarmTime');
    let picked = !!(a && a.date);   // the day was chosen by hand: a new time does not move it
    const sync = () => wrap.classList.toggle('hidden', days.size > 0);
    sync();
    date.addEventListener('change', () => { picked = true; });
    time.addEventListener('change', () => { if (!picked && time.value) date.value = alarmNextDate(time.value); });
    body.querySelector('.alarm-days').addEventListener('click', (e) => {
      const b = e.target.closest('[data-alarm-day]');
      if (!b) return;
      const d = Number(b.dataset.alarmDay);
      if (days.has(d)) days.delete(d); else days.add(d);
      b.setAttribute('aria-pressed', String(days.has(d)));
      sync();
    });
    body.querySelector('#alarmTry').addEventListener('click', async () => { const c = alarmAudio(); if (c && c.state !== 'running') await c.resume(); alarmPlay(fzVal('alarmSound')); });
    body.querySelector('#alarmForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const o = { id: a ? a.id : '', time: time.value, days: [...days].sort(), date: days.size ? '' : date.value, label: fzVal('alarmLabel'), sound: fzVal('alarmSound'), on: true };
      if (!o.time || (!o.days.length && !o.date)) { fzShowErr('alarmError', tk('alarm.err.when')); return; }
      if (!o.days.length && new Date(o.date + 'T' + o.time + ':00').getTime() <= Date.now()) { fzShowErr('alarmError', tk('alarm.err.past')); return; }
      const btn = body.querySelector('#alarmSave');
      btn.disabled = true;
      alarmAudio();   // this tap allows the sound later on
      try { await alarmStore(o); fzCloseModal2(); finShowToast(tk('alarm.saved')); } catch (err) { fzShowErr('alarmError', tk('alarm.err.save')); }
      btn.disabled = false;
    });
    const del = body.querySelector('#alarmDel');
    if (del) del.addEventListener('click', async () => {
      if (!await alarmApi.ui.confirm({ title: tk('alarm.deleteTitle'), text: a.time + ' ' + a.label, ok: tk('common.delete'), danger: true })) return;
      try { await alarmApi.server.post('/delete', { id: a.id }); } catch (err) { finShowToast(tk('alarm.err.save'), true); return; }
      alarmList = alarmList.filter(x => x.id !== a.id);
      fzCloseModal2();
      alarmDraw();
    });
  });
}
function alarmWire(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('alarmNew' in b.dataset) alarmEditor(null);
    else if (b.dataset.alarmEdit) alarmEditor(alarmList.find(a => a.id === b.dataset.alarmEdit));
    else if (b.dataset.alarmClock) alarmToClock(alarmList.find(a => a.id === b.dataset.alarmClock));
  });
  root.addEventListener('change', async (e) => {
    const id = e.target.dataset && e.target.dataset.alarmOn;
    if (!id) return;
    const a = alarmList.find(x => x.id === id), on = e.target.checked, o = Object.assign({}, a, { on });
    // a single alarm whose day is over rings at the next possible time
    if (on && !a.days.length && new Date(a.date + 'T' + a.time + ':00').getTime() <= Date.now()) o.date = alarmNextDate(a.time);
    try { await alarmStore(o); } catch (err) { finShowToast(tk('alarm.err.save'), true); alarmDraw(); }
    const sw = root.querySelector(`[data-alarm-on="${id}"]`);
    if (sw) sw.focus();
  });
}

(function alarmRegister() {
  if (!window.pinnAddon || typeof window.pinnAddon.register !== 'function') return;
  window.pinnAddon.register({
    id: 'alarm',
    view: {
      label: () => tk('alarm.title'),
      show: (sec) => {
        let root = sec.querySelector('.alarm-root');
        if (!root) { root = document.createElement('div'); root.className = 'alarm-root'; sec.appendChild(root); alarmWire(root); }
        alarmRender(root);
        alarmLoad();
      },
    },
    ready: () => {
      if (isCurrentUserGuest()) return;
      alarmLoad();
      alarmClockRun();
      setInterval(() => { if (!document.hidden) alarmLoad(); }, 5 * 60000);   // changes made on another device
      document.addEventListener('visibilitychange', () => { if (!document.hidden) alarmLoad(); });
      document.addEventListener('pointerdown', alarmAudio, { once: true });    // browsers allow sound only after a tap
    },
    // ?alarm=<id> from the notification, ?alarm=noclock = the installed Android app is older than the button
    link: (p) => {
      const id = p.get('alarm');
      if (!id) return false;
      if (isViewAllowed('alarm')) setView('alarm');
      if (id === 'noclock') finShowToast(tk('alarm.updateApp'), true);
      return true;
    },
    shortcuts: [{ id: 'alarm', group: 'everyday', c: ['#F2A65A', '#C96A1B'], view: 'alarm', guests: false,
      g: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 1.5"/><path d="M4 5l3-2M20 5l-3-2"/>', label: () => tk('alarm.new'), run: () => alarmEditor(null) }],
    help: { icon: '⏰', title: () => tk('alarm.title'), quick: () => tk('alarm.help.quick'), detail: () => tk('alarm.help.detail') },
    exportLabels: { alarms: () => tk('alarm.title') },
  });
})();

// Marks this file as loaded
(window.PINN_PARTS = window.PINN_PARTS || []).push('alarm');
