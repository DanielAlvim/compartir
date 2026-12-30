/* pinn. add-on "health" – blood glucose (js/glucose.js, Compartir 2.3)
   Card at the top of the page "Health", form, history with chart, sharing. Loaded before js/health.js, which calls:
   ghGlucoseCardHtml (card), ghGlucosePageHtml (page instead of the health page, '' = none), ghGlucoseShown (after drawing), ghGlucoseTitle,
   ghGlucoseReset. Data: /api/pinn/glucose (pb_hooks/pinn-glucose.js); nothing is kept on the device. The app only records: no target
   ranges, no colours for high or low, no advice. Classes hg-*, attributes data-hg*. */
var HG_STALE_MS = 60 * 1000;
var HG_LOW = 20, HG_HIGH = 600;   // what common meters can show; outside it is probably a typing mistake (saved after a confirmation)
var HG_STEP = 50;                 // rows of the history before "More"
var hgData = null;                // { uid, at, readings, people, from }
var hgBusy = false, hgError = '', hgTriedAt = 0;
var hgPage = '';                  // '' | 'form' | 'history' | 'share'
var hgWho = '';                   // history of another person (profile ID), '' = own
var hgRange = 7, hgRows = HG_STEP, hgMenu = '', hgPoint = '';
var hgForm = null, hgFocus = null;

function hgUid() { const u = currentUser(); return u ? u.id : ''; }
function hgNow() { return hgData && hgData.uid === hgUid() ? hgData : null; }
function hgAt(r) { return new Date(r.measured.replace(' ', 'T')); }
function hgTime(d) { return d.toLocaleTimeString(sysLocale(), { hour: '2-digit', minute: '2-digit' }); }
function hgDay(d) { return isoDate(d) === isoDate(new Date()) ? tk('common.today') : d.toLocaleDateString(sysLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' }); }
function hgName(p) { const m = p.member && memberById(p.member); return m ? memberLabelRaw(m) : p.name; }

/* ---------- Server ---------- */
async function hgCall(path, body) {
  let res;
  try {
    res = await apiFetch('/api/pinn/glucose' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  } catch (e) { throw new Error(tk('common.noConnectionVpn')); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.code === 'future' ? tk('gh.glucose.future') : tk('common.actionFailed'));
  return out;
}
async function hgLoad() {
  const uid = hgUid();
  if (hgBusy || !uid) return;
  hgBusy = true; hgTriedAt = Date.now();
  try {
    const out = await hgCall('');
    if (uid === hgUid()) hgData = { uid, at: Date.now(), readings: out.readings || [], people: out.people || [], from: out.from || [] };
    hgError = '';
  } catch (e) { hgError = e.message; }
  hgBusy = false;
  hgRedraw();
}
function hgEnsure() {
  const d = hgNow();
  if (d ? Date.now() - d.at > HG_STALE_MS && Date.now() - hgTriedAt > 30000 : !hgError || Date.now() - hgTriedAt > 30000) hgLoad();
}
function hgRedraw() { if (currentView === 'family' && famTab === 'health' && !famDetailId) { menuTitle(); renderFamily(); } }
function hgGo(page, who) {
  hgPage = page; hgWho = who || ''; hgRows = HG_STEP; hgMenu = ''; hgPoint = '';
  if (page !== 'form') hgForm = null;
  hgRedraw();
  document.getElementById('famScroll').scrollTop = 0;
}

/* ---------- Called by js/health.js ---------- */
function ghGlucoseReset() { hgPage = ''; hgWho = ''; hgForm = null; hgMenu = ''; }
function ghGlucoseTitle() { return hgPage ? tk('gh.glucose.title') : ''; }
function ghGlucoseCardHtml() {
  if (isCurrentUserGuest()) return '';
  hgEnsure();
  const d = hgNow(), last = d && d.readings[0];
  return `<div class="fam-card hg-card">
      <h3 class="hg-h">${tk('gh.glucose.title')}</h3>
      ${last ? `<p class="hg-sub">${escapeHtml(hgDay(hgAt(last)))}, ${escapeHtml(hgTime(hgAt(last)))}</p><p class="hg-big">${last.value} <small>mg/dL</small></p>`
        : `<p class="hg-sub hg-gap">${d ? tk('gh.glucose.none') : hgError ? escapeHtml(hgError) : tk('common.loading')}</p>`}
      <div class="hg-new"><button type="button" class="hg-btn" data-hgact="new">${tk('gh.glucose.enter')}</button><button type="button" class="vz-add" data-voice="health" aria-label="${tk('say.add')}" title="${tk('say.add')}"></button></div>
      ${last ? `<button type="button" class="hg-btn hg-alt" data-hgact="history">${tk('gh.glucose.viewHistory')}</button>` : ''}
    </div>
    ${hgPrivacyHtml()}
    ${d ? d.from.map(p => `<button type="button" class="fam-card hg-line" data-hgact="history" data-id="${famAttr(p.id)}"><span class="hg-grow">${escapeHtml(tk('gh.glucose.of', { name: hgName(p) }))}</span><span class="hg-go" aria-hidden="true">›</span></button>`).join('') : ''}`;
}
function ghGlucosePageHtml() {
  if (!hgPage || isCurrentUserGuest()) return '';
  hgEnsure();
  const d = hgNow();
  const back = `<button type="button" class="hg-back" data-hgact="back">‹ ${tk('nav.health')}</button>`;
  if (hgPage === 'form') {
    // the form is a live element: drawing the page again (e.g. after a sync) keeps what was typed (ghGlucoseShown puts it back)
    hgFocus = hgForm && hgForm.contains(document.activeElement) ? document.activeElement : null;
    return back + '<div id="hgSlot"></div>' + hgPrivacyHtml();
  }
  if (!d) return back + `<p class="hg-sub">${hgError ? escapeHtml(hgError) : tk('common.loading')}</p>`;
  return back + (hgPage === 'share' ? hgShareHtml(d) : hgHistoryHtml(d));
}
function ghGlucoseShown() {
  const slot = document.getElementById('hgSlot');
  if (!slot || !hgForm) return;
  slot.replaceWith(hgForm);
  if (hgFocus) hgFocus.focus({ preventScroll: true });
}
function hgPrivacyHtml() {
  const d = hgNow();
  if (!d) return '';
  const names = d.people.filter(p => p.shared).map(hgName);
  return `<button type="button" class="fam-card hg-line" data-hgact="share">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
    <span class="hg-grow"><b>${names.length ? escapeHtml(tk('gh.glucose.sharedWith', { names: names.join(', ') })) : tk('gh.glucose.private')}</b><span class="hg-sub">${tk('gh.glucose.share')}</span></span>
    <span class="hg-go" aria-hidden="true">›</span></button>`;
}

/* ---------- Form ---------- */
function hgOpenForm(r) {
  const at = r ? hgAt(r) : new Date(), two = n => String(n).padStart(2, '0');
  hgForm = document.createElement('form');
  hgForm.className = 'fam-card hg-card'; hgForm.noValidate = true;
  hgForm.dataset.id = r ? r.id : Array.from(crypto.getRandomValues(new Uint8Array(15)), x => 'abcdefghijklmnopqrstuvwxyz012345'[x % 32]).join('');
  hgForm.dataset.back = r ? 'history' : '';
  if (!r) hgForm.dataset.new = '1';
  hgForm.innerHTML = `<h3 class="hg-h">${tk(r ? 'gh.glucose.edit' : 'gh.glucose.enter')}</h3>
    <label class="hg-l" for="hgValue">${tk('gh.glucose.value')}</label>
    <div class="hg-valbox"><input id="hgValue" type="text" inputmode="numeric" autocomplete="off" maxlength="4" value="${r ? r.value : ''}" aria-describedby="hgUnit hgErr"><span id="hgUnit">mg/dL</span></div>
    <div class="hg-two"><span><label class="hg-l" for="hgDate">${tk('gh.date')}</label><input id="hgDate" class="hg-in" type="date" value="${isoDate(at)}" max="${isoDate(new Date())}"></span>
      <span><label class="hg-l" for="hgTime">${tk('gh.time')}</label><input id="hgTime" class="hg-in" type="time" value="${two(at.getHours())}:${two(at.getMinutes())}"></span></div>
    <label class="hg-l" for="hgNote">${tk('gh.glucose.note')}</label>
    <input id="hgNote" class="hg-in" type="text" maxlength="300" autocomplete="off" placeholder="${famAttr(tk('gh.glucose.noteExample'))}" value="${famAttr(r ? r.note : '')}">
    <p id="hgErr" class="hg-err" role="alert"></p>
    <button type="submit" class="hg-btn">${tk('common.save')}</button>
    <button type="button" class="hg-btn hg-plain" data-hgact="cancel">${tk('common.cancel')}</button>`;
  hgForm.addEventListener('submit', (e) => { e.preventDefault(); hgSave(e.target); });
  hgGo('form');
  if (!r) document.getElementById('hgValue').focus();
}
async function hgSave(form) {
  if (form.dataset.busy) return;
  const val = id => form.querySelector('#' + id).value.trim(), err = t => { form.querySelector('#hgErr').textContent = t; };
  const value = /^\d{1,4}$/.test(val('hgValue')) ? Number(val('hgValue')) : 0, at = new Date(val('hgDate') + 'T' + val('hgTime'));
  err('');
  if (!value) { err(tk('gh.glucose.badValue')); form.querySelector('#hgValue').focus(); return; }
  if (isNaN(at)) { err(tk('gh.glucose.badDate')); return; }
  if (at > Date.now() + 60000) { err(tk('gh.glucose.future')); return; }
  if ((value < HG_LOW || value > HG_HIGH) && !confirm(tk('gh.glucose.unusual', { value }))) { form.querySelector('#hgValue').focus(); return; }
  const btn = form.querySelector('[type=submit]');
  form.dataset.busy = '1'; btn.disabled = true;
  try {
    const { reading } = await hgCall('/save', { id: form.dataset.id, new: !!form.dataset.new, value, measured: at.toISOString(), note: val('hgNote') });
    const d = hgNow();
    if (d) d.readings = d.readings.filter(x => x.id !== reading.id).concat(reading).sort((a, b) => (a.measured < b.measured ? 1 : -1));
    finShowToast(tk('common.saved'));
    if (hgForm === form) hgGo(form.dataset.back); else hgRedraw();
  } catch (e) { err(e.message); }
  delete form.dataset.busy; btn.disabled = false;
}

/* ---------- History ---------- */
function hgHistoryHtml(d) {
  const p = hgWho ? d.from.find(x => x.id === hgWho) : null;
  if (hgWho && !p) return `<p class="hg-sub">${tk('gh.glucose.none')}</p>`;   // no longer shared
  const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - hgRange + 1);
  const list = (p ? p.readings : d.readings).filter(r => !hgRange || hgAt(r) >= from);
  const seg = [[7, tk('gh.glucose.days7')], [30, tk('gh.glucose.days30')], [0, tk('gh.glucose.all')]]
    .map(([n, t]) => `<button type="button" data-hgact="range" data-id="${n}" aria-pressed="${n === hgRange}">${t}</button>`).join('');
  const rows = list.slice(0, hgRows).map(r => {
    const at = hgAt(r), open = hgMenu === r.id;
    return `<li class="hg-row"><span class="hg-grow"><b>${escapeHtml(hgDay(at))}</b><span class="hg-sub">${escapeHtml(hgTime(at))}${r.note ? ' · ' + escapeHtml(r.note) : ''}</span></span><strong>${r.value}</strong>
      ${p ? '' : `<button type="button" class="hg-dots" data-hgact="menu" data-id="${famAttr(r.id)}" aria-expanded="${open}" aria-label="${famAttr(tk('common.edit') + ' / ' + tk('common.delete'))}"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button>`}
      ${open ? `<span class="hg-acts"><button type="button" class="hg-btn hg-alt" data-hgact="edit" data-id="${famAttr(r.id)}">${tk('common.edit')}</button><button type="button" class="hg-btn hg-del" data-hgact="delete" data-id="${famAttr(r.id)}">${tk('common.delete')}</button></span>` : ''}</li>`;
  }).join('');
  return `<div class="fam-card hg-card"><h3 class="hg-h">${p ? escapeHtml(tk('gh.glucose.of', { name: hgName(p) })) : tk('gh.glucose.title')} (mg/dL)</h3>
      <div class="hg-seg">${seg}</div>${list.length ? hgChartHtml(list, from) : `<p class="hg-sub hg-gap">${tk('gh.glucose.noneInRange')}</p>`}</div>
    ${rows ? `<ul class="fam-card hg-list">${rows}</ul>` : ''}
    ${list.length > hgRows ? `<button type="button" class="hg-btn hg-alt" data-hgact="more">${tk('gh.glucose.more')}</button>` : ''}
    <p class="hg-sub hg-mid">${tk('gh.glucose.noAdvice')}</p>`;
}
// One line over real time; the chosen point (tap or mouse) shows its value and time, at first the newest one
function hgChartHtml(list, from) {
  const pts = list.slice().reverse(), W = 330, L = 34, R = 316, T = 34, B = 150, ms = pts.map(r => hgAt(r).getTime()), v = pts.map(r => r.value);
  const lo = Math.min(...v), hi = Math.max(...v), step = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(s => Math.ceil(hi / s) - Math.floor(lo / s) <= 4) || 5000;
  const y0 = Math.floor(lo / step) * step, y1 = Math.max(Math.ceil(hi / step) * step, y0 + step);
  let x0 = hgRange ? from.getTime() : ms[0], x1 = hgRange ? Date.now() : ms[ms.length - 1];
  if (x1 - x0 < 3600000) { x0 -= 43200000; x1 += 43200000; }
  const X = t => Math.round((L + 8 + (t - x0) / (x1 - x0) * (R - L - 8)) * 10) / 10, Y = n => Math.round((B - (n - y0) / (y1 - y0) * (B - T)) * 10) / 10;
  let grid = '';
  for (let n = y0; n <= y1; n += step) grid += `<line x1="${L}" x2="${W}" y1="${Y(n)}" y2="${Y(n)}"/><text x="${L - 6}" y="${Y(n) + 4}" text-anchor="end">${n}</text>`;
  const short = t => new Date(t).toLocaleDateString(sysLocale(), hgRange ? { day: '2-digit', month: '2-digit' } : { day: '2-digit', month: '2-digit', year: '2-digit' });
  const days = [[x0, 'start', L + 2], [(x0 + x1) / 2, 'middle', (L + 8 + R) / 2], [x1, 'end', W]].map(([t, a, x]) => `<text x="${x}" y="172" text-anchor="${a}">${escapeHtml(short(t))}</text>`).join('');
  let i = pts.findIndex(r => r.id === hgPoint); if (i < 0) i = pts.length - 1;
  const dots = pts.length <= 40 ? pts.map((r, k) => `<circle cx="${X(ms[k])}" cy="${Y(v[k])}" r="4.5"/>`).join('') : '';
  return `<svg class="hg-chart" viewBox="0 0 ${W} 180" role="img" aria-label="${famAttr(tk('gh.glucose.title') + ' (mg/dL): ' + lo + ' – ' + hi)}" data-pts="${famAttr(JSON.stringify(pts.map((r, k) => [r.id, X(ms[k])])))}">
    <g class="hg-grid">${grid}${days}</g><polyline points="${pts.map((r, k) => X(ms[k]) + ',' + Y(v[k])).join(' ')}"/>${dots}
    <circle class="on" cx="${X(ms[i])}" cy="${Y(v[i])}" r="6.5"/><text class="hg-tip" x="${W}" y="14" text-anchor="end"><tspan>${v[i]}</tspan> · ${escapeHtml(hgDay(hgAt(pts[i])))}, ${escapeHtml(hgTime(hgAt(pts[i])))}</text></svg>`;
}
function hgPick(e) {
  const svg = e.target.closest && e.target.closest('.hg-chart');
  if (!svg) return;
  const box = svg.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * 330;
  const near = JSON.parse(svg.dataset.pts).reduce((a, b) => (Math.abs(b[1] - x) < Math.abs(a[1] - x) ? b : a))[0];
  if (near !== hgPoint) { hgPoint = near; hgRedraw(); }
}

/* ---------- Sharing ---------- */
function hgShareHtml(d) {
  return `<div class="fam-card hg-card"><h3 class="hg-h">${tk('gh.glucose.share')}</h3><p class="hg-sub hg-gap">${d.people.length ? tk('gh.glucose.shareHint') : tk('gh.glucose.shareNobody')}</p>
    ${d.people.map(p => `<label class="hg-check"><input type="checkbox" data-hgshare="${famAttr(p.id)}"${p.shared ? ' checked' : ''}><span class="hg-grow">${escapeHtml(hgName(p))}</span></label>`).join('')}</div>`;
}

/* ---------- Wiring ---------- */
document.addEventListener('click', async (e) => {
  const act = e.target.closest('[data-hgact]');
  if (!act) { hgPick(e); return; }
  const id = act.dataset.id || '', d = hgNow(), r = d && d.readings.find(x => x.id === id);
  switch (act.dataset.hgact) {
    case 'new': hgOpenForm(null); break;
    case 'history': hgRange = 7; hgGo('history', id); break;
    case 'share': hgGo('share'); break;
    case 'back': hgGo(''); break;
    case 'cancel': hgGo(hgForm ? hgForm.dataset.back : ''); break;
    case 'range': hgRange = Number(id); hgRows = HG_STEP; hgPoint = ''; hgRedraw(); break;
    case 'more': hgRows += HG_STEP; hgRedraw(); break;
    case 'menu': hgMenu = hgMenu === id ? '' : id; hgRedraw(); break;
    case 'edit': if (r) hgOpenForm(r); break;
    case 'delete':
      if (!r || !confirm(tk('gh.glucose.deleteConfirm'))) break;
      act.disabled = true;
      try { await hgCall('/delete', { id }); d.readings = d.readings.filter(x => x.id !== id); } catch (err) { finShowToast(err.message); }
      hgRedraw();
      break;
  }
});
document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') hgPick(e); });
document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-hgshare]');
  if (!el) return;
  const d = hgNow(), p = d && d.people.find(x => x.id === el.dataset.hgshare), on = el.checked;
  if (!p) return;
  el.disabled = true;
  try { await hgCall('/share', { profile: p.id, on }); p.shared = on; } catch (err) { finShowToast(err.message); }
  hgRedraw();
});
