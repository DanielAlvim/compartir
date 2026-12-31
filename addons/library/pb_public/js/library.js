/* pinn. add-on "library" (js/library.js) – one page with four tabs: books, prompts for Claude, videos (TikTok, Instagram, Facebook) and trainings.
   Classic script, loaded by pinn. after its texts (i18n/library.<language>.js), shares the global scope with pinn.
   Shared with the family by default, "only for me" per entry; only the owner changes an entry. Data: /api/pinn/library/…
   (pb_hooks/pinn-library.js). The address of a video player ("embed") is always built by the server. */

const LIB_TABS = [{ id: 'book', icon: '📖' }, { id: 'prompt', icon: '💬' }, { id: 'video', icon: '🎬' }, { id: 'training', icon: '🎓' }];
const LIB_SITES = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
const LIB_URL_MAX = 4000;   // a longer prompt does not fit into the address of claude.ai: copied instead
const libApi = window.pinnAddon.api('library');
let libItems = null;
let libFailed = false;
let libTab = 'book';
let libQuery = '';
let libCategory = '';

function libTryDate(iso) { return iso ? new Date(iso + 'T00:00:00').toLocaleDateString(sysLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
function libOpenUrl(url) { if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener'); }
async function libLoad() {
  try { libItems = (await libApi.server.get('/list')).items || []; libFailed = false; }
  catch (e) { libFailed = true; }
  libDraw();
}
function libDraw() {
  const root = document.querySelector('#librarySection .lib-root');
  if (root && currentView === 'library') libRenderList(root);
}
function libErr(e) {
  const code = (e && e.data && e.data.code) || '';
  return tk({ video: 'library.err.video', url: 'library.err.url', title: 'library.err.title', text: 'library.err.text', dates: 'library.err.dates' }[code] || 'library.err.save');
}
async function libStore(item) {
  const saved = (await libApi.server.post('/save', item)).item;
  if (!libItems) await libLoad();
  if (!libItems) return saved;
  const i = libItems.findIndex(x => x.id === saved.id);
  if (i >= 0) libItems[i] = saved; else libItems.unshift(saved);
  libDraw();
  return saved;
}
// Called by the voice of pinn. (js/speech.js) after the person has confirmed
async function libVoice(v) {
  try { await libStore({ id: '', kind: 'book', private: false, data: { title: v.title } }); } catch (e) { throw new Error(libErr(e)); }
  libTab = 'book'; libQuery = ''; libCategory = '';
  const s = document.querySelector('[data-lib-search]'); if (s) s.value = '';
}
async function libDelete(it) {
  if (!await libApi.ui.confirm({ title: tk('library.deleteTitle'), text: it.title || it.url, ok: tk('common.delete'), danger: true })) return false;
  try { await libApi.server.post('/delete', { id: it.id }); } catch (e) { finShowToast(libErr(e), true); return false; }
  libItems = libItems.filter(x => x.id !== it.id);
  libDraw();
  return true;
}

/* ---------- Prompts ---------- */
async function libCopy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { finShowToast(tk('library.err.copy'), true); return false; }
}
async function libOpenClaude(it) {
  const url = 'https://claude.ai/new?q=' + encodeURIComponent(it.text);
  if (url.length <= LIB_URL_MAX) { libOpenUrl(url); return; }
  if (await libCopy(it.text)) finShowToast(tk('library.longCopied'));
  libOpenUrl('https://claude.ai/new');
}

/* ---------- Cards ---------- */
function libPlayer(it) {
  return `<iframe src="${escapeHtml(it.embed)}" title="${escapeHtml(it.title || LIB_SITES[it.site] || '')}" loading="lazy" allowfullscreen allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"></iframe>`;
}
function libFoot(it, buttons) {
  const who = it.private ? '🔒 ' + tk('library.onlyMe') : it.by ? tk('library.from', { name: it.by }) : '';
  return `<div class="lib-foot">${buttons}<span class="flex-1"></span><small>${escapeHtml(who)}</small>${it.mine ? `<button type="button" class="lib-link" data-lib-edit="${it.id}" aria-label="${escapeHtml(tk('common.edit') + ': ' + (it.title || it.url))}">${escapeHtml(tk('common.edit'))}</button>` : ''}</div>`;
}
function libBtn(act, it, label) { return `<button type="button" class="lib-btn" data-lib-act="${act}" data-lib-id="${it.id}">${escapeHtml(label)}</button>`; }
function libTag(t) { return t ? `<span class="lib-tag">${escapeHtml(t)}</span>` : ''; }
function libCard(it) {
  if (it.kind === 'prompt') return `<article class="lib-card" data-lib-card="${it.id}"><h4>${escapeHtml(it.title)} ${libTag(it.category)}</h4><p class="lib-prompt">${escapeHtml(it.text)}</p>
    ${libFoot(it, libBtn('copy', it, tk('library.copy')) + libBtn('claude', it, tk('library.openClaude')))}</article>`;
  if (it.kind === 'video') {
    const site = LIB_SITES[it.site] || '';
    return `<article class="lib-card" data-lib-card="${it.id}"><h4>${escapeHtml(it.title || site)} ${libTag(site)}${libTag(it.category)}</h4>
    ${it.embed ? `<div class="lib-video is-${escapeHtml(it.site)}">${libPlayer(it)}</div>` : `<p class="lib-hint">${escapeHtml(tk('library.noPreview'))}</p>`}
    ${it.notes ? `<p class="lib-notes">${escapeHtml(it.notes)}</p>` : ''}${libFoot(it, libBtn('open', it, tk('library.openIn', { site })))}</article>`;
  }
  if (it.kind === 'book') return `<article class="lib-card" data-lib-card="${it.id}"><h4>${escapeHtml(it.title)} ${libTag(it.author)}</h4>${it.notes ? `<p class="lib-notes">${escapeHtml(it.notes)}</p>` : ''}${libFoot(it, '')}</article>`;
  const when = [libTryDate(it.start), libTryDate(it.end)].filter(Boolean).join(' – ');
  const acts = (it.mine && it.status === 'interest' ? libBtn('start', it, tk('library.start')) : '') + (it.mine && it.status === 'doing' ? libBtn('finish', it, tk('library.finish')) : '') + (it.url ? libBtn('open', it, tk('library.open')) : '');
  return `<article class="lib-card" data-lib-card="${it.id}"><h4>${escapeHtml(it.title)} ${libTag(it.entity)}</h4>${when ? `<p class="lib-hint">📅 ${escapeHtml(when)}</p>` : ''}
    ${it.status === 'doing' ? `<div class="lib-progress"><progress max="100" value="${Number(it.progress) || 0}" aria-label="${escapeHtml(tk('library.progress'))}"></progress><span>${Number(it.progress) || 0} %</span></div>` : ''}
    ${it.notes ? `<p class="lib-notes">${escapeHtml(it.notes)}</p>` : ''}${libFoot(it, acts)}</article>`;
}

/* ---------- Page ---------- */
function libMatches(it) {
  if (it.kind !== libTab || (libCategory && it.category !== libCategory)) return false;
  const hay = gsNorm([it.title, it.text, it.category, it.notes, it.entity, it.author, it.by].join(' '));
  return gsNorm(libQuery).split(/\s+/).every(w => hay.includes(w));
}
// Draws only the changed cards, so a video that is playing goes on while another entry changes
function libGrid(el, list) {
  const old = {};
  el.querySelectorAll(':scope > [data-lib-card]').forEach(c => { old[c.dataset.libCard] = c; });
  el.replaceChildren(...list.map(it => {
    const html = libCard(it), was = old[it.id];
    if (was && was._html === html) return was;
    const box = document.createElement('div');
    box.innerHTML = html;
    const c = box.firstElementChild;
    c._html = html;
    return c;
  }));
}
function libRender(root) {
  root.innerHTML = `<div class="px-4 sm:px-6 pt-4 pb-3 border-b border-ink/10 flex items-center justify-between gap-2"><h2 class="font-head text-lg">${escapeHtml(tk('library.title'))}</h2><button type="button" class="px-3 py-1.5 rounded-lg bg-pine text-white text-xs font-medium hover:bg-pine/90 transition whitespace-nowrap" data-lib-new></button></div><div class="lib-page">
    <div class="lib-tabs" role="tablist" aria-label="${escapeHtml(tk('library.title'))}">${LIB_TABS.map(t => `<button type="button" role="tab" id="libTab_${t.id}" aria-controls="libList" data-lib-tab="${t.id}">${t.icon} ${escapeHtml(tk(`library.tab.${t.id}`))}</button>`).join('')}</div>
    <div class="lib-bar"><input type="search" class="fz-in" data-lib-search autocomplete="off" placeholder="${escapeHtml(tk('library.search'))}" aria-label="${escapeHtml(tk('library.search'))}" /><select class="fz-in lib-filter" data-lib-category aria-label="${escapeHtml(tk('library.category'))}"></select></div>
    <div id="libList" role="tabpanel"></div></div>`;
  libRenderList(root);
}
function libRenderList(root) {
  if (!root.querySelector('#libList')) { libRender(root); return; }
  root.querySelectorAll('[data-lib-tab]').forEach(b => {
    const on = b.dataset.libTab === libTab;
    b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
  });
  root.querySelector('[data-lib-new]').textContent = tk(`library.new.${libTab}`);
  const box = root.querySelector('#libList'), sel = root.querySelector('[data-lib-category]');
  box.setAttribute('aria-labelledby', 'libTab_' + libTab);
  if (!libItems) {
    sel.classList.add('hidden');
    box.innerHTML = `<p class="lib-hint">${escapeHtml(tk(libFailed ? 'library.err.load' : 'library.loading'))}</p>${libFailed ? `<button type="button" class="lib-btn" data-lib-retry>${escapeHtml(tk('library.retry'))}</button>` : ''}`;
    return;
  }
  const cats = [...new Set(libItems.filter(i => i.kind === libTab && i.category).map(i => i.category))].sort((a, b) => a.localeCompare(b));
  if (!cats.includes(libCategory)) libCategory = '';
  sel.classList.toggle('hidden', !cats.length);
  sel.innerHTML = `<option value="">${escapeHtml(tk('library.allCategories'))}</option>` + cats.map(c => `<option${c === libCategory ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('');
  const list = libItems.filter(libMatches), none = (key) => `<p class="lib-hint">${escapeHtml(tk(key))}</p>`;
  const searching = !!(libQuery.trim() || libCategory);
  // the containers stay as long as the tab stays, see libGrid
  const shape = libTab + '|' + PINN_I18N.language.locale;
  if (box.dataset.shape !== shape) {
    box.dataset.shape = shape;
    box.innerHTML = libTab === 'training'
      ? `<div class="lib-two"><section><h3 class="lib-h">${escapeHtml(tk('library.doing'))}</h3><div data-lib-part="doing"></div></section><section><h3 class="lib-h">${escapeHtml(tk('library.interest'))}</h3><div data-lib-part="interest"></div></section></div><section><h3 class="lib-h">${escapeHtml(tk('library.done'))}</h3><div data-lib-part="done"></div></section>`
      : `<div class="lib-grid is-${libTab}" data-lib-part=""></div>`;
    box.querySelectorAll('[data-lib-part]').forEach(p => p.insertAdjacentHTML('afterend', '<div data-lib-none></div>'));
  }
  box.querySelectorAll('[data-lib-part]').forEach(p => {
    const part = list.filter(i => !p.dataset.libPart || i.status === p.dataset.libPart);
    libGrid(p, part);
    p.nextElementSibling.innerHTML = part.length ? '' : none(searching ? 'library.noHits' : p.dataset.libPart ? 'library.empty.' + p.dataset.libPart : 'library.empty.' + libTab);
  });
}

/* ---------- Editor ---------- */
function libArea(id, label, value, rows, max) { return `<div class="fz-field"><label class="fz-lbl" for="${id}">${escapeHtml(label)}</label><textarea id="${id}" class="fz-in" rows="${rows}" maxlength="${max}">${escapeHtml(value || '')}</textarea></div>`; }
function libEditor(it) {
  const kind = it ? it.kind : libTab, v = it || { status: 'interest' }, opt = ` (${tk('common.optional')})`;
  const title = fzIn('libTitle', tk('library.f.title') + (kind === 'video' ? opt : ''), v.title, { max: 160 });
  const cat = fzIn('libCategory', tk('library.category') + opt, v.category, { max: 40 });
  const url = fzIn('libUrl', tk('library.f.url') + (kind === 'training' ? opt : ''), v.url, { type: 'url', mode: 'url', max: 2000, ph: kind === 'video' ? 'https://www.tiktok.com/…' : 'https://' });
  const notes = libArea('libNotes', tk('library.f.notes') + opt, v.notes, 3, 2000);
  const fields = kind === 'book' ? title + fzIn('libAuthor', tk('library.f.author') + opt, v.author, { max: 120 }) + notes
    : kind === 'prompt' ? title + libArea('libText', tk('library.f.prompt'), v.text, 8, 20000) + cat
    : kind === 'video' ? url + title + cat + notes
      : title + fzSel('libStatus', tk('library.f.status'), [['doing', tk('library.doing')], ['interest', tk('library.interest')], ['done', tk('library.done')]], v.status)
        + fzIn('libEntity', tk('library.f.entity') + opt, v.entity, { max: 120 }) + url
        + `<div class="lib-dates">${fzIn('libStart', tk('library.f.start'), v.start, { type: 'date' })}${fzIn('libEnd', tk('library.f.end'), v.end, { type: 'date' })}</div>`
        + `<div class="fz-field" id="libProgressWrap"><label class="fz-lbl" for="libProgress">${escapeHtml(tk('library.progress'))} <output id="libProgressOut"></output></label><input id="libProgress" type="range" min="0" max="100" step="5" value="${Number(v.progress) || 0}" class="lib-range" /></div>` + notes;
  fzOpenModal(`<h3 class="font-head text-lg mb-4 pr-6">${escapeHtml(tk((it ? 'library.edit.' : 'library.new.') + kind))}</h3><form id="libForm" novalidate>${fields}
    <label class="flex items-center gap-2 text-sm mb-3"><input id="libPrivate" type="checkbox"${v.private ? ' checked' : ''} />🔒 ${escapeHtml(tk('library.onlyMe'))}</label>
    <p id="libError" class="hidden text-xs text-red-500 mb-2" role="alert"></p>
    <div class="flex items-center gap-2 mt-4">${it ? `<button type="button" id="libDel" class="px-3 py-2 rounded-lg border border-red-300 text-sm text-red-500">${escapeHtml(tk('common.delete'))}</button>` : ''}<span class="flex-1"></span>
    <button type="submit" id="libSave" class="px-4 py-2 rounded-lg bg-pine text-white text-sm font-medium">${escapeHtml(tk('common.save'))}</button></div></form>`, (body) => {
    if (kind === 'training') {
      const sync = () => { body.querySelector('#libProgressWrap').classList.toggle('hidden', fzVal('libStatus') !== 'doing'); body.querySelector('#libProgressOut').textContent = fzVal('libProgress') + ' %'; };
      body.querySelector('#libStatus').addEventListener('change', sync);
      body.querySelector('#libProgress').addEventListener('input', sync);
      sync();
    }
    body.querySelector('#libForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = body.querySelector('#libSave');
      btn.disabled = true;
      const data = { title: fzVal('libTitle'), text: fzVal('libText'), category: fzVal('libCategory'), url: fzVal('libUrl'), notes: fzVal('libNotes'), status: fzVal('libStatus'), entity: fzVal('libEntity'), author: fzVal('libAuthor'), start: fzVal('libStart'), end: fzVal('libEnd'), progress: Number(fzVal('libProgress')) || 0 };
      try {
        const saved = await libStore({ id: it ? it.id : '', kind, private: fzChecked('libPrivate'), data });
        fzCloseModal();
        finShowToast(tk('library.saved'));
        if (kind === 'training' && saved.status === 'done' && v.status !== 'done') libOfferWin(saved);
      } catch (err) { fzShowErr('libError', libErr(err)); }
      btn.disabled = false;
    });
    const del = body.querySelector('#libDel');
    if (del) del.addEventListener('click', async () => { if (await libDelete(it)) fzCloseModal(); });
    setTimeout(() => { const f = body.querySelector('input,textarea'); if (f) f.focus(); }, 50);
  });
}
// A finished training may become a little win (add-on "wins", only if it is on)
function libOfferWin(it) { if (window.pinnAddon.has('wins.offer')) window.pinnAddon.call('wins.offer', { text: tk('library.winText', { title: it.title }), category: 'learning' }); }
async function libStatus(it, status) {
  try { const saved = await libStore({ id: it.id, private: it.private, data: Object.assign({}, it, { status }) }); if (status === 'done') libOfferWin(saved); }
  catch (e) { finShowToast(libErr(e), true); }
}
function libSetTab(root, id) { libTab = id; libQuery = ''; libCategory = ''; root.querySelector('[data-lib-search]').value = ''; libRenderList(root); }
function libWire(root) {
  root.addEventListener('input', (e) => { if (e.target.matches('[data-lib-search]')) { libQuery = e.target.value; libRenderList(root); } });
  root.addEventListener('change', (e) => { if (e.target.matches('[data-lib-category]')) { libCategory = e.target.value; libRenderList(root); } });
  root.addEventListener('keydown', (e) => {
    if (!e.target.matches('[data-lib-tab]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = LIB_TABS.findIndex(t => t.id === libTab), n = LIB_TABS.length;
    libSetTab(root, LIB_TABS[(i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n].id);
    root.querySelector('#libTab_' + libTab).focus();
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.libTab) { libSetTab(root, b.dataset.libTab); return; }
    if ('libNew' in b.dataset) { if (libItems) libEditor(null); return; }
    if ('libRetry' in b.dataset) { libLoad(); return; }
    const it = (libItems || []).find(x => x.id === (b.dataset.libEdit || b.dataset.libId));
    if (!it) return;
    if (b.dataset.libEdit) { libEditor(it); return; }
    const act = b.dataset.libAct;
    if (act === 'copy') { if (await libCopy(it.text)) finShowToast(tk('common.copied')); }
    else if (act === 'claude') libOpenClaude(it);
    else if (act === 'open') libOpenUrl(it.url);
    else if (act === 'start') libStatus(it, 'doing');
    else if (act === 'finish') libStatus(it, 'done');
  });
}

(function libRegister() {
  if (!window.pinnAddon || typeof window.pinnAddon.register !== 'function') return;
  window.pinnAddon.register({
    id: 'library',
    view: {
      label: () => tk('library.title'),
      show: (sec) => {
        let root = sec.querySelector('.lib-root');
        if (!root) { root = document.createElement('div'); root.className = 'lib-root'; sec.appendChild(root); libWire(root); }
        libRenderList(root);
        libLoad();
      },
      // no video goes on playing on another page
      hide: (sec) => { const l = sec && sec.querySelector('#libList'); if (l) { l.innerHTML = ''; delete l.dataset.shape; } },
    },
    ready: () => { if (!isCurrentUserGuest()) libLoad(); },
    search: (words) => (libItems || []).filter(i => { const h = gsNorm([i.title, i.text, i.category, i.notes, i.entity, i.author].join(' ')); return words.every(w => h.includes(w)); }).slice(0, 8)
      .map(i => ({ icon: LIB_TABS.find(t => t.id === i.kind).icon, title: i.title || i.url, sub: tk(`library.tab.${i.kind}`), hay: [i.title, i.text, i.category, i.notes, i.entity, i.author].join(' '),
        run: () => { libTab = i.kind; libQuery = i.title || ''; libCategory = ''; setView('library'); const s = document.querySelector('[data-lib-search]'); if (s) s.value = libQuery; } })),
    help: { icon: '📚', title: () => tk('library.title'), quick: () => tk('library.help.quick'), detail: () => tk('library.help.detail') },
    exportLabels: { library_items: () => tk('library.title') },
  });
})();

// Marks this file as loaded
(window.PINN_PARTS = window.PINN_PARTS || []).push('library');
