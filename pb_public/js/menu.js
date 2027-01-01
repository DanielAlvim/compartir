/* pinn. – the Menu, start page of Compartir (js/menu.js, since 2.3.0; markup src/parts/pages/menu.html, look css/menu.css)
   Replaces the side menu, the bar at the bottom and the tiles of the overview. The view ID stays "overview".
   - One button per page: the core pages stand in the markup, pages of add-ons come in through paMountNav (js/extensions.js).
     Photo pb_public/img/menu/<id>.webp (Unsplash licence) and icon (Microsoft Fluent System Icons, MIT); a page without a photo
     shows its own symbol large.
   - Fixed: these 14 buttons in this order and no others (since 2.6.0); they always fit without scrolling (css/menu.css).
     Pages without a button keep working (search, links, messages), nothing of them is deleted.
   - Numbers: open tasks that are due, contract deadlines; add-ons bring their own number (pinnAddon.badge).
   Classic script, no build step; shares the global scope with the other files. */
const MENU_ORDER = ['calendar', 'tasks', 'board', 'lists', 'finance', 'chat', 'health', 'habits', 'mental', 'home', 'alarm', 'vehicles', 'recipes', 'sos'];
const MENU_ICONS = {
  habits: '<path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z"/>',
  mental: '<path fill-rule="evenodd" d="M6.5 2h11A2.5 2.5 0 0 1 20 4.5v15a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2m5.5 14.5 3.9-3.8a2.45 2.45 0 0 0-3.46-3.46l-.44.43-.44-.43a2.45 2.45 0 0 0-3.46 3.46z"/>',
  tasks: '<path d="M3 6.25C3 4.45 4.46 3 6.25 3h11.5C19.55 3 21 4.46 21 6.25v11.5c0 1.8-1.46 3.25-3.25 3.25H6.25A3.25 3.25 0 0 1 3 17.75zm9.5 3c0 .41.34.75.75.75h3.5a.75.75 0 0 0 0-1.5h-3.5a.75.75 0 0 0-.75.75m.75 4.75a.75.75 0 1 0 0 1.5h3.5a.75.75 0 1 0 0-1.5zm-2.47-5.22a.75.75 0 1 0-1.06-1.06L8.25 9.19l-.47-.47a.75.75 0 0 0-1.06 1.06l1 1c.3.3.77.3 1.06 0zm0 4.44a.75.75 0 0 0-1.06 0l-1.47 1.47-.47-.47a.75.75 0 0 0-1.06 1.06l1 1c.3.3.77.3 1.06 0l2-2c.3-.3.3-.77 0-1.06"/>',
  lists: '<path d="M2.5 4.25c0-.41.34-.75.75-.75h.56c.95 0 1.52.64 1.84 1.23.22.4.38.86.5 1.27h12.6c.83 0 1.43.8 1.2 1.6L18.12 14a2.75 2.75 0 0 1-2.64 2H9.53a2.75 2.75 0 0 1-2.65-2.02l-.76-2.78-1.26-4.24v-.01c-.16-.57-.3-1.1-.52-1.5C4.13 5.07 3.96 5 3.8 5h-.56a.75.75 0 0 1-.75-.75M9 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4m7 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4"/>',
  calendar: '<path d="M21 8.5v9.25c0 1.8-1.46 3.25-3.25 3.25H6.25A3.25 3.25 0 0 1 3 17.75V8.5zM7.25 15a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5M12 15a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5m-4.75-4.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5m4.75 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5m4.75 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5m1-7.5C19.55 3 21 4.46 21 6.25V7H3v-.75C3 4.45 4.46 3 6.25 3z"/>',
  chat: '<path d="M12 2a10 10 0 1 1-4.64 18.86l-4.3 1.12a.85.85 0 0 1-1.03-1.04l1.11-4.29A10 10 0 0 1 12 2m1.25 11h-4.6a.75.75 0 0 0 0 1.5h4.7a.75.75 0 0 0 0-1.5zm2-3.5h-6.6a.75.75 0 0 0 0 1.5h6.7a.75.75 0 0 0 0-1.5z"/>',
  board: '<path d="m21.07 7.76-4.83-4.83a2.75 2.75 0 0 0-4.4.72L9.4 8.52a.8.8 0 0 1-.42.37L4.8 10.33a1.25 1.25 0 0 0-.48 2.07l3.1 3.1L3 19.94V21h1.06l4.44-4.44 3.1 3.1c.66.66 1.77.4 2.07-.47l1.44-4.17q.1-.28.37-.42l4.87-2.44a2.75 2.75 0 0 0 .72-4.4"/>',
  pantry: '<path d="M13.4 2.51a3.8 3.8 0 0 0-2.8 0l-2.2.9L18 7.12l3.37-1.3q-.21-.17-.46-.28zM22 7.2l-9.25 3.58v10.92q.33-.07.66-.2l7.5-3.04c.66-.27 1.09-.91 1.09-1.62zM11.25 21.7V10.77L2 7.19v9.64c0 .71.43 1.35 1.1 1.62l7.5 3.04q.31.13.65.2M2.63 5.83 12 9.45l3.92-1.52-9.55-3.7L3.1 5.54q-.25.1-.46.28"/>',
  recipes: '<path d="M3.74 2.82a.88.88 0 0 1 1.76.06v4.5a.62.62 0 1 0 1.25 0V2.74a.75.75 0 0 1 1.5 0v4.62a.62.62 0 1 0 1.25 0V2.88a.88.88 0 0 1 1.76-.06c.04.6.24 3.55.24 5.18a4 4 0 0 1-1.7 3.27c-.2.15-.26.31-.25.4.12 1.87.45 7.01.45 7.83a2.5 2.5 0 0 1-5 0c0-.82.33-5.96.45-7.84.01-.08-.04-.24-.26-.4A4 4 0 0 1 3.5 8c0-1.63.2-4.57.24-5.18M13 7.75A5.75 5.75 0 0 1 18.75 2c.41 0 .75.34.75.75v8.5c0 .32.1 1.9.22 3.64l.01.08c.13 1.91.27 3.99.27 4.53a2.5 2.5 0 0 1-5 0c0-.52.13-2.61.25-4.54l.17-2.6.03-.36h-.7c-.97 0-1.75-.78-1.75-1.75z"/>',
  finance: '<path d="M3 5v12.75C3 19.55 4.46 21 6.25 21h12c1.8 0 3.25-1.46 3.25-3.25v-8.5A3.25 3.25 0 0 0 19 6.09v-.84C19 4.01 18 3 16.75 3H5.25c-1.16 0-2.11.88-2.24 2zm2.25 1a.75.75 0 0 1 0-1.5h11.5c.41 0 .75.34.75.75V6zm11 7h2a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5"/>',
  home: '<path d="M13.45 2.53c-.84-.7-2.06-.7-2.9 0L3.8 8.23c-.5.43-.8 1.05-.8 1.72v9.3c0 .97.78 1.75 1.75 1.75h3c.97 0 1.75-.78 1.75-1.75v-4c0-.68.54-1.23 1.22-1.25h2.56c.68.02 1.22.57 1.22 1.25v4c0 .97.78 1.75 1.75 1.75h3c.97 0 1.75-.78 1.75-1.75v-9.3c0-.67-.3-1.3-.8-1.72z"/>',
  vehicles: '<path d="M15.8 3c1.49 0 2.79 1.01 3.15 2.46L19.34 7h.91c.38 0 .7.28.74.65l.01.1c0 .38-.28.7-.65.74l-.1.01h-.54l.21.83c.65.4 1.08 1.1 1.08 1.92v8.5c0 .96-.78 1.75-1.75 1.75h-1.5c-.97 0-1.75-.79-1.75-1.75V18.5H8v1.25c0 .96-.78 1.75-1.75 1.75h-1.5C3.78 21.5 3 20.7 3 19.75v-8.5c0-.81.43-1.53 1.08-1.92l.2-.83h-.53a.75.75 0 0 1-.74-.65L3 7.75c0-.38.28-.7.65-.74l.1-.01h.91l.39-1.54A3.25 3.25 0 0 1 8.2 3zM6.5 18.5h-2v1.25c0 .13.11.25.25.25h1.5c.14 0 .25-.12.25-.25zm13 0h-2v1.25c0 .13.11.25.25.25h1.5c.14 0 .25-.12.25-.25zM13.75 14h-3.6a.75.75 0 0 0 0 1.5h3.7a.75.75 0 0 0-.1-1.5M17 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2M7 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2m8.8-7.5H8.2c-.8 0-1.5.55-1.7 1.33L5.71 9H18.3l-.8-3.18c-.19-.77-.89-1.32-1.7-1.32"/>',
  health: '<path d="M12.82 5.58 12 6.4l-.82-.82a5.38 5.38 0 0 0-8.93 5.44L2.5 11h3.24l1.43-3a1.75 1.75 0 0 1 3.15-.03l1.95 3.91 1.56-2.15a1.75 1.75 0 0 1 2.74-.13l1.22 1.4h3.71q.13 0 .25.02a5.37 5.37 0 0 0-8.93-5.44m-1.35 15.5L4.89 14.5h1.96c.68 0 1.3-.39 1.58-1l.36-.76 1.64 3.3a1.75 1.75 0 0 0 2.99.23l1.96-2.71.3.34c.34.38.82.6 1.32.6h2.11l-6.58 6.58c-.3.29-.77.29-1.06 0M8.74 8c.29 0 .55.16.68.41l2.7 5.4 2.52-3.5a.75.75 0 0 1 1.17-.05L17.34 12h3.91a.75.75 0 0 1 0 1.5H17a.8.8 0 0 1-.56-.26l-1.13-1.29-2.7 3.74a.75.75 0 0 1-1.28-.1l-2.56-5.13-1.23 2.61a.8.8 0 0 1-.68.43H2.75a.75.75 0 0 1 0-1.5h3.63l1.7-3.57A.8.8 0 0 1 8.73 8"/>',
  family: '<path d="M14.75 10c.97 0 1.75.78 1.75 1.75v4.75a4.5 4.5 0 0 1-9 0v-4.75c0-.97.79-1.75 1.75-1.75zm-7.62 0q-.54.64-.62 1.53v4.97q0 1.29.52 2.36Q6.55 19 6 19a4 4 0 0 1-4-4v-3.25c0-.92.7-1.67 1.6-1.74l.15-.01zm9.74 0h3.38c.97 0 1.75.78 1.75 1.75V15a4 4 0 0 1-5.03 3.87q.45-.95.53-2.06v-5.06q-.02-1.02-.63-1.75M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6m6.5 1a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5m-13 0a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5"/>',
  sos: '<path d="m10.43 19.92 3.56-1.5a2 2 0 0 1-3.56 1.5M15.86 2.1a11.7 11.7 0 0 1 4.68 4.4A11.7 11.7 0 0 1 22 12.72a.75.75 0 0 1-1.5-.04q.07-3.15-1.26-5.46a10 10 0 0 0-4.1-3.82.75.75 0 1 1 .72-1.32M6.71 6.52a5.8 5.8 0 0 1 7.6 2.74l.1.21 1.29 2.9 1.7 1.46q.13.11.26.33l.06.11c.28.63 0 1.37-.64 1.65L6.76 20.49A1.25 1.25 0 0 1 5 19.35V17l-1.24-2.79a5.8 5.8 0 0 1 2.95-7.7m8.91-.83q1.46.8 2.32 2.3t.82 3.14a.75.75 0 1 1-1.5-.03q.04-1.22-.62-2.37a4.4 4.4 0 0 0-1.73-1.72.75.75 0 0 1 .71-1.32"/>'
};

function menuId(btn) { return btn.dataset.menu || btn.dataset.view || 'sos'; }
function menuTab(id) { return ALL_MENU_TABS.find(t => t.id === id); }
function menuSvg(id) { return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${MENU_ICONS[id]}</svg>`; }
// Icon of a page: ours, otherwise the symbol of the add-on
function menuIconHtml(id) {
  if (MENU_ICONS[id]) return menuSvg(id);
  const emoji = String((menuTab(id) || {}).icon || '🧩'), name = symName(emoji);
  return name ? wxIcon(name) : escapeHtml(emoji);
}

/* ---------- Order ---------- */
function menuSort() {
  const grid = document.getElementById('menuGrid'), now = [...grid.querySelectorAll('.menu-tile')];
  now.forEach(b => b.classList.toggle('menu-off', !MENU_ORDER.includes(menuId(b))));
  const want = now.slice().sort((a, b) => MENU_ORDER.indexOf(menuId(a)) - MENU_ORDER.indexOf(menuId(b)));
  if (want.some((b, i) => b !== now[i])) want.forEach(b => grid.appendChild(b));
}

/* ---------- Drawing ---------- */
// Buttons came or went, rights or texts changed
function menuRefresh() {
  document.querySelectorAll('#menuGrid .menu-tile:not(.menu-sos)').forEach(b => {
    const id = menuId(b);
    if (!MENU_ORDER.includes(id) || b.querySelector('.menu-pic')) return;
    b.insertAdjacentHTML('afterbegin', `<span class="menu-pic" aria-hidden="true"><img src="img/menu/${id === 'mental' ? 'wins' : id}.webp" width="360" height="240" alt=""></span>`
      + `<span class="menu-ico" aria-hidden="true" data-keep-emoji>${menuIconHtml(id)}</span>`);
  });
  document.querySelector('[data-menu="health"]').classList.toggle('hidden', !isViewAllowed('family'));
  document.getElementById('menuSosBtn').classList.toggle('hidden', !sosEnabled());
  menuSort();
  menuRender();
}
// Number of a page of the core on its button (add-ons: paApplyBadge)
function menuBadge(view, n) {
  const btn = document.querySelector('#menuGrid .nav-item[data-view="' + view + '"]');
  let el = btn.querySelector('.pw-nav-badge');
  if (!el) { el = document.createElement('span'); el.className = 'pw-nav-badge'; btn.appendChild(el); }
  el.textContent = n > 99 ? '99+' : String(n);
  el.classList.toggle('hidden', !n);
}
function menuTasksDue() {
  if (typeof mlsHidden === 'function' && mlsHidden('tasks')) return 0;
  const today = isoDate(new Date());
  return deriveTasks().filter(t => !t.done && t.dueDate && t.dueDate <= today).length;
}
// Numbers, members, temperature: called whenever data changes
function menuRender() {
  if (currentView !== 'overview' || !familyRecordId) return;
  menuBadge('tasks', menuTasksDue());
  document.getElementById('menuMembers').innerHTML = isCurrentUserGuest() ? '' : members.map(m => `
    <button type="button" class="menu-member${sosActiveFor(m.id) ? ' is-sos' : ''}" data-mid="${escapeHtml(m.id)}">
      <span class="menu-ava" style="border-color:${memberBorderColor(m)}">${memberAvatarInnerHTML(m)}</span><span class="menu-name">${escapeHtml(memberLabel(m))}</span>
    </button>`).join('');
  const w = document.getElementById('menuWeather'), on = !!weatherData && weatherData.temp != null;
  w.classList.toggle('hidden', !on);
  if (on) {
    w.innerHTML = `${weatherIconForCode(weatherData.code)}<span>${escapeHtml(tDeg(weatherData.temp))}</span>`;
    w.setAttribute('aria-label', tk('app.weather') + ' ' + tDeg(weatherData.temp));
  }
  menuSosPaint();
}
// The SOS button: asks first, like the one on the family page (js/family.js famSosPress)
function menuSosPaint() {
  const b = document.getElementById('menuSosBtn');
  b.disabled = famSosSending;
  b.setAttribute('aria-label', 'SOS – ' + famSosLabel());
  document.getElementById('menuSosPic').innerHTML = menuSvg('sos');
  document.getElementById('menuSosLabel').textContent = 'SOS';
}

/* ---------- Header: on the Menu the name of the family, elsewhere the door and the title of the page ---------- */
function menuOnView() {
  vzSync();   // microphones (js/speech.js)
  const home = currentView === 'overview';
  document.body.classList.toggle('on-menu', home);
  document.getElementById('menuView').classList.toggle('hidden', !home);
  menuTitle();
}
function menuTitle() {
  const v = currentView === 'household' ? 'tasks' : currentView;
  const health = v === 'family' && famTab === 'health', tab = v === 'family' && !health && document.querySelector('.fam-tab-btn[data-famtab="' + famTab + '"]');
  document.getElementById('familySection').classList.toggle('is-health', health);
  menuDoorLabel();
  document.getElementById('pageTitle').textContent = health ? paCall('health.pageTitle') || tk('nav.health') : tab ? tab.textContent : v === 'settings' ? tk('nav.settings') : (v === 'lists' && shoppingTitle()) || (menuTab(v) || {}).label || '';
}

/* ---------- The door (since 2.7.0): one step back. In a window or a level inside a page to the level before, on a page that belongs to
   another page to that one, otherwise to the Menu. The levels are the ones of the back button of the phone (js/returnkey.js). ---------- */
const MENU_PARENTS = { wins: 'mental', diary: 'mental' };
// "Back" buttons that pages draw themselves: one in sight = one level
const MENU_BACKS = '#recipeDetailBackBtn, #fzScroll [data-fzact="back"], .chat-back, #famScroll :is([data-hgact="back"], [data-ghact="back"], [data-famact="back"])';
function menuBackButton() { return [...document.querySelectorAll(MENU_BACKS)].find(b => b.getClientRects().length) || null; }
function menuDoor() {
  if (ztPopups().length || ztInside()) ztStep();
  else setView(MENU_PARENTS[currentView] || 'overview');
}
function menuDoorLabel() {
  const text = tk(ztPopups().length || ztInside() || MENU_PARENTS[currentView] ? 'cal.back' : 'nav.overview'), door = document.getElementById('homeDoorBtn'), t = door.querySelector('.hd-t');
  if (t.textContent !== text) { t.textContent = text; door.setAttribute('aria-label', text); }
}

document.getElementById('menuGrid').addEventListener('click', (e) => {
  const b = e.target.closest('.menu-tile');
  if (!b) return;
  if (b.id === 'menuSosBtn') { famSosPress(); return; }
  if (b.dataset.menu === 'health') { setView('family'); famSetTab('health'); }
}, true);
document.getElementById('menuMembers').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mid]');
  if (b) ofsTap(b.dataset.mid);
});
document.getElementById('menuLogoutBtn').addEventListener('click', () => { if (confirm(tk('kid.logOutQ'))) logout(); });
document.getElementById('menuWeather').addEventListener('click', () => wxOpen('home'));

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('menu');
