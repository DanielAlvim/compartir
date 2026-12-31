/* pinn. – Timeline layout (js/timelayout.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: computeEventLayout – lays out overlapping appointments of a day for the timeline views
   (day view and week grid in js/calendarview.js, split view in js/calendarlanes.js).
   Since 2.4.0 appointments at the same time stand SIDE BY SIDE, never on top of each other. */

// minMin = shortest length in minutes a block is drawn with; it counts as occupied as well
function computeEventLayout(dayEvents, minMin) {
  const timed = dayEvents.filter(e => e.time).map(e => ({
    ...e, startMin: toMinutes(e.time), endMin: e.endTime ? toMinutes(e.endTime) : Math.min(toMinutes(e.time) + 60, 1439),
  })).sort((a, b) => (a.startMin - b.startMin) || ((b.endMin - b.startMin) - (a.endMin - a.startMin)));

  let group = [], ends = [], groupEnd = -1;   // ends = end of the last appointment of every column of the group
  const close = () => { group.forEach(ev => { ev._colCount = ends.length; }); group = []; ends = []; groupEnd = -1; };
  timed.forEach(ev => {
    // a filler of a whole day covers its column from top to bottom
    const start = ev.fullDayFiller ? 0 : ev.startMin, end = ev.fullDayFiller ? 1440 : Math.max(ev.endMin, ev.startMin + (minMin || 0));
    if (start >= groupEnd) close();
    let col = ends.findIndex(e => e <= start);
    if (col < 0) col = ends.length;
    ends[col] = end; ev._col = col;
    group.push(ev);
    groupEnd = Math.max(groupEnd, end);
  });
  close();
  return timed;
}

// Inline style for a block: its column; gapPx = free space on the right
function calColumnCss(ev, gapPx) {
  const w = 100 / ev._colCount;
  return `left:${ev._col * w}%;width:calc(${w}% - ${gapPx}px);`;
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('timelayout');
