/* pinn. – the five pastel colours (js/pastel.js, since 2.6.0)
   The only colours offered for events, tasks and the colour choices of the settings (the look of the app itself: without lilac). No free picker and no sixth sample:
   taking a choice back is a button of its own. A colour chosen before 2.6.0 stays until the person picks another one.
   Each pastel has a deep tone of the same hue for everything that has to be readable on white or under white text.
   Classic script, no build step; shares the global scope with the other files. */
const PASTELS = [
  { id: 'blue', hex: '#DCEEFF', deep: '#1F5F99' },
  { id: 'green', hex: '#DDF3E4', deep: '#23704A' },
  { id: 'lilac', hex: '#E9DFFC', deep: '#6240B0' },
  { id: 'pink', hex: '#FCE0E8', deep: '#A5365B' },
  { id: 'yellow', hex: '#FFF2CC', deep: '#80590A' },
];
function pastelOf(color) { const c = String(color || '').toUpperCase(); return PASTELS.find(p => p.hex === c) || null; }
function pastelDeep(color) { const p = pastelOf(color); return p ? p.deep : color; }
// The samples in a box: box.dataset.color = the choice. tone 'deep': the strong tone of the sample is stored, for colours that become text,
// lines and dots (people, calendars, accents). reset = text key of the button that takes it back ('' = no such button).
// skip = id of a sample that is not offered here: the look of the app itself has no lilac.
// A colour that is none of the samples is named as "current colour", so nobody thinks it was lost.
function pastelPicker(box, color, onPick, reset, preview, tone, skip) {
  const offered = PASTELS.filter(p => p.id !== skip);
  const own = c => offered.find(p => p.hex === String(c).toUpperCase() || (tone === 'deep' && p.deep === String(c).toUpperCase())) || null;
  box.dataset.color = color || '';
  box.classList.add('pastels');
  const draw = () => {
    const now = box.dataset.color, mine = own(now), old = now && !mine ? now : '';
    box.innerHTML = `<div class="pastel-row" role="group" aria-label="${escapeHtml(tk('color.title'))}">${offered.map(p => `<button type="button" class="pastel" data-pastel="${p.hex}" style="--p:${p.hex}" aria-pressed="${p === mine}" aria-label="${escapeHtml(tk('color.' + p.id))}" title="${escapeHtml(tk('color.' + p.id))}"></button>`).join('')}</div>
      ${old ? `<span class="pastel-old"><i style="background:${escapeHtml(old)}"></i>${escapeHtml(tk('color.current'))}</span>` : ''}
      ${reset && now ? `<button type="button" class="pastel-reset" data-pastel="">${escapeHtml(tk(reset))}</button>` : ''}
      ${preview ? `<span class="pastel-preview${pastelOf(now) ? ' has-pastel' : ''}"${now ? ` style="background:${escapeHtml(now)}"` : ''}>${escapeHtml(preview())}</span>` : ''}`;
  };
  box.onclick = (e) => {
    const b = e.target.closest('[data-pastel]');
    if (!b) return;
    box.dataset.color = tone === 'deep' ? pastelDeep(b.dataset.pastel) : b.dataset.pastel;
    draw();
    const again = box.querySelector(`[data-pastel="${b.dataset.pastel}"]`) || box.querySelector('.pastel');
    again.focus();   // drawn again: the keyboard stays where it was
    if (onPick) onPick(box.dataset.color);
  };
  box.pastelDraw = draw;
  draw();
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('pastel');
