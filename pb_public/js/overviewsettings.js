/* pinn. – Settings → Overview (js/overviewsettings.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: the birthday options (renderOverviewSettings)
   and saving them with the personal design (saveOverviewPrefs), plus the manual contact sync for birthdays. */

/* ---------- Settings → Overview ---------- */
function renderOverviewSettings() {
  const resetHidden = document.getElementById('resetHiddenBirthdaysBtn');
  if (resetHidden) {
    const n = overviewBdayHidden ? overviewBdayHidden.size : 0;
    resetHidden.disabled = !n;
    resetHidden.classList.toggle('opacity-40', !n);
    resetHidden.textContent = n ? tk('settings.birthdays.showHidden', { n }) : tk('settings.birthdays.noneHidden');
  }
  renderBirthdaySettingsStatus();
  kzRenderSettings();
}
function renderBirthdaySettingsStatus() {
  const el = document.getElementById('birthdaySyncStatus');
  if (!el) return;
  if (isCurrentUserGuest()) { el.textContent = ''; return; }
  if (!birthdayData.loaded) { el.textContent = tk('common.notLoadedYet'); return; }
  if (!birthdayData.configured) { el.textContent = tk('settings.birthdays.noAccount'); return; }
  const n = birthdayData.list.length;
  const stand = birthdayData.revision ? new Date(birthdayData.revision).toLocaleString(PINN_I18N.language.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const q = birthdayData.sources || {};
  const parts = [];
  if (q.apple) parts.push(`iCloud ${birthdayData.count.apple}`);
  if (q.google) parts.push(`Google ${birthdayData.count.google}`);
  let text = tk('settings.birthdays.contacts', { n }) + (parts.length ? ' (' + parts.join(', ') + ')' : '') +
    (stand ? ' · ' + tk('settings.birthdays.asOf', { date: stand }) : '') + ' · ' + tk('settings.birthdays.daily');
  if (birthdayData.error) text += ' · ' + tk('settings.birthdays.lastSyncFailed', { error: birthdayData.error });
  el.textContent = text;
}
function saveOverviewPrefs() {
  renderOverviewSettings();
  savePersonalDesign();
  refreshOverviewTiles();
}
document.getElementById('resetHiddenBirthdaysBtn').addEventListener('click', () => {
  overviewBdayHidden = new Set();
  saveOverviewPrefs();
});
document.getElementById('refreshBirthdaysBtn').addEventListener('click', async () => {
  const btn = document.getElementById('refreshBirthdaysBtn');
  const status = document.getElementById('birthdaySyncStatus');
  if (!navigator.onLine) { status.textContent = tk('common.noConnectionLater'); return; }
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = tk('settings.birthdays.syncing');
  try {
    const res = await apiFetch('/api/pinn/birthdays/refresh', { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    if (res.status === 404) {
      status.textContent = tk('settings.birthdays.hookMissing');
    } else if (!res.ok) {
      status.textContent = body.error || tk('settings.birthdays.syncFailed', { status: res.status });
    } else {
      birthdayData = normalizeBirthdayData(body);
      birthdayLastFetch = Date.now();
      writeBirthdayCache();
      renderBirthdaySettingsStatus();
      refreshOverviewTiles();
    }
  } catch (e) {
    status.textContent = tk('common.noConnectionLater');
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('overviewsettings');
