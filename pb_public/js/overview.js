/* pinn. – Overview: tiles & grid (js/overview.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: the overview tiles (OVERVIEW_TILES, default order, personal order/visibility), which tiles can appear
   (overviewTileAvailable, visibleOverviewTiles), building the grid for phone, iPad and computer (applyOverviewLayout) and
   refreshOverviewTiles. The single tiles are in js/familytile.js, js/weathertile.js and js/birthdays.js. */

/* ==========================================================
   Overview: personally adjustable tiles
   ----------------------------------------------------------
   Order and visibility per profile (stored with the personal design, i.e.
   across devices and sent later when offline). Large tiles: calendar, meals, tasks.
   Small tiles: weather (3 days), shortcuts (since 1.150.0), birthdays (iCloud and Google contacts, pb_hooks/birthdays.pb.js)
   Since 1.180.0 the tile "Security" (Home Assistant groups) comes from the add-on "security" (same tile id, saved place kept).
   - Phone / iPad portrait: all visible tiles one below the other in the chosen order.
   - iPad landscape / computer: calendar over the full height on the left (or right, if another large
     tile comes before it), all other tiles next to it one below the other.
   ========================================================== */
const OVERVIEW_TILES = [
  { id: 'today', icon: '☀️', get label() { return tk('common.today'); }, get hint() { return tk('overview.tileHint.today'); }, big: false },
  { id: 'weather', icon: '🌤️', get label() { return tk('overview.tile.weather'); }, get hint() { return tk('overview.tileHint.weather'); }, big: false },
  { id: 'birthdays', icon: '🎂', get label() { return tk('overview.tile.birthdays'); }, get hint() { return tk('overview.tileHint.birthdays'); }, big: false },
  { id: 'family', get icon() { return PINN_I18N.famIcon(); }, get label() { return tk('overview.tile.members'); }, get hint() { return tk('overview.tileHint.members'); }, big: false },
  { id: 'shortcuts', icon: '⚡', get label() { return tk('overview.tile.shortcuts'); }, get hint() { return tk('overview.tileHint.shortcuts'); }, big: false },
  { id: 'contracts', icon: '📄', get label() { return tk('overview.tile.contracts'); }, get hint() { return tk('overview.tileHint.contracts'); }, big: false },
  { id: 'calendar', icon: '📅', get label() { return tk('overview.tile.calendar'); }, get hint() { return tk('overview.tileHint.calendar'); }, big: true },
  { id: 'meals', icon: '🍽️', get label() { return tk('overview.tile.meals'); }, get hint() { return tk('overview.tileHint.meals'); }, big: true },
  { id: 'tasks', icon: '✅', get label() { return tk('overview.tile.tasks'); }, get hint() { return tk('overview.tileHint.tasks'); }, big: true },
  // 'sicherheit' (Security) comes from the add-on "security" since 1.180.0 - it adds itself at the end of the default order
];
const OVERVIEW_DEFAULT_ORDER = OVERVIEW_TILES.map(t => t.id);
const OVERVIEW_SECTION_IDS = {
  today: 'todayTileSection',
  calendar: 'calendarSection', meals: 'recipeSection', tasks: 'taskSection',
  weather: 'weatherTileSection', birthdays: 'birthdayTileSection', contracts: 'contractTileSection',
  family: 'familyTileSection', shortcuts: 'shortcutsTileSection',
};
const OVERVIEW_BDAY_DAY_OPTIONS = [7, 14, 30, 60];
let overviewOrder = OVERVIEW_DEFAULT_ORDER.slice();
let overviewHidden = [];
let overviewBdayDays = 14;
let overviewBdayOnlyUpcoming = true;
// Birthdays hidden by swiping (short keys, stored personally). "var": may be read before this line
var overviewBdayHidden = new Set();
// Contract deadlines hidden by swiping on the overview (key per contract and date, since 1.118)
var overviewVtHidden = new Set();
function overviewTile(id) { return OVERVIEW_TILES.find(t => t.id === id); }
function overviewSection(id) { return document.getElementById(OVERVIEW_SECTION_IDS[id]); }

function applyOverviewPrefs(w) {
  const known = OVERVIEW_DEFAULT_ORDER;
  // tiles of add-ons ("<add-on>.<tile>", or the old id of a tile that left the core, e.g. "pinnwand" since 1.172.0) are kept even
  // before the add-on registered them or while it is switched off (js/extensions.js) - their place and "hidden" stay
  const keep = id => known.includes(id) || /^[a-z][a-z0-9]{1,23}(\.[a-z][a-z0-9]{0,20})?$/.test(String(id));
  const order = Array.isArray(w.ovOrder) ? w.ovOrder.filter((id, i, a) => keep(id) && a.indexOf(id) === i) : [];
  // Sort tiles added later into their default position
  known.forEach(id => {
    if (!order.includes(id)) order.splice(Math.min(known.indexOf(id), order.length), 0, id);
  });
  overviewOrder = order;
  overviewHidden = Array.isArray(w.ovHidden) ? w.ovHidden.filter((id, i, a) => keep(id) && a.indexOf(id) === i) : [];
  if (overviewHidden.length >= known.length) overviewHidden = [];
  overviewBdayDays = OVERVIEW_BDAY_DAY_OPTIONS.includes(w.ovBdayDays) ? w.ovBdayDays : 14;
  overviewBdayOnlyUpcoming = typeof w.ovBdayOnlyUpcoming === 'boolean' ? w.ovBdayOnlyUpcoming : true;
  overviewBdayHidden = bdayUnpackHidden(w.ovBdayHidden);
  overviewVtHidden = bdayUnpackHidden(w.ovVtHidden);
  // Apps of the shortcuts tile (js/shortcuts.js, since 1.150.0)
  try { kzApplyPrefs(w.ovShortcuts, w.ovShortcutsSet === true); kzApplyLayout({ phone: w.ovShortcutsRowsPhone, tablet: w.ovShortcutsRowsTablet }); } catch (e) { /* file not loaded yet */ }
}

// Menus/areas whose lock hides a tile (js/menulock.js, since 1.168.0)
const OVERVIEW_LOCK_KEYS = {
  calendar: 'calendar', meals: 'recipes', tasks: 'tasks', birthdays: 'family', contracts: ['finance', 'finance:contracts'],
  family: ['family', 'family:location'],
};
// Can the tile appear at all right now (regardless of the setting)?
function overviewTileAvailable(id) {
  if (typeof paIsAddonTile === 'function' && paIsAddonTile(id)) return typeof paTileAvailable === 'function' && paTileAvailable(id); // tile of an add-on (since 1.172.0 also with its old id, e.g. "pinnwand")
  if (!overviewTile(id)) return false; // a remembered tile of an add-on that is not there (switched off)
  if (typeof mlsHidden === 'function' && mlsHidden(OVERVIEW_LOCK_KEYS[id])) return false;
  if (id === 'today') return isMobile() && (todayTileCan('calendar') || todayTileCan('tasks'));   // bigger screens show both next to each other
  if (id === 'calendar') return !isCalendarHiddenForGuest();
  if (id === 'birthdays') {
    if (isCurrentUserGuest()) return false;
    if (overviewBdayOnlyUpcoming) return visibleUpcomingBirthdays(overviewBdayDays).length > 0;
  }
  if (id === 'contracts') {
    // Only if a cancellation deadline or reminder is coming up
    try { return !isCurrentUserGuest() && isViewAllowed('finance') && !!finance && vtTileList().length > 0; } catch (e) { return false; }
  }
  if (id === 'family') return !isCurrentUserGuest() && members.length > 0;
  // Apps chosen under Settings → Shortcuts are usable, or none chosen yet (then the tile offers the selection)
  if (id === 'shortcuts') { try { return kzTileAvailable(); } catch (e) { return false; } }
  return true;
}
// Tile "Today" (phone): the next appointments of the coming week and the open tasks that are due
function todayTileCan(what) {
  if (typeof mlsHidden === 'function' && mlsHidden(what)) return false;
  return what === 'calendar' ? !isCalendarHiddenForGuest() : isViewAllowed(what);
}
// { events, tasks }: running and coming appointments up to 7 days ahead, tasks due today or earlier
function todayTileData(evs, tasks, today, time, last) {
  return {
    events: evs.filter(e => e.date >= today && e.date <= last && !(e.date === today && e.time && !e.fullDayFiller && (e.endTime || e.time) < time))
      .sort((a, b) => (a.date + (a.fullDayFiller ? '' : a.time || '')).localeCompare(b.date + (b.fullDayFiller ? '' : b.time || ''))),
    tasks: tasks.filter(t => !t.done && t.dueDate && t.dueDate <= today),
  };
}
function renderTodayTile() {
  const body = document.getElementById('todayTileBody');
  if (!body) return;
  const now = new Date(), today = isoDate(now), week = new Date(now);
  week.setDate(week.getDate() + 6);
  const d = todayTileData(todayTileCan('calendar') ? events.filter(e => isEventVisibleAsCalendarEntry(e) && !isMinorCalEvent(e)) : [],
    todayTileCan('tasks') ? deriveTasks() : [], today, pad2(now.getHours()) + ':' + pad2(now.getMinutes()), isoDate(week));
  const when = e => {
    const t = e.time && !e.fullDayFiller ? e.time : '';
    return e.date === today ? t || tk('cal.allDay') : new Date(e.date + 'T00:00:00').toLocaleDateString(sysLocale(), { weekday: 'short' }).replace('.', '') + (t ? ' ' + t : '');
  };
  const row = (attr, color, lead, title) => `<button type="button" class="ov-today-row" ${attr}><i style="background:${escapeHtml(color)}"></i><span class="ov-today-when">${escapeHtml(lead)}</span><span class="ov-today-what">${escapeHtml(title)}</span></button>`;
  const more = (n, view) => (n > 0 ? `<button type="button" class="ov-today-more" data-today-view="${view}">+${n}</button>` : '');
  body.innerHTML = d.events.slice(0, 3).map(e => row(`data-today-day="${escapeHtml(e.date)}"`, pastelDeep(colorForCalendarEvent(e)), when(e), e.title)).join('') + more(d.events.length - 3, 'calendar')
    + d.tasks.slice(0, 3).map(t => row('data-today-view="tasks"', (assigneesForTask(t)[0] || {}).color || 'var(--c-pine)', '✓ ' + (t.dueDate < today ? new Date(t.dueDate + 'T00:00:00').toLocaleDateString(sysLocale(), { day: 'numeric', month: 'numeric' }) : tk('common.today')), i18nT(t.title))).join('') + more(d.tasks.length - 3, 'tasks')
    || `<p class="ov-today-free">${escapeHtml(tk('overview.todayFree'))}</p>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#todayTileBody button');
  if (!b) return;
  if (b.dataset.todayDay) jumpToDayView(b.dataset.todayDay); else setView(b.dataset.todayView);
});

// Data changed (weather, tasks, contracts, members …): numbers, members and temperature of the Menu.
// The tiles of the former overview are not drawn any more (since 2.3.0).
function refreshOverviewTiles() {
  try { menuRender(); } catch (e) { /* app not fully built yet */ }
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('overview');
