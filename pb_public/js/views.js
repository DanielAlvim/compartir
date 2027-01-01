/* pinn. – Views & sidebar (js/views.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: switching the pages (setView),
   switching pages (setView – locked menus for guests, overview tiles, default list/calendar view, tasks | household),
   responsive mode (MOBILE_BREAKPOINT, isMobile, isPortraitOrientation, mobile overview tabs, updateResponsiveMode
   on resize/rotation) and swipe navigation in the calendar (attachSwipeNavigation).
   setView, isMobile and the other functions are called by the inline script and most files in js/ – only at
   runtime, never while loading. */

/* ==========================================================
   Views & sidebar
   ========================================================== */
function setView(view) {
  view = viewNew(view); // a former page ID (until 2.0.0) is still understood
  // Since 1.164.0 the account is part of the settings: "account" opens the settings at the top ("Logged in as")
  const settingsTop = view === 'account';
  if (settingsTop) view = 'settings';
  if (!isViewAllowed(view)) view = firstAllowedView(); // Guests: locked menus
  if (view === 'account') view = 'settings';
  try { if (typeof mlsCheck === 'function') mlsCheck(view); } catch (e) { /* menu lock (js/menulock.js): never block navigation by an error */ }
  const isNavigatingToNewView = view !== currentView;
  if (isNavigatingToNewView && (view === 'overview' || view === 'recipes')) {
    weekSliderNeedsAutoScroll = true;
  }
  currentView = view;
  try { if (typeof paCallAll === 'function') paCallAll('view.changed', view); } catch (e) { /* add-ons: e.g. the shopping notice hides on the lists page */ }
  if (typeof paEmit === 'function') paEmit('view.changed', view);   // event for pinnAddon.api(id).on (since 1.192.0)
  try { if (typeof setmOnView === 'function') setmOnView(view); } catch (e) { /* settings menu (js/settingsmenu.js, since 1.184.0) */ }
  try { if (typeof ztOnView === 'function') ztOnView(view); } catch (e) { /* back button (js/returnkey.js, since 1.184.0) */ }
  if (view !== 'overview') { expandedMealCardId = null; }
  const mainGrid = document.getElementById('mainGrid');
  const settingsView = document.getElementById('settingsView');
  const calendarSection = document.getElementById('calendarSection');
  const recipeSection = document.getElementById('recipeSection');
  const taskSection = document.getElementById('taskSection');
  const householdSection = document.getElementById('householdSection');
  const shoppingSection = document.getElementById('shoppingSection');
  const financeSection = document.getElementById('financeSection');
  const pantrySection = document.getElementById('pantrySection');
  const familySection = document.getElementById('familySection');
  const recipeControls = document.getElementById('recipeControls');
  const calendarModeToggle = document.getElementById('calendarModeToggle');

  const navView = view === 'household' ? 'tasks' : view === 'diary' ? 'mental' : view; // Household belongs to "Tasks", the diary to "Mental health"
  document.querySelectorAll('.nav-item').forEach(btn => {
    const active = btn.dataset.view === navView;
    btn.classList.toggle('is-on', active);
    if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    btn.classList.toggle('bg-white/10', active);
    btn.classList.toggle('border-mustard', active);
    btn.classList.toggle('border-transparent', !active);
  });
  menuOnView();

  const ownPage = dyOnView(view);   // mental health and the diary (js/diary.js)
  if (typeof abRenderBanner === 'function') try { abRenderBanner(); } catch (e) { /* not ready yet */ }

  // Pages of add-ons (js/extensions.js, since 1.171.0): the add-on draws its own page in its container
  const addonView = typeof paViewInfo === 'function' ? paViewInfo(view) : null;
  // a calendar page of an add-on (since 1.188.0) is built like "Events", with the bar of the add-on above the calendar
  const calHost = !!(addonView && typeof paIsCalendarView === 'function' && paIsCalendarView(view));
  if (typeof paHidePages === 'function') paHidePages(addonView && !calHost ? view : '');
  if (typeof paCalHostSync === 'function') paCalHostSync(view);
  if (ownPage) {
    mainGrid.classList.add('hidden');
    settingsView.classList.add('hidden');
    settingsView.classList.remove('flex', 'flex-col');
    famStopPolling();
    return;
  }
  if (addonView && !calHost) {
    mainGrid.classList.add('hidden');
    settingsView.classList.add('hidden');
    settingsView.classList.remove('flex', 'flex-col');
    famStopPolling();
    paShowPage(view);
    return;
  }

  if (view === 'overview') {   // the Menu (js/menu.js)
    mainGrid.classList.add('hidden');
    settingsView.classList.add('hidden');
    settingsView.classList.remove('flex', 'flex-col');
    famStopPolling();
    refreshOverviewTiles();
    return;
  }

  if (view === 'settings') {
    mainGrid.classList.add('hidden');
    settingsView.classList.remove('hidden');
    settingsView.classList.add('flex', 'flex-col');
    // Guests have no settings: they only see the "Logged in as" card
    settingsView.classList.toggle('set-account-only', !settingsFullAccess());
    if (settingsTop) { const sc = document.getElementById('settingsScroll'); if (sc) sc.scrollTop = 0; }
    renderSettings();
    return;
  }

  settingsView.classList.add('hidden');
  settingsView.classList.remove('flex', 'flex-col');
  mainGrid.classList.remove('hidden');
  mainGrid.style.gridTemplateRows = '';
  householdSection.classList.add('hidden');
  householdSection.classList.remove('flex');
  shoppingSection.classList.add('hidden');
  shoppingSection.classList.remove('flex');
  financeSection.classList.add('hidden');
  financeSection.classList.remove('flex');
  pantrySection.classList.add('hidden');
  pantrySection.classList.remove('flex');
  familySection.classList.add('hidden');
  familySection.classList.remove('flex');
  if (view !== 'family') famStopPolling();
  // Reset adjustments left over from the mobile overview scroll view before
  // another view (events/recipes/tasks) is built normally in the grid layout.
  mainGrid.classList.remove('flex', 'flex-col', 'overflow-y-auto');
  mainGrid.classList.add('grid');
  if (view !== 'overview') mainGrid.style.gridTemplateColumns = '';
  [calendarSection, taskSection, recipeSection].forEach(sec => {
    sec.style.order = '';
    sec.style.flex = '';
    sec.style.height = '';
    sec.style.gridColumn = '';
    sec.style.gridRow = '';
    sec.classList.remove('shrink-0', 'border-t', 'border-l');
  });
  // Overview tiles (weather, birthdays, cancellation deadlines, shortcuts …) only exist there.
  // Taken from OVERVIEW_SECTION_IDS, so a new small tile can never stay visible on other pages (fixed in 1.150.2).
  OVERVIEW_DEFAULT_ORDER.filter(id => !['calendar', 'meals', 'tasks'].includes(id)).map(id => OVERVIEW_SECTION_IDS[id]).forEach(id => {
    const sec = document.getElementById(id);
    sec.classList.add('hidden');
    sec.style.order = '';
    sec.style.flex = '';
    sec.style.gridColumn = '';
    sec.style.gridRow = '';
    sec.classList.remove('shrink-0', 'border-t', 'border-l');
  });
  taskSection.classList.add('border-l');

  if (view === 'calendar' || calHost) {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    calendarSection.classList.remove('hidden', 'border-r');
    recipeSection.classList.add('hidden');
    taskSection.classList.add('hidden');
    calendarModeToggle.classList.remove('hidden');
    calendarModeToggle.classList.add('flex');
    document.querySelectorAll('.calendar-only-mode').forEach(b => b.classList.remove('hidden'));
    // Opened from another page: always this month (since 2.6.0); after that switch freely between day/week/month/year. A way to one
    // day (jumpToDayView, gsJumpToDay) sets currentView itself, so it is not a new page here; neither is a redraw.
    // A calendar page of an add-on may ask for its own start view (view.calendarMode, since 1.190.0) - on every device.
    const hostMode = calHost && isNavigatingToNewView && typeof paCalHostMode === 'function' ? paCalHostMode(view) : '';
    if (isNavigatingToNewView) { calendarMode = hostMode || (calHost && !isMobile() ? calendarMode : calHost ? 'day' : 'month'); dayOffset = 0; weekOffset = 0; monthOffset = 0; yearOffset = 0; }
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === calendarMode));
  } else if (view === 'recipes') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    recipeSection.classList.remove('hidden');
    calendarSection.classList.add('hidden');
    taskSection.classList.add('hidden');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
  } else if (view === 'tasks') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    taskSection.classList.remove('hidden');
    calendarSection.classList.add('hidden');
    recipeSection.classList.add('hidden');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
  } else if (view === 'household') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    taskSection.classList.add('hidden');
    calendarSection.classList.add('hidden');
    recipeSection.classList.add('hidden');
    householdSection.classList.remove('hidden');
    householdSection.classList.add('flex');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
    renderHousehold();
  } else if (view === 'lists') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    taskSection.classList.add('hidden');
    calendarSection.classList.add('hidden');
    recipeSection.classList.add('hidden');
    shoppingSection.classList.remove('hidden');
    shoppingSection.classList.add('flex');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
    initShoppingListDatesIfEmpty();
    // When opening shopping, always start with its menu (since 2.7.0; links open the list right after) - but not when it is only
    // rebuilt (e.g. when rotating the phone): then the open list stays open.
    if (isNavigatingToNewView) {
      currentShoppingPlanTaskId = null;
      shoppingPhotos = false;
      listsTab = 'shopping';
      listsDetailId = null;
    }
    renderShoppingList();
  } else if (view === 'pantry') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    taskSection.classList.add('hidden');
    calendarSection.classList.add('hidden');
    recipeSection.classList.add('hidden');
    pantrySection.classList.remove('hidden');
    pantrySection.classList.add('flex');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
    renderPantry();
  } else if (view === 'finance') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    taskSection.classList.add('hidden');
    calendarSection.classList.add('hidden');
    recipeSection.classList.add('hidden');
    financeSection.classList.remove('hidden');
    financeSection.classList.add('flex');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
    if (isNavigatingToNewView) { finOffset = 0; finCategoryFilter = null; }
    renderFinance();
    loadExpenses();
  } else if (view === 'family') {
    mainGrid.classList.remove('lg:grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.1fr_0.8fr_0.8fr]', 'grid-cols-[1.3fr_1fr]', 'grid-cols-[1.3fr_minmax(0,1fr)]');
    mainGrid.classList.add('grid-cols-1');
    taskSection.classList.add('hidden');
    calendarSection.classList.add('hidden');
    recipeSection.classList.add('hidden');
    familySection.classList.remove('hidden');
    familySection.classList.add('flex');
    calendarModeToggle.classList.add('hidden');
    calendarModeToggle.classList.remove('flex');
    if (isNavigatingToNewView) paCall('location.resetView');
    renderFamily();
    if (famPollWanted()) famStartPolling(); else famStopPolling();
  }

  // Switch tasks | household (not in the overview)
  document.querySelectorAll('.task-kind-tabs .ls-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.taskKind === view);
    b.setAttribute('aria-selected', String(b.dataset.taskKind === view));
  });
  document.getElementById('taskKindTabsMain').classList.toggle('is-off', view !== 'tasks');
  recipeControls.classList.toggle('hidden', view !== 'recipes');
  recipeControls.classList.toggle('flex', view === 'recipes');
  document.getElementById('openRecipeModalBtn').classList.toggle('hidden', view !== 'recipes');
  document.getElementById('addMealOverviewBtn').classList.add('hidden');

  // When entering the overview or events, apply the default view chosen in the settings
  // (list/calendar) - separately for iPad/desktop and phone, and only if its
  // scope includes this view.
  const defaultViewMode = isMobile() ? defaultViewModeMobile : defaultViewModeDesktop;
  if (view === 'calendar' || calHost) {
    dayViewDisplayMode = defaultViewMode;
    if (typeof clnSyncModeBtn === 'function') clnSyncModeBtn();
  }

  renderCalendar();
  renderRecipesForCurrentView();
  renderTasks();
}
document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.view)));
document.getElementById('homeDoorBtn').addEventListener('click', () => menuDoor());
document.querySelectorAll('.task-kind-tabs .ls-tab').forEach(btn => btn.addEventListener('click', () => {
  if (btn.dataset.taskKind !== currentView) setView(btn.dataset.taskKind);
}));

/* ---------- Mobile mode (iPhone): responsive detection, calendar/recipe tabs, swipe navigation ---------- */
const MOBILE_BREAKPOINT = 768;
// Deliberately check the SHORTER side, not just the width: a phone in landscape is often wider than
// 768px (e.g. iPhone Pro Max ~930px) but stays small in height - the shorter side of a
// phone stays below the limit in EVERY orientation, an iPad is above it in both orientations.
function isMobile() { return Math.min(window.innerWidth, window.innerHeight) < MOBILE_BREAKPOINT; }
// For the iPad (isMobile() is false there): portrait should be stacked like on the phone, only
// landscape has enough width for the 2-column overview (calendar left, recipes/tasks right).
function isPortraitOrientation() { return window.innerHeight > window.innerWidth; }

// Orientation the page was built for. Set right away (before 1.148.1 it started empty, so the first resize after the
// start – e.g. when iOS shows the app again – rebuilt the page and closed a recipe that had just been opened again)
let lastKnownPortrait = isPortraitOrientation();
function updateResponsiveMode() {
  const wasMobile = document.body.classList.contains('mobile-mode');
  const nowMobile = isMobile();
  const nowPortrait = isPortraitOrientation();
  document.body.classList.toggle('mobile-mode', nowMobile);
  if (wasMobile === nowMobile && lastKnownPortrait === nowPortrait) return;
  lastKnownPortrait = nowPortrait;
  // When switching between mobile/wide OR when rotating (portrait/landscape, esp. iPad), rebuild the current
  // view so that e.g. the forced day/week view, the 2-column overview and the
  // calendar/recipe tabs apply correctly or disappear again.
  if (currentView !== 'settings' && familyRecordId) {
    // an opened recipe stays open (with servings and scroll position) – rotating the iPad while cooking
    let openRecipe = null;
    try { const snap = resumeSnapshot(); openRecipe = snap && snap.recipe ? snap.recipe : null; } catch (e) { openRecipe = null; }
    setView(currentView);
    if (openRecipe) { try { resumeOpenRecipe(openRecipe).catch(() => { /* recipe gone */ }); } catch (e) { /* ignore */ } }
  }
}
// Since 1.192.2: an on-screen keyboard must not rebuild the page. On Android an installed app (PWA) shrinks the
// window (innerHeight) when the keyboard opens; a tablet in landscape whose height is only just above 768 px then
// counted as a phone for a moment, setView() rebuilt the page, the input field was created anew and the keyboard
// closed at once. So a resize that only changes the height while a text field has the focus is not passed on.
// When the focus has left all fields, the mode is checked once more (a real change of the window is not lost).
let responsiveResizeTimer = null;
let responsiveLastWidth = window.innerWidth;
let responsiveSkipped = false;
function isTypingField(el) {
  if (!el || el === document.body) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'textarea') return true;
  if (tag !== 'input') return false;
  const type = String(el.type || 'text').toLowerCase();
  return ['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image', 'hidden'].indexOf(type) < 0;
}
function responsiveResizeCheck() {
  const width = window.innerWidth;
  const sameWidth = width === responsiveLastWidth;
  responsiveLastWidth = width;
  if (sameWidth && isTypingField(document.activeElement)) { responsiveSkipped = true; return; }
  responsiveSkipped = false;
  updateResponsiveMode();
}
window.addEventListener('resize', () => {
  clearTimeout(responsiveResizeTimer);
  responsiveResizeTimer = setTimeout(responsiveResizeCheck, 150);
});
// After the keyboard has gone (focus left the field; switching to the next field keeps the skip)
document.addEventListener('focusout', () => {
  if (!responsiveSkipped) return;
  setTimeout(() => {
    if (!responsiveSkipped || isTypingField(document.activeElement)) return;
    responsiveSkipped = false;
    updateResponsiveMode();
  }, 600);
});

function attachSwipeNavigation(el) {
  let startX = null, startY = null;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    startX = null; startY = null;
    // Swiping pages forward or back in every view (day, week, month, year)
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) document.getElementById('nextPeriod').click();
      else document.getElementById('prevPeriod').click();
      el.classList.remove('cal-swipe-l', 'cal-swipe-r');
      void el.offsetWidth;
      el.classList.add(dx < 0 ? 'cal-swipe-l' : 'cal-swipe-r');
    }
  }, { passive: true });
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('views');
