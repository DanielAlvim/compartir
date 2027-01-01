/* pinn. – pictures of the shopping lists (js/shopimages.js, since 2.6.0; server pb_hooks/pinn-shopimages.js, look css/diary.css)
   Photos and screenshots on a list: "Attach image" or Ctrl+V, look at it, choose the list, publish. The general list shows the pictures of
   every shop with its name – the same file, nothing is copied. The products are never touched.
   Classic script, no build step; shares the global scope with the other files. */
let siImages = [], siFor = '', siAt = 0;   // pictures, the family they belong to, last time asked

function siFamily() { const u = currentUser(); return (u && !isCurrentUserGuest() && u.family) || ''; }
function siHome(img) { return getShoppingList(img.list) ? img.list : SHOPPING_ALL; }   // the list was deleted: the picture stays on the general list
function siListName(id) { const l = id === SHOPPING_ALL ? null : getShoppingList(id); return l ? l.name || '' : tk('shop.allShops'); }
function siUrl(id) { return '/api/pinn/shopping/images/file?id=' + encodeURIComponent(id); }
// The strip on the open list (called by renderShoppingList); asks the server again when the last answer is older than half a minute
function siDraw() {
  const box = document.getElementById('shoppingImages'), fam = siFamily(), here = currentShoppingListId || (currentShoppingPlanTaskId === SHOPPING_ALL ? SHOPPING_ALL : '');
  if (siFor !== fam) { siFor = fam; siImages = []; siAt = 0; }
  box.classList.toggle('hidden', !fam || !here);
  if (!fam || !here) { box.innerHTML = ''; box.dataset.key = ''; return; }
  const all = here === SHOPPING_ALL, list = siImages.filter(i => all || siHome(i) === here), key = [here, sysLocale()].concat(list.map(i => i.id + siListName(siHome(i)))).join('|');
  if (box.dataset.key !== key) {   // drawn again only when something changed: the pictures do not flicker while ticking products
    box.dataset.key = key;
    box.innerHTML = `<button type="button" class="si-add">📎 ${escapeHtml(tk('shop.img.add'))}</button>${matchMedia('(pointer: fine)').matches ? `<span class="si-hint">${escapeHtml(tk('shop.img.paste'))}</span>` : ''}
      ${list.length ? `<ul class="si-row">${list.map(i => `<li><button type="button" class="pic-thumb" data-si="${i.id}" aria-label="${escapeHtml(tk('shop.img.open', { list: siListName(siHome(i)) }))}"><img alt="" data-pic-src="${siUrl(i.id)}"></button>${all ? `<span>${escapeHtml(siListName(siHome(i)))}</span>` : ''}</li>`).join('')}</ul>` : ''}`;
    picFill(box);
  }
  if (Date.now() - siAt > 30000) siLoad();
}
async function siLoad() {
  const fam = siFamily(); siAt = Date.now();
  try {
    const r = await apiFetch('/api/pinn/shopping/images'); if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); if (fam !== siFamily()) return;
    siImages = j.images; siFor = fam;
  } catch (e) { return; }   // offline: what is there stays, the next look asks again
  if (currentView === 'lists') siDraw();
}
// Look at it first, choose the list, then publish. The same ID for every try: a picture that had arrived is not stored twice.
async function siPreview(file) {
  if (!siFamily()) return;
  let pic; try { pic = await picShrink(file); } catch (e) { finShowToast(tk('pic.bad'), true); return; }
  const client = picNewId(), here = currentShoppingListId || SHOPPING_ALL, lists = [SHOPPING_ALL].concat(allShoppingLists().filter(l => l.id !== SHOPPING_MEAL_LIST_ID || !shoppingMealListHidden()).map(l => l.id));
  fzOpenModal2(`<h3 class="font-head text-lg mb-3 pr-6">${escapeHtml(tk('shop.img.add'))}</h3><img class="si-big" alt="${escapeHtml(tk('shop.img.preview'))}" src="${pic.url}">
    ${fzSel('siList', tk('shop.img.to'), lists.map(id => [id, siListName(id)]), here)}<p id="siErr" class="dy-msg hidden" role="alert"></p>
    <div class="dy-two"><button type="button" class="dy-side" id="siCancel">${escapeHtml(tk('common.cancel'))}</button><button type="button" class="dy-side is-full" id="siSend">${escapeHtml(tk('shop.img.publish'))}</button></div>`, (body) => {
    const send = body.querySelector('#siSend');
    body.querySelector('#siCancel').onclick = fzCloseModal2;
    send.onclick = async () => {
      const d = new FormData(); d.append('list', body.querySelector('#siList').value); d.append('client', client); d.append('image', pic.blob, 'imagem.jpg');
      send.disabled = true; send.textContent = tk('shop.img.sending'); body.querySelector('#siErr').classList.add('hidden');
      let j = {}, ok = false, off = false;
      try { const r = await apiFetch('/api/pinn/shopping/images', { method: 'POST', body: d, signal: AbortSignal.timeout(60000) }); ok = r.ok; j = await r.json().catch(() => ({})); } catch (e) { off = true; }
      if (ok && j.image) {
        siImages = [j.image].concat(siImages.filter(i => i.id !== j.image.id));
        if (send.isConnected) fzCloseModal2();
        finShowToast(tk('shop.img.done')); if (currentView === 'lists') siDraw();
        return;
      }
      const why = tk(off ? 'shop.img.errNet' : j.code === 'full' ? 'shop.img.errFull' : j.code === 'image' ? 'pic.bad' : 'shop.img.errSave');
      if (!send.isConnected) { finShowToast(why, true); return; }
      send.disabled = false; send.textContent = tk('shop.img.publish'); fzShowErr('siErr', why);
    };
  });
}
function siOpen(id) {
  const i = siImages.find(x => x.id === id);
  if (!i) return;
  fzOpenModal2(`<h3 class="font-head text-lg mb-3 pr-6">${escapeHtml(siListName(siHome(i)))}</h3><button type="button" class="pic-big" data-pic="${siUrl(id)}" aria-label="${escapeHtml(tk('pic.open'))}"><img class="si-big" alt="${escapeHtml(tk('pic.title'))}" data-pic-src="${siUrl(id)}"></button>
    <div class="dy-two">${i.canDelete ? `<button type="button" class="dy-side is-red" id="siDel">${escapeHtml(tk('common.delete'))}</button>` : ''}<button type="button" class="dy-side" id="siClose">${escapeHtml(tk('common.close'))}</button></div>`, (body) => {
    picFill(body);
    body.querySelector('#siClose').onclick = fzCloseModal2;
    if (i.canDelete) body.querySelector('#siDel').onclick = async (e) => {
      if (!confirm(tk('shop.img.deleteQ'))) return;
      e.target.disabled = true;
      try {
        const r = await apiFetch('/api/pinn/shopping/images/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
        if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
      } catch (err) { e.target.disabled = false; finShowToast(tk('shop.img.errDelete'), true); return; }
      siImages = siImages.filter(x => x.id !== id); fzCloseModal2(); siDraw();
    };
  });
}
document.getElementById('shoppingImages').addEventListener('click', (e) => {
  const t = e.target.closest('[data-si]');
  if (t) siOpen(t.dataset.si); else if (e.target.closest('.si-add')) picChoose(f => siPreview(f[0]), false);
});
// A screenshot from the clipboard while a list is open (Ctrl+V)
document.addEventListener('paste', (e) => {
  if (currentView !== 'lists' || !document.getElementById('shoppingImages').checkVisibility() || !document.getElementById('fzModal2').classList.contains('hidden')) return;
  const f = [...((e.clipboardData && e.clipboardData.files) || [])].find(x => /^image\//.test(x.type));
  if (f) { e.preventDefault(); siPreview(f); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && currentView === 'lists') siLoad(); });

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('shopimages');
