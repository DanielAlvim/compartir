/* pinn. – Overview tile: weather (js/weathertile.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: the weather tile (renderWeatherTile, daily forecast cache, day labels) and the header weather on iPad and computer
   (renderHeaderWeather). Loading the weather is in js/weather.js. */

/* ---------- Tile: weather (data from fetchWeather, Open-Meteo) ---------- */
// "var" instead of "let": initWeather() may already run at start before these lines are reached
var LS_WEATHER_DAILY = 'pinn.weatherForecast';
var weatherDaily = null; // { label, ts, days: [{ date, code, max, min, rain, mm, uv, sunrise, sunset … }], past }
var weatherNoLocation = false;

function readWeatherDailyCache() {
  if (weatherDaily) return;
  try {
    let c = JSON.parse(localStorage.getItem(LS_WEATHER_DAILY) || 'null');
    // preview of a version before 2.0.0: day rows with German keys (gefMax, sonne …)
    if (c && Array.isArray(c.days) && c.days.some(d => d && (d.auf !== undefined || d.sonne !== undefined || d.gefMax !== undefined)) && typeof wxDataNew === 'function') c = Object.assign({}, c, { days: wxDataNew(c.days) });
    if (c && Array.isArray(c.days)) weatherDaily = c;
  } catch (e) { /* broken cache */ }
}
function weatherDayLabel(dateStr, index) {
  const today = isoDate(new Date());
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  if (dateStr === today) return tk('common.today');
  if (dateStr === isoDate(tomorrow)) return tk('overview.tomorrow');
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return isNaN(dt) ? '' : dt.toLocaleDateString(sysLocale(), { weekday: index > 1 ? 'long' : 'short' });
}
function renderWeatherTile() {
  try { renderWeatherTileNow(); } catch (e) { /* app not fully built yet */ }
  try { menuRender(); } catch (e) { /* Menu not ready yet */ }
}
function renderWeatherTileNow() {
  const body = document.getElementById('weatherTileBody');
  const place = document.getElementById('weatherTilePlace');
  if (!body || !place) return;
  readWeatherDailyCache();
  const today = isoDate(new Date());
  const days = weatherDaily && Array.isArray(weatherDaily.days) ? weatherDaily.days.filter(d => d && d.date >= today).slice(0, isMobile() ? 3 : 7) : []; // Phone 3 days, iPad/computer the week
  if (!days.length) {
    place.textContent = '';
    body.innerHTML = `<p class="text-sm text-ink/40 italic">${weatherNoLocation
      ? escapeHtml(tk('overview.weather.noHome'))
      : escapeHtml(tk('overview.weather.loading'))}</p>${wxTileTripsHtml()}`;
    return;
  }
  const now = weatherData && weatherData.temp != null ? tk('overview.weather.now', { t: tDeg(weatherData.temp) }) : '';
  place.textContent = [weatherDaily.label, now].filter(Boolean).join(' · ');
  const old = Date.now() - (Number(weatherDaily.ts) || 0) > 6 * 60 * 60 * 1000;
  body.innerHTML = `<div class="ov-weather-days" style="grid-template-columns:repeat(${days.length}, minmax(0, 1fr))">${days.map((d, i) => `
      <div class="ov-weather-day${d.date === today ? ' is-today' : ''}">
        <div class="ov-weather-label">${escapeHtml(weatherDayLabel(d.date, days.length > 3 ? 0 : i))}</div>
        <div class="ov-weather-icon">${weatherIconForCode(d.code)}</div>
        <div class="ov-weather-temp">${d.max != null ? tDeg(d.max) : '–'}<span class="ov-weather-min">${d.min != null ? tDeg(d.min) : ''}</span></div>
        <div class="ov-weather-rain">${d.rain != null ? wxIcon('drop') + ' ' + d.rain + ' %' : ''}</div>
      </div>`).join('')}</div>${homeSunLine() ? `<p class="ov-weather-sun">${homeSunLine()}</p>` : ''}${wxTileTripsHtml()}${old ? `<p class="ov-weather-stale">${escapeHtml(tk('overview.weather.asOf', { time: new Date(weatherDaily.ts).toLocaleString(sysLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }) }))}</p>` : ''}`;
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('weathertile');
