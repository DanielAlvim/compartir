/* pinn. – choosing, shrinking and showing private pictures (js/pictures.js, since 2.6.0; styles css/diary.css)
   Used by the emotional diary (js/diary.js) and the pictures of the shopping lists (js/shopimages.js). The pictures are protected on the
   server: they are fetched with the sign-in of the person and only live in the memory of this page.
   Classic script, no build step; shares the global scope with the other files. */
const picCache = new Map();   // address -> Promise of a blob address

// An ID of the app for something new: sent twice it is stored once (crypto.randomUUID needs https, this works on a home network too)
function picNewId() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); }
// File -> { blob, url } as a JPEG of at most 1600 px; throws if it is no picture this device can read
async function picShrink(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('no picture');
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  const blob = await compressImageDataUrl(data);
  return { blob, url: URL.createObjectURL(blob) };
}
function picLoad(src) {
  if (!picCache.has(src)) {
    const p = apiFetch(src).then(async r => { if (!r.ok) throw new Error('HTTP ' + r.status); return URL.createObjectURL(await r.blob()); });
    picCache.set(src, p);
    p.catch(() => picCache.delete(src));   // the next look tries again
  }
  return picCache.get(src);
}
function picForget() { picCache.forEach(p => p.then(u => URL.revokeObjectURL(u), () => 0)); picCache.clear(); }
// Small picture as a button; picFill() puts the pictures in
function picThumbHtml(src, label) { return `<button type="button" class="pic-thumb" data-pic="${escapeHtml(src)}" aria-label="${escapeHtml(label)}"><img alt="" data-pic-src="${escapeHtml(src)}"></button>`; }
function picFill(root) {
  root.querySelectorAll('img[data-pic-src]').forEach(async img => {
    const src = img.dataset.picSrc; img.removeAttribute('data-pic-src');
    try { img.src = await picLoad(src); } catch (e) { img.closest('.pic-thumb, .pic-big').classList.add('is-gone'); img.alt = tk('pic.notLoaded'); }
  });
}
// Full size above everything; a tap, the x, Escape or the back button closes it
function picOpen(url) {
  const box = document.createElement('div');
  box.className = 'fixed inset-0 pic-view';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', tk('pic.title'));
  box.innerHTML = `<button type="button" class="pic-close" aria-label="${escapeHtml(tk('common.close'))}">×</button><img alt="${escapeHtml(tk('pic.title'))}">`;
  box.querySelector('img').src = url;
  box.addEventListener('click', () => box.remove());
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); box.remove(); } });
  document.body.appendChild(box);
  box.querySelector('button').focus();
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('[data-pic]');
  if (!b) return;
  try { picOpen(await picLoad(b.dataset.pic)); } catch (err) { finShowToast(tk('pic.notLoaded'), true); }
});
// Camera (phones) or gallery/files; onFiles gets the files, nothing when the person goes back
function picChoose(onFiles, multiple) {
  const ask = (camera) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = !!multiple && !camera; i.className = 'hidden'; i.id = 'picInput';
    if (camera) i.setAttribute('capture', 'environment');
    document.getElementById('picInput')?.remove();
    document.body.appendChild(i);   // some phones forget an input that is not on the page while the camera is open
    i.addEventListener('change', () => { const f = [...i.files]; i.remove(); if (f.length) onFiles(f); });
    i.click();
  };
  if (!matchMedia('(pointer: coarse)').matches) return ask(false);
  const box = document.createElement('div');
  box.className = 'fixed inset-0 pic-ask';
  box.innerHTML = `<div class="pic-sheet"><h3 class="font-head text-lg">${escapeHtml(tk('pic.add'))}</h3><button type="button" data-cam="1">📷 ${escapeHtml(tk('pic.camera'))}</button><button type="button" data-cam="">🖼️ ${escapeHtml(tk('pic.gallery'))}</button><button type="button" data-tk="common.cancel">${escapeHtml(tk('common.cancel'))}</button></div>`;
  box.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b || e.target === box) box.remove();
    if (b && b.dataset.cam !== undefined) ask(!!b.dataset.cam);
  });
  document.body.appendChild(box);
  box.querySelector('button').focus();
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('pictures');
