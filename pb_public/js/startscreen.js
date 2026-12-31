/* pinn. – start screen of Compartir (js/startscreen.js, since 2.3.1; markup src/parts/startscreen.html, look css/startscreen.css)
   Covers the app from the first moment until bootApp() has built the first page, so nobody sees or taps an unfinished page.
   - Animation: img/start.webm (VP9 with transparency, 480 px, 60 pictures a second). The first picture is part of the page. The
     animation is only fetched after the page has loaded, or at once when the service worker already keeps it on the device.
     With "reduce motion", or in a browser that cannot show it, the picture stays.
   - The screen stays until the server answers (startOnline) and the data of the family has come from it (bootApp). The app never opens
     with the data kept on the device, also not without internet: nobody works with an old state.
   Texts in Portuguese: they are needed before the language files are there. */
const START_TEXT = 'A conectar à base de dados…';
const START_OFFLINE = 'Sem ligação à internet. O Compartir abre assim que ela voltar.';
const START_FILE = '/img/start.webm';
let startUrl = null;          // Promise of the address of the animation (one download for both places)
let startSlowTimers = [];

function startVideoUrl() {
  if (!startUrl) startUrl = fetch(START_FILE).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(b => URL.createObjectURL(b));
  return startUrl;
}
// Safari plays the file, but shows black instead of transparent: the picture stays there
function startCanPlay() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return !!window.chrome || /Firefox|Chrome|Edg/.test(navigator.userAgent);
}
async function startAnimate(box) {
  if (!box || box.querySelector('video') || !startCanPlay()) return;
  const v = document.createElement('video');
  v.muted = true; v.loop = true; v.playsInline = true; v.disablePictureInPicture = true;
  v.addEventListener('playing', () => box.classList.add('is-playing'), { once: true });
  box.appendChild(v);
  try { v.src = await startVideoUrl(); await v.play(); } catch (e) { v.remove(); box.classList.remove('is-playing'); }
}
function startSay(text, retry) {
  document.getElementById('startText').textContent = text;
  document.getElementById('startNote').classList.toggle('hidden', !!retry);
  document.getElementById('startRetry').classList.toggle('hidden', !retry);
}
// Only the answer of the server itself counts, not a waiting page of the hosting service
async function startPing() {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
  if (navigator.onLine === false) { clearTimeout(t); return false; }
  try { const r = await fetch('/api/health', { cache: 'no-store', signal: stop.signal }); return r.ok && (await r.json()).code === 200; } catch (e) { return false; } finally { clearTimeout(t); }
}
// Resolves when the server answers – however long it takes
async function startOnline() {
  while (!(await startPing())) {
    if (navigator.onLine === false) startSay(START_OFFLINE); else if (document.getElementById('startText').textContent === START_OFFLINE) startSay(START_TEXT);
    await new Promise(r => { const t = setTimeout(r, 1500); window.addEventListener('online', () => { clearTimeout(t); r(); }, { once: true }); });
  }
  startSay(START_TEXT);
}
// Somebody has just signed in
function startAgain() { startSay('A abrir o Compartir…'); }
// The first page stands: uncover it
function startDone() {
  startSlowTimers.forEach(clearTimeout);
  const el = document.getElementById('startScreen');
  el.classList.add('is-done');
  setTimeout(() => { el.classList.add('is-gone'); el.querySelectorAll('video').forEach(v => { v.pause(); v.remove(); }); }, 200);
}
// The server answers, but the data does not come: say so, try again by itself or with the button
function startFailed() {
  startSlowTimers.forEach(clearTimeout);
  startSay('Não foi possível ligar. Verifique a internet e tente novamente.', true);
  setTimeout(() => location.reload(), 20000);
}
(function () {
  startSlowTimers = [
    setTimeout(() => { startSay('Ainda a conectar. Pode esperar ou tentar novamente.', true); }, 75000),
  ];
  document.getElementById('startRetry').addEventListener('click', () => location.reload());
  const login = document.getElementById('loginScreen');
  const go = () => { startAnimate(document.querySelector('#startScreen .start-anim')); if (!login.classList.contains('hidden')) startAnimate(login.querySelector('.start-anim')); };
  // the animation above the sign-in only runs while the sign-in is shown
  new MutationObserver(() => {
    const box = login.querySelector('.start-anim');
    if (!login.classList.contains('hidden')) startAnimate(box); else { box.querySelectorAll('video').forEach(v => { v.pause(); v.remove(); }); box.classList.remove('is-playing'); }
  }).observe(login, { attributes: true, attributeFilter: ['class'] });
  if ((navigator.serviceWorker && navigator.serviceWorker.controller) || document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
})();

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('startscreen');
