/* pinn. – Mental health and the emotional diary of the family (js/diary.js, since 2.6.0; look css/diary.css, server pb_hooks/pinn-diary.js)
   - page "mental": two cards, Little Wins (add-on "wins", untouched) and the diary
   - page "diary": stages form -> listen -> review (dictation) and history (calendar, charts, entries)
   Shared with the family of the active space, and only by the button "Save entry"; the first time the person has to agree.
   Drafts stay on this device, one per profile and family. Everybody of the family reads, only the author changes or deletes.
   Dictation: speech recognition of the browser in Portuguese (Portugal), started by a tap; no recording is kept and no spoken word saves.
   No scores for emotions, no reading of the texts, no advice. Classic script; shares the global scope with the other files. */
const DY_EMO = { happy: '😀', calm: '😌', sad: '😢', angry: '😠', tired: '😴', anxious: '😟', excited: '🤩', surprised: '😮' };
const DY_PHOTOS = 6;
const DY_SILENCE = 4;          // runs without a word before the microphone goes off
let dyKey = '';                // "<profile>.<family>" everything below belongs to
let dyStage = 'form';          // form | listen | review | history
let dyNew = null, dyEdit = null;   // what is being written: a new entry / a change of a stored one
let dySaving = false, dyMsg = '';
let dyEntries = null, dySpace = '', dyFailed = false;
let dyVoice = null;            // running dictation
let dyH = { mode: 'month', off: 0, who: null, day: '', open: 20 };   // history: period, person, chosen day

function dyWhoAmI() { const u = currentUser(); return u && u.family ? u.id + '.' + u.family : ''; }
function dyForm() { return dyEdit || dyNew; }
function dyBlank() { return { id: '', client: picNewId(), emotion: '', mood: 0, text: '', keep: [], files: [] }; }
function dyEmpty(f) { return !f.text.trim() && !f.emotion && !f.mood && !f.files.length && !f.keep.length; }
function dyRoot() { return document.getElementById('mentalView'); }
function dyEmoName(id) { return tk('diary.emo.' + id); }
function dyDate(iso, opts) { return new Date(iso + 'T12:00:00').toLocaleDateString(sysLocale(), opts || { day: 'numeric', month: 'long', year: 'numeric' }); }
function dyPhotoUrl(id, name) { return `/api/pinn/diary/photo?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`; }
function dyPerson(e) { const m = e.member && memberById(e.member); return e.mine ? tk('member.me') : m ? memberLabel(m) : e.name; }
function dySpaceName() { return dySpace || document.getElementById('lastNameDisplay').textContent.trim() || tk('app.family'); }

/* ---------- Drafts: only on this device, for this profile in this family ---------- */
// shortcut: text, emotion and mood survive a restart, photos that are not saved yet only live until the page is left for good
function dyKeepDraft() {
  if (!dyKey || dyKey !== dyWhoAmI()) return;
  const slim = f => (f && !dyEmpty({ ...f, files: [] }) ? { ...f, files: [] } : null), d = { new: slim(dyNew), edit: slim(dyEdit) };
  try { if (d.new || d.edit) localStorage.setItem('pinn.diary.' + dyKey, JSON.stringify(d)); else localStorage.removeItem('pinn.diary.' + dyKey); } catch (e) { /* storage full or blocked: the text stays on the page */ }
}
// Another profile or family: nothing of the one before may stay on the screen
function dyOwn() {
  const now = dyWhoAmI();
  if (now === dyKey && dyNew) return;
  dyVoiceEnd(); picForget();
  let d = null; try { d = JSON.parse(localStorage.getItem('pinn.diary.' + now) || 'null'); } catch (e) { d = null; }
  dyKey = now; dyStage = 'form'; dyMsg = ''; dySaving = false; dyEntries = null; dySpace = ''; dyFailed = false;
  dyH = { mode: 'month', off: 0, who: null, day: '', open: 20 };
  dyNew = { ...dyBlank(), ...((d && d.new) || {}), files: [] };
  dyEdit = d && d.edit ? { ...dyBlank(), ...d.edit, files: [] } : null;
}

/* ---------- Pages (called by setView, js/views.js) ---------- */
function dyOnView(view) {
  const mine = view === 'mental' || view === 'diary', root = dyRoot();
  if (!mine) { if (!root.classList.contains('hidden')) { dyLeave(); root.classList.add('hidden'); root.innerHTML = ''; } return false; }
  root.classList.remove('hidden');
  dyOwn();
  if (view === 'mental') { dyLeave(); dyMental(); } else { dyDraw(); dyLoad(); }
  root.scrollTop = 0;
  return true;
}
function dyLeave() { dyVoiceStop(true); dyKeepDraft(); }
function dyMental() {
  const card = (go, cls, art, name, text) => `<button type="button" class="dy-card ${cls}" data-dy-go="${go}"><span class="dy-art" aria-hidden="true">${art}</span><span class="dy-card-t"><b>${escapeHtml(tk(name))}</b><span>${escapeHtml(tk(text))}</span></span><span class="dy-go" aria-hidden="true">›</span></button>`;
  dyRoot().innerHTML = `<div class="dy-page"><nav class="dy-crumb" aria-label="${escapeHtml(tk('mental.path'))}"><button type="button" data-dy-go="overview">${escapeHtml(tk('mental.library'))}</button><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(tk('nav.mental'))}</span></nav>
    ${card('wins', 'is-wins', '🏆', 'mental.wins', 'mental.winsText')}${card('diary', 'is-diary', '📔<i>✏️</i>', 'diary.title', 'diary.cardText')}</div>`;
}

/* ---------- The entry ---------- */
const DY_I = {   // line icons
  cam: '<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8z"/><circle cx="12" cy="13" r="3.4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', pen: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', fam: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.4"/><path d="M2.5 19c0-3.2 2.4-5.5 5.5-5.5s5.5 2.3 5.5 5.5M15.5 14c3.3-.4 6 1.6 6 4.6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};
function dyIco(n) { return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DY_I[n]}</svg>`; }
function dyHead() {
  const hist = dyStage === 'history';
  return `<div class="dy-head"><button type="button" class="dy-back" data-dy="back" aria-label="${escapeHtml(tk('diary.back'))}">${dyIco('back')}</button>
      <span class="dy-date">${dyIco('cal')}${escapeHtml(dyDate(dyEdit && !hist ? dyEdit.day : isoDate(new Date())))}</span>
      ${hist ? `<button type="button" class="dy-link" data-dy="write">${escapeHtml(tk('diary.write'))}</button>` : `<button type="button" class="dy-link" data-dy="history">${escapeHtml(tk('diary.history'))}</button>`}</div>
    <p class="dy-shared">${dyIco('fam')}<span>${escapeHtml(tk('diary.shared'))} · <b>${escapeHtml(dySpaceName())}</b></span></p>`;
}
function dyTag(f) {
  const t = [f.emotion ? DY_EMO[f.emotion] + ' ' + dyEmoName(f.emotion) : '', f.mood ? f.mood + '/10' : ''].filter(Boolean).join(' · ');
  return t ? `<p class="dy-tag">${escapeHtml(t)}</p>` : '';
}
function dyNote() { return dyMsg ? `<p class="dy-msg" role="alert">${escapeHtml(dyMsg)}</p>` : ''; }
function dySaveHtml() {
  return `<p class="dy-warn">${escapeHtml(tk('diary.warn', { space: dySpaceName() }))}</p><button type="button" class="dy-main" data-dy="save"${dySaving ? ' disabled' : ''}>${escapeHtml(tk(dySaving ? 'diary.saving' : dyEdit ? 'common.saveChanges' : 'diary.save'))}</button>`;
}
function dyDraw() {
  const root = dyRoot(), f = dyForm();
  if (currentView !== 'diary') return;
  const text = () => `<textarea id="dyText" class="dy-text" rows="5" maxlength="20000" aria-label="${escapeHtml(tk('diary.myDay'))}" placeholder="${escapeHtml(tk('diary.placeholder'))}" autocapitalize="sentences">${escapeHtml(f.text)}</textarea>`;
  let html = dyHead();
  if (dyStage === 'history') html += '<div id="dyHistory"></div>';
  else if (dyStage === 'listen') html += dyTag(f) + `<section class="dy-box dy-listen"><h2>${escapeHtml(tk('diary.voice.listening'))}</h2><p class="dy-sub">${escapeHtml(tk('diary.voice.lang'))}</p>
      <div class="dy-mic" aria-hidden="true">${dyIco('mic')}</div><div class="dy-bars" aria-hidden="true">${'<i></i>'.repeat(19)}</div><p class="dy-time" id="dyTime" role="timer">00:00</p>
      <p class="dy-heard" id="dyHeard" aria-live="polite"></p>${dyVoice && dyVoice.local ? '' : `<p class="dy-sub">${escapeHtml(tk('diary.voice.onlineNote'))}</p>`}
      <button type="button" class="dy-main" data-dy="stop"><i class="dy-sq" aria-hidden="true"></i>${escapeHtml(tk('diary.voice.stop'))}</button></section>
      <button type="button" class="dy-plain" data-dy="cancelVoice">${escapeHtml(tk('common.cancel'))}</button>`;
  else if (dyStage === 'review') html += dyTag(f) + `<section class="dy-box"><h2>${escapeHtml(tk('diary.voice.review'))}</h2><p class="dy-done"><i aria-hidden="true">✓</i>${escapeHtml(tk('diary.voice.done'))}</p>${dyNote()}${text()}
      <div class="dy-two"><button type="button" class="dy-side" data-dy="edit">${dyIco('pen')}${escapeHtml(tk('common.edit'))}</button><button type="button" class="dy-side" data-dy="dictate">${dyIco('mic')}${escapeHtml(tk('diary.voice.more'))}</button></div></section>${dySaveHtml()}`;
  else html += `${dyEdit ? `<p class="dy-editing">${escapeHtml(tk('diary.editing'))} <button type="button" class="dy-link" data-dy="stopEdit">${escapeHtml(tk('common.cancel'))}</button></p>` : ''}
    <section class="dy-box"><h2 id="dyHow">${escapeHtml(tk('diary.how'))}</h2><div class="dy-emos" role="group" aria-labelledby="dyHow">${Object.keys(DY_EMO).map(id => `<button type="button" class="dy-emo" data-dy-emo="${id}" aria-pressed="${f.emotion === id}"><span aria-hidden="true">${DY_EMO[id]}</span>${escapeHtml(dyEmoName(id))}</button>`).join('')}</div>
      <div class="dy-mood"><label for="dyMood">${escapeHtml(tk('diary.mood'))}</label><output id="dyMoodV" for="dyMood"></output></div><input type="range" id="dyMood" min="0" max="10" step="1" value="${f.mood}"></section>
    <section class="dy-box"><h2>${escapeHtml(tk('diary.myDay'))}</h2>${text()}<div id="dyPhotos" class="dy-photos"></div>${dyNote()}
      <div class="dy-two"><button type="button" class="dy-side" data-dy="photo">${dyIco('cam')}${escapeHtml(tk('diary.photo'))}</button><button type="button" class="dy-side is-full" data-dy="dictate">${dyIco('mic')}${escapeHtml(tk('diary.dictate'))}</button></div></section>${dySaveHtml()}`;
  root.innerHTML = `<div class="dy-page">${html}</div>`;
  if (dyStage === 'form') { dyMood(); dyPhotos(); }
  if (dyStage === 'history') dyHistory();
  const ta = document.getElementById('dyText'); if (ta) dyGrow(ta);
  if (typeof ztRefresh === 'function') ztRefresh();
}
function dyGrow(ta) { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight + 2, 130) + 'px'; }
function dyMood() {
  const f = dyForm(), r = document.getElementById('dyMood'), t = f.mood ? f.mood + '/10' : tk('diary.noMood');
  document.getElementById('dyMoodV').textContent = t; r.setAttribute('aria-valuetext', t); r.style.setProperty('--p', f.mood * 10 + '%'); r.classList.toggle('is-none', !f.mood);
}
function dyPhotos() {
  const f = dyForm(), box = document.getElementById('dyPhotos');
  if (!box) return;
  const off = (k, i) => `<button type="button" class="dy-off" data-dy-off="${k}:${i}" aria-label="${escapeHtml(tk('diary.photoOff'))}">×</button>`;
  box.innerHTML = f.keep.map((n, i) => `<span class="dy-ph">${picThumbHtml(dyPhotoUrl(f.id, n), tk('pic.open'))}${off('keep', i)}</span>`).join('')
    + f.files.map((p, i) => `<span class="dy-ph"><button type="button" class="pic-thumb" data-dy-see="${i}" aria-label="${escapeHtml(tk('pic.open'))}"><img alt="" src="${p.url}"></button>${off('files', i)}</span>`).join('');
  picFill(box);
}
async function dyAddPhotos(files) {
  const f = dyForm(), room = DY_PHOTOS - f.keep.length - f.files.length;
  dyMsg = files.length > room ? tk('diary.err.photos', { n: DY_PHOTOS }) : '';
  for (const file of files.slice(0, Math.max(0, room))) try { f.files.push(await picShrink(file)); } catch (e) { dyMsg = tk('pic.bad'); }
  if (dyMsg) finShowToast(dyMsg, true);
  dyMsg = ''; dyPhotos();
}

/* ---------- Saving: only by the button ---------- */
async function dySave() {
  const f = dyForm(), key = dyKey;
  if (dySaving) return;
  if (key !== dyWhoAmI()) { setView('mental'); return; }   // signed in as somebody else in the meantime
  if (dyEmpty(f)) { dyMsg = tk('diary.err.empty'); dyDraw(); return; }
  const agreed = 'pinn.diaryOk.' + key;
  let ok = false; try { ok = !!localStorage.getItem(agreed); } catch (e) { ok = false; }
  if (!ok) {
    if (!confirm(tk('diary.warn', { space: dySpaceName() }) + '\n\n' + tk('diary.agree'))) { dyKeepDraft(); finShowToast(tk('diary.draftKept')); return; }
    try { localStorage.setItem(agreed, '1'); } catch (e) { /* asked again next time */ }
  }
  dySaving = true; dyMsg = ''; dyKeepDraft(); dyDraw();
  const send = async (id) => {
    const d = new FormData();
    d.append('family', key.split('.')[1]); d.append('day', id && f.day ? f.day : isoDate(new Date()));
    ['emotion', 'text'].forEach(k => d.append(k, f[k])); d.append('mood', String(f.mood || ''));
    if (id) { d.append('id', id); d.append('keep', JSON.stringify(f.keep)); } else d.append('client', f.client);
    f.files.forEach((p, i) => d.append('photos', p.blob, `foto-${i + 1}.jpg`));
    const r = await apiFetch('/api/pinn/diary/save', { method: 'POST', body: d, signal: AbortSignal.timeout(90000) }), j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error('save'), { code: j.code || 'error' });
    return j;
  };
  let res = null, code = '';
  try { res = await send(f.id); if (res.again) res = await send(res.entry.id); }   // the first try had arrived: it gets what is written now
  catch (e) { code = e.code || 'net'; }
  if (key !== dyKey) return;
  dySaving = false;
  if (!res) {
    dyMsg = tk(['net', 'other_space', 'photo', 'gone', 'long'].includes(code) ? 'diary.err.' + code : 'diary.err.save');
    dyDraw(); return;
  }
  f.files.forEach(p => URL.revokeObjectURL(p.url));
  if (dyEdit === f) dyEdit = null; else dyNew = dyBlank();
  dyKeepDraft();
  dyEntries = (dyEntries || []).filter(x => x.id !== res.entry.id).concat(res.entry).sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
  finShowToast(tk('diary.saved'));
  dyStage = 'history'; dyH = { mode: 'month', off: 0, who: dyH.who, day: '', open: 20 };
  if (currentView === 'diary') { dyDraw(); dyRoot().scrollTop = 0; }
  dyLoad();
}
async function dyLoad() {
  const key = dyKey;
  try { const r = await apiFetch('/api/pinn/diary/list'); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (key !== dyKey) return; dyEntries = j.entries; dySpace = j.space; dyFailed = false; }
  catch (e) { if (key !== dyKey) return; dyFailed = true; }
  if (currentView !== 'diary') return;
  dyRoot().querySelectorAll('.dy-shared b').forEach(b => { b.textContent = dySpaceName(); });
  dyRoot().querySelectorAll('.dy-warn').forEach(b => { b.textContent = tk('diary.warn', { space: dySpaceName() }); });
  if (dyStage === 'history') dyHistory();
}

/* ---------- Dictation ---------- */
// The window of the Windows app has no speech service of its own: Windows itself can dictate into the text field
function dyVoiceWin(why) { return (why === 'none' || why === 'service') && /Windows/.test(navigator.userAgent) ? ' ' + tk('diary.voice.win') : ''; }
// Puts what was heard at the cursor: a space where words would touch, a capital letter at the start of a sentence
function dyInsert(before, heard, after) {
  let t = String(heard || '').replace(/\s+/g, ' ').trim();
  if (!t) return before + after;
  if (/(^|[.!?…]\s*|\n\s*)$/.test(before)) t = t.charAt(0).toLocaleUpperCase('pt-PT') + t.slice(1);
  t = t.replace(/([.!?…]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toLocaleUpperCase('pt-PT'));
  return before + (before && !/[\s(«“"]$/.test(before) ? ' ' : '') + t + (after && !/^[\s.,;:!?)»”…]/.test(after) ? ' ' : '') + after;
}
async function dyDictate() {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition, f = dyForm(), ta = document.getElementById('dyText');
  const at = ta ? ta.selectionEnd : f.text.length;
  dyMsg = '';
  if (!R) { dyMsg = tk('diary.voice.none') + dyVoiceWin('none'); dyDraw(); return; }
  let local = false;   // on the device itself, where the browser can (and says so)
  try { local = typeof R.available === 'function' && (await R.available({ langs: ['pt-PT'], processLocally: true })) === 'available'; } catch (e) { local = false; }
  const okKey = 'pinn.diaryVoice.' + dyKey;
  let ok = local; try { ok = ok || !!localStorage.getItem(okKey); } catch (e) { /* asked every time */ }
  if (!ok) {
    if (!confirm(tk('diary.voice.online'))) { finShowToast(tk('diary.voice.refused')); return; }
    try { localStorage.setItem(okKey, '1'); } catch (e) { /* asked again next time */ }
  }
  if (currentView !== 'diary' || dyVoice) return;
  const v = { base: f.text, before: f.text.slice(0, at), after: f.text.slice(at), done: '', now: '', local, t0: Date.now(), quiet: 0, ending: '', f, R };
  dyVoice = v; dyStage = 'listen'; dyDraw();
  v.timer = setInterval(() => {
    if (dyVoice !== v) return;
    if (dyWhoAmI() !== dyKey) { dyVoiceCancel(); return; }
    const s = Math.floor((Date.now() - v.t0) / 1000), el = document.getElementById('dyTime');
    if (el) el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }, 500);
  dyRun(v);
}
// One run of the recognition = one or a few sentences; the next one starts by itself until the person stops. Everything a run hears replaces
// what the same run said before, so partial results (and phones that repeat them as final) never appear twice.
function dyRun(v) {
  const rec = new v.R(); let failed = '';
  v.rec = rec; v.now = '';
  rec.lang = 'pt-PT'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  if (v.local) rec.processLocally = true;
  const on = () => dyVoice === v && v.rec === rec, loud = yes => { const b = document.querySelector('.dy-bars'); if (b && on()) b.classList.toggle('on', yes); };
  rec.onaudiostart = () => { v.live = true; };
  rec.onsoundstart = rec.onspeechstart = () => loud(true); rec.onspeechend = rec.onsoundend = () => loud(false);
  rec.onresult = (e) => {
    if (!on()) return;
    v.now = Array.from(e.results).map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); loud(true);
    const box = document.getElementById('dyHeard'); if (box) box.textContent = [v.done, v.now].filter(Boolean).join(' ');
  };
  rec.onerror = (e) => { failed = e.error || 'error'; };
  rec.onend = () => {
    if (!on()) return;
    if (v.now) { v.done = [v.done, v.now].filter(Boolean).join(' '); v.now = ''; v.quiet = 0; } else v.quiet++;
    loud(false);
    if (v.ending) return dyVoiceTake(v.ending);
    if (failed && failed !== 'no-speech') return dyVoiceTake('error', /not-allowed/.test(failed) && failed !== 'service-not-allowed' ? 'denied' : failed === 'network' ? (navigator.onLine ? 'service' : 'network') : failed === 'audio-capture' ? 'noMic' : /service|language/.test(failed) ? 'none' : 'cut');
    if (v.quiet >= DY_SILENCE) return dyVoiceTake(v.done ? 'review' : 'error', 'silence');
    try { dyRun(v); } catch (e) { dyVoiceTake('error', 'cut'); }
  };
  try { rec.start(); } catch (e) { dyVoiceTake('error', 'none'); }
}
// The text goes in at the cursor and the microphone is off. to: review | error (form with a message) | quiet (the page is being left)
function dyVoiceTake(to, why) {
  const v = dyVoice; if (!v) return;
  const heard = [v.done, v.now].filter(Boolean).join(' ');
  v.f.text = dyInsert(v.before, heard, v.after);
  const at = v.f.text.length - v.after.length;
  dyVoiceEnd(); dyKeepDraft();
  dyMsg = to === 'error' ? tk('diary.voice.' + why) + dyVoiceWin(why) : '';
  dyStage = to === 'review' || (to === 'quiet' && heard) ? 'review' : 'form';
  if (to === 'quiet' && currentView !== 'diary') return;
  dyDraw();
  const ta = document.getElementById('dyText'); if (ta) ta.setSelectionRange(at, at);
}
function dyVoiceStop(quiet) {
  const v = dyVoice; if (!v) return;
  if (quiet) { dyVoiceTake('quiet'); return; }
  v.ending = 'review';
  try { v.rec.stop(); } catch (e) { /* ended already */ }
  setTimeout(() => { if (dyVoice === v) dyVoiceTake('review'); }, 2000);   // the last words come with the end; some phones never send it
}
function dyVoiceCancel() {
  const v = dyVoice; if (!v) return;
  v.f.text = v.base;
  dyVoiceEnd(); dyKeepDraft(); dyStage = 'form'; dyDraw();
  const ta = document.getElementById('dyText'); if (ta) ta.setSelectionRange(v.before.length, v.before.length);
}
function dyVoiceEnd() { const v = dyVoice; if (!v) return; dyVoice = null; clearInterval(v.timer); try { v.rec.abort(); } catch (e) { /* ended already */ } }
// Locked, another app in front, page left: the microphone goes off, what was heard stays in the draft. The question for the microphone
// itself takes the focus away as well, so the focus only counts once the microphone is on.
document.addEventListener('visibilitychange', () => { if (document.hidden) { dyVoiceStop(true); dyKeepDraft(); } });
window.addEventListener('pagehide', () => { dyVoiceStop(true); dyKeepDraft(); });
window.addEventListener('blur', () => { if (dyVoice && dyVoice.live) dyVoiceStop(true); });

/* ---------- History ---------- */
function dyRange() {
  const now = new Date();
  if (dyH.mode === 'all') return { from: '', to: '9999', label: tk('diary.all') };
  if (dyH.mode === 'week') {
    const a = startOfWeek(now); a.setDate(a.getDate() + dyH.off * 7); const b = new Date(a); b.setDate(b.getDate() + 6);
    return { from: isoDate(a), to: isoDate(b), label: dyDate(isoDate(a), { day: 'numeric', month: 'short' }) + ' – ' + dyDate(isoDate(b), { day: 'numeric', month: 'short', year: 'numeric' }) };
  }
  const a = new Date(now.getFullYear(), now.getMonth() + dyH.off, 1), b = new Date(a.getFullYear(), a.getMonth() + 1, 0);
  return { from: isoDate(a), to: isoDate(b), label: a.toLocaleDateString(sysLocale(), { month: 'long', year: 'numeric' }) };
}
// Everything the charts show. Days without an entry and entries without a rating are left out, never counted as low.
function dyStats(list) {
  const days = {}, emos = {}; let sum = 0, n = 0;
  list.forEach(e => {
    const d = days[e.day] = days[e.day] || { sum: 0, n: 0 };
    if (e.mood) { d.sum += e.mood; d.n++; sum += e.mood; n++; }
    if (e.emotion) emos[e.emotion] = (emos[e.emotion] || 0) + 1;
  });
  return { days: Object.keys(days).length, avg: n ? sum / n : 0, rated: n, emos, points: Object.keys(days).filter(k => days[k].n).sort().map(k => ({ day: k, v: days[k].sum / days[k].n })) };
}
function dyNum(x) { return x.toLocaleString(sysLocale(), { maximumFractionDigits: 1 }); }
function dyChart(points, from, to) {
  const DAY = 864e5, t = d => Date.parse(d + 'T00:00:00Z'), a = t(from || points[0].day), b = Math.max(t(to < '9999' ? to : points[points.length - 1].day), a + DAY);
  const x = d => 26 + (t(d) - a) / (b - a) * 284, y = v => 112 - (v - 1) / 9 * 98;
  let path = ''; points.forEach((p, i) => { path += (i && t(p.day) - t(points[i - 1].day) === DAY ? 'L' : 'M') + x(p.day).toFixed(1) + ' ' + y(p.v).toFixed(1); });
  return `<svg class="dy-chart" viewBox="0 0 320 136" role="img" aria-label="${escapeHtml(tk('diary.chartLabel', { list: points.slice(-31).map(p => dyDate(p.day, { day: 'numeric', month: 'short' }) + ': ' + dyNum(p.v)).join('; ') }))}">
    ${[1, 5, 10].map(v => `<path class="g" d="M26 ${y(v)}H310"/><text x="20" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}<path class="l" d="${path}"/>${points.map(p => `<circle cx="${x(p.day).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5"><title>${escapeHtml(dyDate(p.day) + ': ' + dyNum(p.v))}</title></circle>`).join('')}
    <text x="26" y="131">${escapeHtml(dyDate(isoDate(new Date(a + DAY / 2)), { day: 'numeric', month: 'short' }))}</text><text x="310" y="131" text-anchor="end">${escapeHtml(dyDate(isoDate(new Date(b + DAY / 2)), { day: 'numeric', month: 'short' }))}</text></svg>`;
}
function dyCalendar(list, r) {
  const by = {}; list.forEach(e => { (by[e.day] = by[e.day] || []).push(e); });
  const first = new Date(r.from + 'T12:00:00'), pad = dyH.mode === 'month' ? (first.getDay() + 6) % 7 : 0, n = Math.round((new Date(r.to + 'T12:00:00') - first) / 864e5) + 1, today = isoDate(new Date());
  const head = [...Array(7)].map((_, i) => `<span>${escapeHtml(new Date(2024, 0, 1 + i).toLocaleDateString(sysLocale(), { weekday: 'short' }).replace('.', '').slice(0, 3))}</span>`).join('');
  const shift = dyH.mode === 'week' ? 0 : pad;
  return `<div class="dy-cal"><div class="dy-cal-h" aria-hidden="true">${head}</div><div class="dy-cal-g">${'<span></span>'.repeat(shift)}${[...Array(n)].map((_, i) => {
    const d = new Date(first); d.setDate(d.getDate() + i); const iso = isoDate(d), es = by[iso] || [], last = es.find(e => e.emotion);
    return `<button type="button" data-dy-day="${iso}" class="${iso === today ? 'is-today' : ''}"${es.length ? '' : ' disabled'} aria-pressed="${dyH.day === iso}" aria-label="${escapeHtml(dyDate(iso) + ' – ' + (es.length ? tk('diary.count', { n: es.length }) : tk('diary.noEntry')))}"><small>${d.getDate()}</small><b aria-hidden="true">${es.length ? (last ? DY_EMO[last.emotion] : '✎') : ''}</b></button>`;
  }).join('')}</div></div>`;
}
function dyRow(e) {
  return `<li><button type="button" class="dy-row" data-dy-open="${e.id}"><span class="dy-face" aria-hidden="true">${e.emotion ? DY_EMO[e.emotion] : '✎'}</span><span class="dy-row-t"><b>${escapeHtml(dyDate(e.day, { weekday: 'short', day: 'numeric', month: 'long' }))}</b>
    <span class="dy-sub">${escapeHtml([dyPerson(e), e.emotion ? dyEmoName(e.emotion) : '', e.mood ? e.mood + '/10' : '', e.photos.length ? '📷 ' + e.photos.length : ''].filter(Boolean).join(' · '))}</span>${e.text ? `<span class="dy-row-x">${escapeHtml(e.text)}</span>` : ''}</span></button></li>`;
}
function dyHistory() {
  const box = document.getElementById('dyHistory');
  if (!box) return;
  if (!dyEntries) { box.innerHTML = dyFailed ? `<p class="dy-msg" role="alert">${escapeHtml(tk('diary.err.load'))}</p><button type="button" class="dy-side" data-dy="retry">${escapeHtml(tk('diary.retry'))}</button>` : `<p class="dy-sub">${escapeHtml(tk('diary.loading'))}</p>`; return; }
  const me = dyKey.split('.')[0], people = new Map([[me, tk('member.me')]]); dyEntries.forEach(e => people.set(e.author, dyPerson(e)));
  if (dyH.who === null || (dyH.who && !people.has(dyH.who))) dyH.who = '';
  const r = dyRange(), list = dyEntries.filter(e => e.day >= r.from && e.day <= r.to && (!dyH.who || e.author === dyH.who)), st = dyStats(list), shown = dyH.day ? list.filter(e => e.day === dyH.day) : list;
  const seg = ['week', 'month', 'all'].map(m => `<button type="button" data-dy-mode="${m}" aria-pressed="${dyH.mode === m}">${escapeHtml(tk(m === 'all' ? 'diary.all' : 'diary.' + m))}</button>`).join('');
  const emos = Object.entries(st.emos).sort((a, b) => b[1] - a[1]), most = emos.length ? emos[0][1] : 1;
  box.innerHTML = `<div class="dy-filters"><div class="dy-seg" role="group" aria-label="${escapeHtml(tk('diary.period'))}">${seg}</div>
      <label class="dy-who"><span>${escapeHtml(tk('diary.person'))}</span><select id="dyWho"><option value="">${escapeHtml(tk('diary.everyone'))}</option>${[...people].map(([id, n]) => `<option value="${id}"${id === dyH.who ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></label></div>
    ${dyFailed ? `<p class="dy-msg" role="alert">${escapeHtml(tk('diary.err.load'))}</p>` : ''}
    <div class="dy-nav">${dyH.mode === 'all' ? '<span></span>' : `<button type="button" data-dy-step="-1" aria-label="${escapeHtml(tk('diary.before'))}">‹</button>`}<b aria-live="polite">${escapeHtml(r.label)}</b>${dyH.mode === 'all' ? '<span></span>' : `<button type="button" data-dy-step="1" aria-label="${escapeHtml(tk('diary.after'))}"${dyH.off >= 0 ? ' disabled' : ''}>›</button>`}</div>
    ${dyH.mode === 'all' ? '' : dyCalendar(list, r)}
    ${list.length ? `<div class="dy-nums"><div><b>${st.rated ? dyNum(st.avg) + '/10' : '–'}</b><span>${escapeHtml(tk('diary.avg'))}</span></div><div><b>${st.days}</b><span>${escapeHtml(tk('diary.days'))}</span></div></div>
      <section class="dy-box"><h2>${escapeHtml(tk('diary.moodLine'))}</h2>${st.points.length ? dyChart(st.points, r.from, r.to) + `<p class="dy-sub">${escapeHtml(tk('diary.gaps'))}</p>` : `<p class="dy-sub">${escapeHtml(tk('diary.noRated'))}</p>`}</section>
      <section class="dy-box"><h2>${escapeHtml(tk('diary.emotions'))}</h2>${emos.length ? `<ul class="dy-dist">${emos.map(([id, n]) => `<li><span>${DY_EMO[id]} ${escapeHtml(dyEmoName(id))}</span><i aria-hidden="true"><i style="width:${n / most * 100}%"></i></i><b>${n}</b></li>`).join('')}</ul>` : `<p class="dy-sub">${escapeHtml(tk('diary.noEmotions'))}</p>`}</section>
      <h2 class="dy-h">${escapeHtml(dyH.day ? dyDate(dyH.day) : tk('diary.entries'))}</h2><ul class="dy-list">${shown.slice(0, dyH.open).map(dyRow).join('')}</ul>${shown.length > dyH.open ? `<button type="button" class="dy-side" data-dy="more">${escapeHtml(tk('diary.older'))}</button>` : ''}`
    : `<div class="dy-box dy-none"><span aria-hidden="true">📔</span><p>${escapeHtml(tk(dyEntries.length ? 'diary.emptyPeriod' : 'diary.emptyAll'))}</p><button type="button" class="dy-side" data-dy="write">${escapeHtml(tk('diary.write'))}</button></div>`}`;
}
function dyOpen(id) {
  const e = (dyEntries || []).find(x => x.id === id);
  if (!e) return;
  fzOpenModal2(`<div class="dy-full" data-keep-emoji><h3 class="font-head text-lg pr-6">${escapeHtml(dyDate(e.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h3><p class="dy-sub">${escapeHtml(tk('diary.by', { name: dyPerson(e) }))}</p>${dyTag(e)}
    ${e.text ? `<p class="dy-full-x">${escapeHtml(e.text)}</p>` : ''}<div class="dy-photos">${e.photos.map(n => picThumbHtml(dyPhotoUrl(e.id, n), tk('pic.open'))).join('')}</div>
    <div class="dy-two">${e.mine ? `<button type="button" class="dy-side is-red" id="dyDel">${escapeHtml(tk('common.delete'))}</button><button type="button" class="dy-side" id="dyEdit">${escapeHtml(tk('common.edit'))}</button>` : ''}<button type="button" class="dy-side" id="dyClose" data-tk="common.close">${escapeHtml(tk('common.close'))}</button></div></div>`, (body) => {
    picFill(body);
    body.querySelector('#dyClose').onclick = fzCloseModal2;
    if (!e.mine) return;
    body.querySelector('#dyEdit').onclick = () => { fzCloseModal2(); dyEdit = { id: e.id, client: '', day: e.day, emotion: e.emotion, mood: e.mood, text: e.text, keep: e.photos.slice(), files: [] }; dyMsg = ''; dyStage = 'form'; dyKeepDraft(); dyDraw(); dyRoot().scrollTop = 0; };
    body.querySelector('#dyDel').onclick = async (ev) => {
      if (!confirm(tk('diary.deleteQ'))) return;
      ev.target.disabled = true;
      try {
        const r = await apiFetch('/api/pinn/diary/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: e.id }) });
        if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
      } catch (err) { ev.target.disabled = false; finShowToast(tk('diary.err.delete'), true); return; }
      dyEntries = dyEntries.filter(x => x.id !== e.id);
      if (dyEdit && dyEdit.id === e.id) { dyEdit = null; dyKeepDraft(); }
      if (!dyEntries.some(x => x.day === dyH.day)) dyH.day = '';
      fzCloseModal2(); dyHistory(); finShowToast(tk('diary.deleted'));
    };
  });
}

/* ---------- Taps and keys ---------- */
function dyBack() {
  if (dyStage === 'listen') dyVoiceCancel();
  else if (dyStage !== 'form') { dyStage = 'form'; dyMsg = ''; dyDraw(); }
  else setView('mental');
}
dyRoot().addEventListener('click', (e) => {
  const b = e.target.closest('button'), d = b ? b.dataset : null;
  if (!d) return;
  if (d.dyGo) { if (d.dyGo === 'wins' && !isViewAllowed('wins')) finShowToast(tk('mental.winsOff'), true); else setView(d.dyGo); return; }
  if (d.dyEmo) { const f = dyForm(); f.emotion = f.emotion === d.dyEmo ? '' : d.dyEmo; dyRoot().querySelectorAll('[data-dy-emo]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.dyEmo === f.emotion))); dyKeepDraft(); return; }
  if (d.dyOff) { const [k, i] = d.dyOff.split(':'), gone = dyForm()[k].splice(Number(i), 1)[0]; if (gone && gone.url) URL.revokeObjectURL(gone.url); dyPhotos(); dyKeepDraft(); return; }
  if (d.dySee) { picOpen(dyForm().files[Number(d.dySee)].url); return; }
  if (d.dyOpen) { dyOpen(d.dyOpen); return; }
  const again = sel => { dyHistory(); const el = dyRoot().querySelector(sel); if (el) el.focus({ preventScroll: true }); };
  if (d.dyMode) { Object.assign(dyH, { mode: d.dyMode, off: 0, day: '', open: 20 }); again(`[data-dy-mode="${d.dyMode}"]`); return; }
  if (d.dyStep) { dyH.off = Math.min(0, dyH.off + Number(d.dyStep)); dyH.day = ''; again(`[data-dy-step="${d.dyStep}"]`); return; }
  if (d.dyDay) { dyH.day = dyH.day === d.dyDay ? '' : d.dyDay; again(`[data-dy-day="${d.dyDay}"]`); return; }
  const go = stage => { dyStage = stage; dyMsg = ''; dyDraw(); };
  switch (d.dy) {
    case 'back': dyBack(); break;
    case 'history': go('history'); dyRoot().scrollTop = 0; break;
    case 'write': go('form'); break;
    case 'edit': { const ta = document.getElementById('dyText'), at = ta.selectionEnd; go('form'); const t = document.getElementById('dyText'); t.focus(); t.setSelectionRange(at, at); break; }
    case 'stopEdit': if (confirm(tk('diary.stopEditQ'))) { dyEdit = null; dyKeepDraft(); go('history'); } break;
    case 'photo': picChoose(dyAddPhotos, true); break;
    case 'dictate': dyDictate(); break;
    case 'stop': b.disabled = true; dyVoiceStop(false); break;
    case 'cancelVoice': dyVoiceCancel(); break;
    case 'save': dySave(); break;
    case 'retry': dyFailed = false; dyHistory(); dyLoad(); break;
    case 'more': dyH.open += 20; dyHistory(); break;
  }
});
let dyDraftTimer = 0;
dyRoot().addEventListener('input', (e) => {
  if (e.target.id === 'dyText') { dyForm().text = e.target.value; dyGrow(e.target); clearTimeout(dyDraftTimer); dyDraftTimer = setTimeout(dyKeepDraft, 300); }
  else if (e.target.id === 'dyMood') { dyForm().mood = Number(e.target.value); dyMood(); dyKeepDraft(); }
});
dyRoot().addEventListener('change', (e) => { if (e.target.id === 'dyWho') { dyH.who = e.target.value; dyH.day = ''; dyHistory(); document.getElementById('dyWho').focus(); } });
ztAddLevels({ depth: () => (currentView === 'diary' && dyStage !== 'form' ? 1 : 0), step: dyBack });

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('diary');
