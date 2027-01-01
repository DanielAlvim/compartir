/* pinn. – photos of the offers (js/shopimages.js, since 2.6.0; server pb_hooks/pinn-shopimages.js, look css/diary.css)
   Shopping → "Foto das promoções" (since 2.7.0): "Add photos" or Ctrl+V, look at them, publish; below them the gallery of the family.
   A photo keeps the list it was put on before 2.7.0, it is only not shown any more. The products are never touched.
   Classic script, no build step; shares the global scope with the other files. */
let siImages = [], siFor = '', siAt = 0;   // pictures, the family they belong to, last time asked

function siFamily() { const u = currentUser(); return (u && !isCurrentUserGuest() && u.family) || ''; }
function siWhen(i) {
  const p = (typeof familyProfiles !== 'undefined' && familyProfiles.find(x => x.id === i.owner)) || null;
  return [taskDayLabel(isoDate(new Date(i.at.replace(' ', 'T')))), p && p.username].filter(Boolean).join(' · ');
}
function siUrl(id) { return '/api/pinn/shopping/images/file?id=' + encodeURIComponent(id); }
// The gallery, or the number on the Shopping menu (called by renderShoppingList); asks the server again when the last answer is older than half a minute
function siDraw() {
  const box = document.getElementById('shoppingImages'), fam = siFamily();
  if (siFor !== fam) { siFor = fam; siImages = []; siAt = 0; }
  const on = !!fam && shoppingPhotos, key = on ? [sysLocale(), isoDate(new Date())].concat(siImages.map(i => i.id + siWhen(i))).join('|') : '';
  if (box.dataset.key !== key) {   // drawn again only when something changed: the pictures do not flicker
    box.dataset.key = key;
    box.innerHTML = !on ? '' : `<button type="button" class="si-add">${SHOP_ICON('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>')}${escapeHtml(tk('shop.img.add'))}</button>${matchMedia('(pointer: fine)').matches ? `<span class="si-hint">${escapeHtml(tk('shop.img.paste'))}</span>` : ''}
      ${siImages.length ? `<ul class="si-grid">${siImages.map(i => `<li><button type="button" class="pic-thumb" data-si="${i.id}" aria-label="${escapeHtml(tk('pic.open') + ': ' + siWhen(i))}"><img alt="" data-pic-src="${siUrl(i.id)}"></button><span>${escapeHtml(siWhen(i))}</span></li>`).join('')}</ul>` : `<p class="si-none">${escapeHtml(tk('shop.noPhotos'))}</p>`}`;
    picFill(box);
  }
  if (fam && currentView === 'lists' && Date.now() - siAt > 30000) siLoad();
}
async function siLoad() {
  const fam = siFamily(); siAt = Date.now();
  try {
    const r = await apiFetch('/api/pinn/shopping/images'); if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); if (fam !== siFamily()) return;
    siImages = j.images; siFor = fam;
  } catch (e) { return; }   // offline: what is there stays, the next look asks again
  if (currentView === 'lists') renderShoppingList();
}
// Look at them first, then publish. The same ID for every try: a picture that had arrived is not stored twice.
async function siPreview(files) {
  if (!siFamily()) return;
  const pics = [];
  for (const f of files) { try { pics.push({ ...await picShrink(f), client: picNewId() }); } catch (e) { finShowToast(tk('pic.bad'), true); } }
  if (!pics.length) return;
  fzOpenModal2(`<h3 class="font-head text-lg mb-3 pr-6">${escapeHtml(tk('shop.img.add'))}</h3><div class="si-pre${pics.length > 1 ? ' is-many' : ''}">${pics.map(p => `<img class="si-big" alt="${escapeHtml(tk('shop.img.preview'))}" src="${p.url}">`).join('')}</div><p id="siErr" class="dy-msg hidden" role="alert"></p>
    <div class="dy-two"><button type="button" class="dy-side" id="siCancel">${escapeHtml(tk('common.cancel'))}</button><button type="button" class="dy-side is-full" id="siSend">${escapeHtml(tk('shop.img.publish'))}</button></div>`, (body) => {
    const send = body.querySelector('#siSend');
    body.querySelector('#siCancel').onclick = fzCloseModal2;
    send.onclick = async () => {
      send.disabled = true; send.textContent = tk('shop.img.sending'); body.querySelector('#siErr').classList.add('hidden');
      while (pics.length) {
        const d = new FormData(); d.append('list', SHOPPING_ALL); d.append('client', pics[0].client); d.append('image', pics[0].blob, 'imagem.jpg');
        let j = {}, ok = false, off = false;
        try { const r = await apiFetch('/api/pinn/shopping/images', { method: 'POST', body: d, signal: AbortSignal.timeout(60000) }); ok = r.ok; j = await r.json().catch(() => ({})); } catch (e) { off = true; }
        if (ok && j.image) {
          siImages = [j.image].concat(siImages.filter(i => i.id !== j.image.id));
          pics.shift(); body.querySelector('.si-pre img')?.remove();
          if (currentView === 'lists') siDraw();
          continue;
        }
        const why = tk(off ? 'shop.img.errNet' : j.code === 'full' ? 'shop.img.errFull' : j.code === 'image' ? 'pic.bad' : 'shop.img.errSave');
        if (!send.isConnected) { finShowToast(why, true); return; }
        send.disabled = false; send.textContent = tk('shop.img.publish'); fzShowErr('siErr', why);
        return;
      }
      if (send.isConnected) fzCloseModal2();
      finShowToast(tk('shop.img.done'));
    };
  });
}
function siOpen(id) {
  const i = siImages.find(x => x.id === id);
  if (!i) return;
  fzOpenModal2(`<h3 class="font-head text-lg mb-3 pr-6">${escapeHtml(siWhen(i))}</h3><button type="button" class="pic-big" data-pic="${siUrl(id)}" aria-label="${escapeHtml(tk('pic.open'))}"><img class="si-big" alt="${escapeHtml(tk('pic.title'))}" data-pic-src="${siUrl(id)}"></button>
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
  if (t) siOpen(t.dataset.si); else if (e.target.closest('.si-add')) picChoose(f => siPreview([...f]), true);
});
// A screenshot from the clipboard while the gallery is open (Ctrl+V)
document.addEventListener('paste', (e) => {
  if (currentView !== 'lists' || !shoppingPhotos || !document.getElementById('fzModal2').classList.contains('hidden')) return;
  const f = [...((e.clipboardData && e.clipboardData.files) || [])].filter(x => /^image\//.test(x.type));
  if (f.length) { e.preventDefault(); siPreview(f); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && currentView === 'lists') siLoad(); });

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('shopimages');
